import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { userCrud } from '../lib/crud';
import { body } from '../lib/http';
import { audit } from '../lib/audit';
import { newId } from '../lib/crypto';
import { fail } from '../lib/http';

const paise = z.number().int().nonnegative();

export const holdingSchema = z.object({
  asset_type: z.enum(['equity', 'mutual_fund', 'etf', 'bond', 'fd', 'gold', 'ppf', 'epf', 'nps', 'crypto', 'cash', 'other']),
  symbol: z.string().max(40).optional(),
  name: z.string().min(1).max(200),
  exchange: z.enum(['NSE', 'BSE']).optional(),
  quantity: z.number().nonnegative(),
  avg_cost_paise: paise,
  last_price_paise: paise.optional(),
  isin: z.string().regex(/^IN[A-Z0-9]{10}$/).optional(),
  fund_category: z.string().max(120).optional(),
  fund_house: z.string().max(120).optional(),
  expense_ratio_pct: z.number().min(0).max(5).optional(), // reported TER; leave out to use the category estimate
  acquired_at: z.string().date().optional(),
});

export const goalSchema = z.object({
  name: z.string().min(1).max(120),
  category: z.enum(['retirement', 'education', 'house', 'emergency', 'travel', 'wedding', 'other']).default('other'),
  target_paise: paise,
  current_paise: paise.optional(),
  monthly_sip_paise: paise.optional(),
  target_date: z.string().date().optional(),
  priority: z.number().int().min(1).max(3).optional(),
  status: z.enum(['active', 'achieved', 'paused', 'abandoned']).optional(),
});

export const alertSchema = z.object({
  kind: z.enum(['price', 'goal', 'sip_reminder', 'news', 'custom']),
  title: z.string().min(1).max(200),
  body: z.string().max(2000).optional(),
  rule: z.string().max(2000).optional(), // JSON, interpreted by the alerts worker
  channel: z.enum(['web', 'whatsapp', 'voice']).optional(),
  status: z.enum(['active', 'triggered', 'dismissed']).optional(),
});

export const transactionSchema = z.object({
  asset_type: z.enum(['equity', 'mutual_fund', 'etf', 'bond', 'gold', 'other']),
  symbol: z.string().min(1).max(40),
  txn_date: z.string().date(),
  kind: z.enum(['buy', 'sell']),
  units: z.number().positive(),
  price_paise: paise,
  source: z.enum(['user', 'cas', 'broker']).default('user'),
});

export const transactions = userCrud({ table: 'investment_transactions', prefix: 'txn', schema: transactionSchema, orderBy: 'txn_date DESC', auditType: 'transaction' });
export const holdings = userCrud({ table: 'holdings', prefix: 'hld', schema: holdingSchema, orderBy: 'name', auditType: 'holding' });
export const goals = userCrud({ table: 'goals', prefix: 'gol', schema: goalSchema, orderBy: 'priority, target_date', auditType: 'goal' });
export const alerts = userCrud({ table: 'alerts', prefix: 'alr', schema: alertSchema, orderBy: 'created_at DESC', auditType: 'alert', touch: false });

type HoldingRow = { asset_type: string; quantity: number; avg_cost_paise: number; last_price_paise: number | null };

export function summarize(rows: HoldingRow[]) {
  const byType: Record<string, { invested_paise: number; value_paise: number }> = {};
  let invested = 0, value = 0;
  for (const h of rows) {
    const inv = Math.round(h.quantity * h.avg_cost_paise);
    const val = Math.round(h.quantity * (h.last_price_paise ?? h.avg_cost_paise));
    invested += inv; value += val;
    const t = (byType[h.asset_type] ??= { invested_paise: 0, value_paise: 0 });
    t.invested_paise += inv; t.value_paise += val;
  }
  return {
    invested_paise: invested,
    value_paise: value,
    pnl_paise: value - invested,
    pnl_pct: invested ? Math.round(((value - invested) / invested) * 10000) / 100 : 0,
    allocation: Object.entries(byType).map(([asset_type, v]) => ({
      asset_type, ...v, weight_pct: value ? Math.round((v.value_paise / value) * 10000) / 100 : 0,
    })),
  };
}

export const portfolio = new Hono<AppEnv>().get('/summary', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT asset_type, quantity, avg_cost_paise, last_price_paise FROM holdings WHERE user_id = ?')
    .bind(c.get('auth').userId).all<HoldingRow>();
  return c.json(summarize(results));
});

const profileSchema = z.object({
  age: z.number().int().min(13).max(120),
  city: z.string().max(80),
  occupation: z.string().max(120),
  monthly_income_paise: paise,
  monthly_expense_paise: paise,
  dependents: z.number().int().min(0).max(20),
  risk_profile: z.enum(['conservative', 'moderate', 'aggressive']),
  investment_horizon: z.enum(['short', 'medium', 'long']),
  tax_regime: z.enum(['old', 'new']),
  experience: z.enum(['beginner', 'intermediate', 'advanced']),
}).partial();

const factSchema = z.object({
  category: z.enum(['general', 'preference', 'goal', 'life_event', 'risk']).default('general'),
  fact: z.string().min(1).max(1000),
  source: z.enum(['user', 'voice', 'chat', 'whatsapp', 'system']).default('user'),
  source_ref: z.string().max(100).optional(),
  confidence: z.number().min(0).max(1).default(1),
});

/** Financial profile + long-term memory facts. */
export const profile = new Hono<AppEnv>()
  .get('/', async (c) => {
    const p = await c.env.DB.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').bind(c.get('auth').userId).first();
    return c.json(p ?? {});
  })
  .patch('/', async (c) => {
    const b = await body(c, profileSchema) as Record<string, unknown>;
    const keys = Object.keys(b).filter((k) => b[k] !== undefined);
    if (!keys.length) throw fail(400, 'Nothing to update');
    const { userId } = c.get('auth');
    await c.env.DB.prepare(
      `INSERT INTO financial_profiles (user_id, ${keys.join(',')}) VALUES (?, ${keys.map(() => '?').join(',')})
       ON CONFLICT(user_id) DO UPDATE SET ${keys.map((k) => `${k} = excluded.${k}`).join(',')}, updated_at = datetime('now')`,
    ).bind(userId, ...keys.map((k) => b[k] as never)).run();
    await audit(c, 'profile.update', { type: 'profile', id: userId }, { fields: keys });
    return c.json(await c.env.DB.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').bind(userId).first());
  })
  .get('/memory', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM memory_facts WHERE user_id = ? AND active = 1 ORDER BY created_at DESC',
    ).bind(c.get('auth').userId).all();
    return c.json({ items: results });
  })
  .post('/memory', async (c) => {
    const consent = await latestConsent(c.env.DB, c.get('auth').userId, 'memory');
    if (consent === false) throw fail(403, 'User has turned memory off');
    const b = await body(c, factSchema);
    const id = newId('mem');
    await c.env.DB.prepare('INSERT INTO memory_facts (id, user_id, category, fact, source, source_ref, confidence) VALUES (?,?,?,?,?,?,?)')
      .bind(id, c.get('auth').userId, b.category, b.fact, b.source, b.source_ref ?? null, b.confidence).run();
    await audit(c, 'memory.create', { type: 'memory_fact', id }, { source: b.source });
    return c.json({ id, ...b }, 201);
  })
  .delete('/memory/:id', async (c) => {
    // Soft delete ("forget"), so the audit trail still makes sense.
    const r = await c.env.DB.prepare('UPDATE memory_facts SET active = 0 WHERE id = ? AND user_id = ?')
      .bind(c.req.param('id'), c.get('auth').userId).run();
    if (!r.meta.changes) throw fail(404, 'Not found');
    await audit(c, 'memory.forget', { type: 'memory_fact', id: c.req.param('id') });
    return c.json({ ok: true });
  });

export async function latestConsent(db: D1Database, userId: string, purpose: string): Promise<boolean | null> {
  const r = await db.prepare('SELECT granted FROM consents WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .bind(userId, purpose).first<{ granted: number }>();
  return r ? r.granted === 1 : null;
}

import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { body, fail } from '../lib/http';
import { audit } from '../lib/audit';
import { newId } from '../lib/crypto';

/** Users can see which apps they linked, and disconnect one. */
export const connections = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM connected_apps WHERE user_id = ? ORDER BY connected_at DESC')
      .bind(c.get('auth').userId).all();
    return c.json({ items: results });
  })
  .post('/:id/disconnect', async (c) => {
    const r = await c.env.DB.prepare(`UPDATE connected_apps SET status = 'disconnected' WHERE id = ? AND user_id = ?`)
      .bind(c.req.param('id'), c.get('auth').userId).run();
    if (!r.meta.changes) throw fail(404, 'Not found');
    await audit(c, 'connection.disconnect', { type: 'connected_app', id: c.req.param('id') });
    return c.json({ ok: true });
  });

/** Public: join the waitlist. */
export const waitlistJoin = new Hono<AppEnv>().post('/', async (c) => {
  const b = await body(c, z.object({ email: z.string().email().max(200), name: z.string().max(100).optional(), source: z.string().max(40).optional() }));
  await c.env.DB.prepare('INSERT INTO waitlist (id, email, name, source) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING')
    .bind(newId('wl'), b.email.toLowerCase(), b.name ?? null, b.source ?? 'web').run();
  return c.json({ ok: true }, 201);
});

/** Admin console: read-only views across users. Requires users.role = 'admin' (session users only). */
export const admin = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    const { userId, actor } = c.get('auth');
    if (actor !== 'user') throw fail(403, 'Admins only');
    const u = await c.env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(userId).first<{ role: string }>();
    if (u?.role !== 'admin') throw fail(403, 'Admins only');
    await next();
  })
  .get('/stats', async (c) => {
    const one = (sql: string) => c.env.DB.prepare(sql);
    const [users, waiting, convs, calls7d] = await c.env.DB.batch<{ n: number }>([
      one('SELECT COUNT(*) n FROM users'),
      one(`SELECT COUNT(*) n FROM waitlist WHERE status = 'waiting'`),
      one('SELECT COUNT(*) n FROM conversations'),
      one(`SELECT COUNT(*) n FROM conversations WHERE started_at >= datetime('now','-7 days')`),
    ]);
    return c.json({ users: users.results[0].n, waitlist: waiting.results[0].n, conversations: convs.results[0].n, conversations_7d: calls7d.results[0].n });
  })
  // Latency and cost per channel over the last N days (default 7), from turn_metrics: one row per chat/WhatsApp turn
  // and per voice call.
  .get('/metrics', async (c) => {
    const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
    const { results } = await c.env.DB.prepare(
      `SELECT channel, model, first_shown_ms, first_token_ms, total_ms, model_calls, tool_calls, input_tokens, output_tokens,
              cache_read_tokens, cost_usd, violations, repaired, created_at
         FROM turn_metrics WHERE created_at >= datetime('now', ?) ORDER BY created_at DESC LIMIT 20000`,
    ).bind(`-${days} days`).all<TurnRow>();
    return c.json(metricsReport(results, days));
  })
  .get('/users', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.role, u.created_at,
        (SELECT COUNT(*) FROM conversations WHERE user_id = u.id) AS conversations,
        (SELECT MAX(created_at) FROM sessions WHERE user_id = u.id) AS last_seen_at
       FROM users u ORDER BY u.created_at DESC LIMIT 500`,
    ).all();
    return c.json({ items: results });
  })
  .get('/waitlist', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM waitlist ORDER BY created_at DESC LIMIT 500').all();
    return c.json({ items: results });
  })
  .patch('/waitlist/:id', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['waiting', 'invited', 'joined']) }));
    const r = await c.env.DB.prepare('UPDATE waitlist SET status = ? WHERE id = ?').bind(b.status, c.req.param('id')).run();
    if (!r.meta.changes) throw fail(404, 'Not found');
    await audit(c, 'admin.waitlist.update', { type: 'waitlist', id: c.req.param('id') }, { status: b.status });
    return c.json({ ok: true });
  })
  .get('/conversations', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT cv.id, cv.channel, cv.status, cv.summary, cv.started_at, cv.duration_sec, u.name AS user_name, u.id AS user_id,
        (SELECT COUNT(*) FROM messages WHERE conversation_id = cv.id) AS message_count,
        (SELECT substr(content, 1, 200) FROM messages WHERE conversation_id = cv.id AND role = 'user' ORDER BY created_at, rowid LIMIT 1) AS preview
       FROM conversations cv JOIN users u ON u.id = cv.user_id ORDER BY cv.started_at DESC LIMIT 200`,
    ).all();
    return c.json({ items: results });
  })
  .get('/conversations/:id', async (c) => {
    const conv = await c.env.DB.prepare(
      'SELECT cv.*, u.name AS user_name FROM conversations cv JOIN users u ON u.id = cv.user_id WHERE cv.id = ?',
    ).bind(c.req.param('id')).first();
    if (!conv) throw fail(404, 'Not found');
    const { results } = await c.env.DB.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid')
      .bind(c.req.param('id')).all();
    // Reading another user's transcript is audited (actor = the admin).
    await audit(c, 'admin.conversation.read', { type: 'conversation', id: c.req.param('id') });
    return c.json({ ...conv, messages: results });
  });

type TurnRow = {
  channel: string; model: string; first_shown_ms: number | null; first_token_ms: number | null; total_ms: number; model_calls: number;
  tool_calls: number; input_tokens: number; output_tokens: number; cache_read_tokens: number; cost_usd: number;
  violations: string | null; repaired: number; created_at: string;
};
const pct = (xs: (number | null)[], p: number) => {
  const s = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : null;
};
const usd = (n: number) => Math.round(n * 1e6) / 1e6;

/** p50/p95 latency, cost and review outcomes per channel, plus a per-day series. */
export function metricsReport(rows: TurnRow[], days: number) {
  const group = <K extends string>(key: (r: TurnRow) => K) => {
    const m = new Map<K, TurnRow[]>();
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return [...m];
  };
  const summary = (rs: TurnRow[]) => ({
    turns: rs.length,
    first_shown_ms: { p50: pct(rs.map((r) => r.first_shown_ms), 50), p95: pct(rs.map((r) => r.first_shown_ms), 95) },
    total_ms: { p50: pct(rs.map((r) => r.total_ms), 50), p95: pct(rs.map((r) => r.total_ms), 95) },
    cost_usd: usd(rs.reduce((t, r) => t + r.cost_usd, 0)),
    avg_cost_usd: rs.length ? usd(rs.reduce((t, r) => t + r.cost_usd, 0) / rs.length) : 0,
    tokens: { input: rs.reduce((t, r) => t + r.input_tokens, 0), output: rs.reduce((t, r) => t + r.output_tokens, 0), cache_read: rs.reduce((t, r) => t + r.cache_read_tokens, 0) },
    fallbacks: rs.filter((r) => r.violations).length,
    repaired: rs.filter((r) => r.repaired).length,
  });
  return {
    days,
    all: summary(rows),
    by_channel: group((r) => r.channel).map(([channel, rs]) => ({ channel, ...summary(rs) })),
    daily: group((r) => r.created_at.slice(0, 10)).map(([day, rs]) => ({ day, ...summary(rs) })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

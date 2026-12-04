import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { newId } from '../lib/crypto';
import { body } from '../lib/http';
import { audit } from '../lib/audit';
import { findForbidden } from '../lib/guard';
import { summarize } from './finance';

/** nudges: Banana reaching out first in the app (on unless turned off); push_notifications: nudges on the phone (opt-in). */
const PURPOSES = ['terms', 'privacy', 'call_recording', 'whatsapp_messages', 'memory', 'marketing', 'nudges', 'push_notifications'] as const;

export const consents = new Hono<AppEnv>()
  .get('/', async (c) => {
    // Current state per purpose (latest row wins).
    const { results } = await c.env.DB.prepare(
      `SELECT purpose, granted, version, channel, created_at FROM consents c
       WHERE user_id = ?1 AND rowid = (SELECT rowid FROM consents WHERE user_id = ?1 AND purpose = c.purpose ORDER BY created_at DESC, rowid DESC LIMIT 1)`,
    ).bind(c.get('auth').userId).all();
    return c.json({ items: results });
  })
  .post('/', async (c) => {
    const b = await body(c, z.object({
      purpose: z.enum(PURPOSES), granted: z.boolean(), version: z.string().max(20).default('v1'),
      channel: z.enum(['web', 'voice', 'whatsapp']).default('web'),
    }));
    const id = newId('con');
    await c.env.DB.prepare('INSERT INTO consents (id, user_id, purpose, granted, version, channel, ip) VALUES (?,?,?,?,?,?,?)')
      .bind(id, c.get('auth').userId, b.purpose, b.granted ? 1 : 0, b.version, b.channel, c.req.header('CF-Connecting-IP') ?? null).run();
    await audit(c, b.granted ? 'consent.grant' : 'consent.revoke', { type: 'consent', id }, { purpose: b.purpose });
    return c.json({ id, ...b }, 201);
  });

export const auditRoutes = new Hono<AppEnv>().get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, actor, action, target_type, target_id, created_at FROM audit_log WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200',
  ).bind(c.get('auth').userId).all();
  return c.json({ items: results });
});

/** Agents call this before saving anything they heard. */
export const guard = new Hono<AppEnv>().post('/check', async (c) => {
  const { text } = z.object({ text: z.string().max(20_000) }).parse(await c.req.json());
  const found = findForbidden(text);
  return c.json({ ok: found.length === 0, found });
});

/**
 * One call that gives an agent (voice, chat, WhatsApp) everything it needs to personalise a turn:
 * profile, active memory, portfolio summary, goals, active alerts, last conversation summaries.
 * No vault contents — agents must ask the user to open the Vault explicitly.
 */
export const context = new Hono<AppEnv>().get('/', async (c) => {
  const { userId } = c.get('auth');
  const db = c.env.DB;
  const [user, profile, memory, holdings, goals, alerts, recent] = await db.batch([
    db.prepare('SELECT id, name, locale FROM users WHERE id = ?').bind(userId),
    db.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').bind(userId),
    db.prepare('SELECT category, fact, source, created_at FROM memory_facts WHERE user_id = ? AND active = 1 ORDER BY created_at DESC LIMIT 50').bind(userId),
    db.prepare('SELECT * FROM holdings WHERE user_id = ?').bind(userId),
    db.prepare(`SELECT * FROM goals WHERE user_id = ? AND status = 'active' ORDER BY priority`).bind(userId),
    db.prepare(`SELECT id, kind, title, channel FROM alerts WHERE user_id = ? AND status = 'active'`).bind(userId),
    db.prepare('SELECT channel, summary, started_at FROM conversations WHERE user_id = ? AND summary IS NOT NULL ORDER BY started_at DESC LIMIT 5').bind(userId),
  ]);
  await audit(c, 'context.read');
  return c.json({
    user: user.results[0],
    profile: profile.results[0] ?? null,
    memory: memory.results,
    portfolio: { ...summarize(holdings.results as never), holdings: holdings.results },
    goals: goals.results,
    alerts: alerts.results,
    recent_conversations: recent.results,
  });
});

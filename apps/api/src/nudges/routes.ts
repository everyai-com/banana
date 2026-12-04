/**
 * /v1/nudges: the in-app feed (Home cards), seen/dismiss, an admin trigger; /v1/push/devices: native app tokens.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { audit } from '../lib/audit';
import { newId } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { istDate } from '../alerts/rules';
import { KIND_LABEL } from './write';
import { nudgeRoute, nudgeUser, runNudges, type NudgeRow } from './engine';
import type { Kind } from './detect';

export const EDUCATION_NOTE = 'Education only, not investment advice.';

/** What the web app and the native app get for a nudge. */
export const nudgeView = (n: NudgeRow) => ({
  id: n.id, date: n.ist_date, kind: n.kind, label: KIND_LABEL[n.kind as Kind] ?? n.kind,
  title: n.title, body: n.body, opener: n.opener, facts: JSON.parse(n.facts), status: n.status,
  route: nudgeRoute(n.id), created_at: n.created_at, note: EDUCATION_NOTE,
});

/** For POST /v1/voice/calls {nudge_id}: Banana's first line, and what the agent should know about why it called. */
export async function nudgeForCall(db: D1Database, userId: string, nudgeId: string) {
  const n = await db.prepare('SELECT * FROM nudges WHERE id = ? AND user_id = ?').bind(nudgeId, userId).first<NudgeRow>();
  if (!n) return null;
  await db.prepare(`UPDATE nudges SET status = 'acted', acted_at = COALESCE(acted_at, datetime('now')) WHERE id = ?`).bind(n.id).run();
  return {
    opener: n.opener,
    prompt: `This call started from a nudge Banana sent today (${KIND_LABEL[n.kind as Kind] ?? n.kind}): "${n.title}: ${n.body}". `
      + `You already opened the call with: "${n.opener}". Don't repeat it; if they say yes, walk them through it using your tools for fresh figures. `
      + `Facts behind the nudge (rupees): ${n.facts}`,
  };
}

export const nudges = new Hono<AppEnv>()
  /** Recent nudges, newest first; `today` is the one card Home shows (null when there's none or it was dismissed). */
  .get('/', async (c) => {
    const { userId } = c.get('auth');
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM nudges WHERE user_id = ? AND ist_date >= date(?, '-30 days') ORDER BY ist_date DESC LIMIT 30`,
    ).bind(userId, istDate(new Date()).iso).all<NudgeRow>();
    const items = results.map(nudgeView);
    const today = items.find((n) => n.date === istDate(new Date()).iso && n.status !== 'dismissed') ?? null;
    return c.json({ today, items });
  })
  .get('/:id', async (c) => {
    const n = await c.env.DB.prepare('SELECT * FROM nudges WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.get('auth').userId).first<NudgeRow>();
    if (!n) throw fail(404, 'Not found');
    return c.json(nudgeView(n));
  })
  .post('/:id/:action{seen|dismiss}', async (c) => {
    const seen = c.req.param('action') === 'seen';
    const r = await c.env.DB.prepare(seen
      ? `UPDATE nudges SET status = CASE WHEN status = 'new' THEN 'seen' ELSE status END, seen_at = COALESCE(seen_at, datetime('now')) WHERE id = ? AND user_id = ?`
      : `UPDATE nudges SET status = 'dismissed' WHERE id = ? AND user_id = ?`).bind(c.req.param('id'), c.get('auth').userId).run();
    if (!r.meta.changes) throw fail(404, 'Not found');
    if (!seen) await audit(c, 'nudge.dismiss', { type: 'nudge', id: c.req.param('id') });
    return c.json({ ok: true });
  })
  /**
   * Admins: run a nudge pass now (all users, or one), e.g. to check the live copy. The one-a-day limit still holds.
   * dry_run returns what would be written without saving or sending anything.
   */
  .post('/run', async (c) => {
    const { userId, actor } = c.get('auth');
    const me = await c.env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(userId).first<{ role: string }>();
    if (actor !== 'user' || me?.role !== 'admin') throw fail(403, 'Admins only');
    const b = await body(c, z.object({ phase: z.enum(['morning', 'market', 'close']), user_id: z.string().optional() }));
    const now = new Date();
    const out = b.user_id ? await nudgeUser(c.env, b.user_id, now, b.phase) : await runNudges(c.env, now, b.phase);
    await audit(c, 'nudge.run', undefined, { phase: b.phase, user_id: b.user_id ?? null });
    return c.json('status' in out && out.status === 'created' ? { status: out.status, nudge: nudgeView(out.nudge) } : out);
  });

/** Native app push tokens. Registering one records the push_notifications consent (the OS prompt is the opt-in). */
export const pushDevices = new Hono<AppEnv>()
  .post('/devices', async (c) => {
    const { userId, actor } = c.get('auth');
    if (actor !== 'user') throw fail(403, 'Only the signed-in user can register a device');
    const b = await body(c, z.object({
      token: z.string().min(8).max(4096), platform: z.enum(['ios', 'android']), provider: z.enum(['apns', 'fcm']),
      sandbox: z.boolean().default(false), app_version: z.string().max(40).optional(),
    }));
    const db = c.env.DB;
    const id = newId('pdv');
    // A token moves with the device: a new sign-in on the same phone takes it over.
    await db.prepare(
      `INSERT INTO push_devices (id, user_id, token, platform, provider, sandbox, app_version) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, provider = excluded.provider,
         sandbox = excluded.sandbox, app_version = excluded.app_version, status = 'active', last_seen_at = datetime('now')`,
    ).bind(id, userId, b.token, b.platform, b.provider, b.sandbox ? 1 : 0, b.app_version ?? null).run();
    const last = await db.prepare(`SELECT granted FROM consents WHERE user_id = ? AND purpose = 'push_notifications' ORDER BY created_at DESC, rowid DESC LIMIT 1`)
      .bind(userId).first<{ granted: number }>();
    if (last?.granted !== 1)
      await db.prepare(`INSERT INTO consents (id, user_id, purpose, granted, channel, ip) VALUES (?,?, 'push_notifications', 1, 'app', ?)`)
        .bind(newId('con'), userId, c.req.header('CF-Connecting-IP') ?? null).run();
    await audit(c, 'push.register', { type: 'push_device', id }, { platform: b.platform, provider: b.provider, sandbox: b.sandbox });
    return c.json({ ok: true }, 201);
  })
  .delete('/devices', async (c) => {
    const b = await body(c, z.object({ token: z.string().min(8).max(4096) }));
    const r = await c.env.DB.prepare('DELETE FROM push_devices WHERE token = ? AND user_id = ?').bind(b.token, c.get('auth').userId).run();
    if (r.meta.changes) await audit(c, 'push.unregister', { type: 'push_device', id: 'token' });
    return c.json({ ok: true, removed: r.meta.changes ?? 0 });
  });

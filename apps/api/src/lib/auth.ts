import type { MiddlewareHandler } from 'hono';
import type { Actor, AppEnv } from '../types';
import { randomToken, safeEqual, sha256Hex } from './crypto';
import { fail } from './http';

const SESSION_DAYS = 30;
const AGENT_ACTORS: Actor[] = ['agent:voice', 'agent:chat', 'agent:whatsapp', 'system', 'service'];

export async function createSession(db: D1Database, userId: string, channel = 'web') {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await db
    .prepare('INSERT INTO sessions (id, user_id, channel, expires_at) VALUES (?,?,?,?)')
    .bind(await sha256Hex(token), userId, channel, expires)
    .run();
  return { token, expiresAt: expires };
}

/**
 * Two ways in:
 *  1. Users:    Authorization: Bearer <session token>
 *  2. Services: X-Service-Token: <SERVICE_TOKEN>, X-User-Id: <user id>, X-Actor: agent:voice|agent:whatsapp|...
 *     (the voice agent, WhatsApp worker and alert jobs act on behalf of a user this way)
 */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const svc = c.req.header('X-Service-Token');
  if (svc) {
    if (!c.env.SERVICE_TOKEN || !safeEqual(svc, c.env.SERVICE_TOKEN)) throw fail(401, 'Bad service token');
    const userId = c.req.header('X-User-Id');
    const actor = (c.req.header('X-Actor') ?? 'service') as Actor;
    if (!userId) throw fail(400, 'X-User-Id required');
    if (!AGENT_ACTORS.includes(actor)) throw fail(400, 'Bad X-Actor');
    const exists = await c.env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(userId).first();
    if (!exists) throw fail(404, 'User not found');
    c.set('auth', { userId, actor });
    return next();
  }
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw fail(401, 'Not signed in');
  const row = await c.env.DB.prepare('SELECT user_id, expires_at FROM sessions WHERE id = ?')
    .bind(await sha256Hex(token))
    .first<{ user_id: string; expires_at: string }>();
  if (!row || row.expires_at < new Date().toISOString()) throw fail(401, 'Session expired');
  c.set('auth', { userId: row.user_id, actor: 'user' });
  return next();
};

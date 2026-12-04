import type { MiddlewareHandler } from 'hono';
import type { Actor, AppEnv } from '../types';
import { createAuth } from './betterAuth';
import { safeEqual } from './crypto';
import { fail } from './http';

const AGENT_ACTORS: Actor[] = ['agent:voice', 'agent:chat', 'agent:whatsapp', 'system', 'service'];

/**
 * Two ways in:
 *  1. Users:    a Better Auth session (Authorization: Bearer <session token>, or the session cookie)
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
    // An in-process agent call for a user its own request already authenticated skips the lookup (one less round trip).
    if (c.req.header('X-User-Verified') !== '1') {
      const exists = await c.env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(userId).first();
      if (!exists) throw fail(404, 'User not found');
    }
    c.set('auth', { userId, actor });
    return next();
  }
  const s = await createAuth(c.env, new URL(c.req.url).origin).api.getSession({ headers: c.req.raw.headers }).catch(() => null);
  if (!s) throw fail(401, 'Not signed in');
  c.set('auth', { userId: s.user.id, actor: 'user' });
  return next();
};

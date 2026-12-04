import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAuth } from '../lib/auth';
import { createAuth } from '../lib/betterAuth';
import { audit } from '../lib/audit';
import { body } from '../lib/http';
import { z } from 'zod';
import { thesisEnabled } from '../thesis/flag';

/**
 * /v1/auth: Better Auth's own endpoints (sign-up/email, sign-in/email, sign-out, get-session,
 * and phone-number/* when FEATURE_PHONE_OTP=true), plus /me with the full Banana user row.
 */
export const auth = new Hono<AppEnv>()
  .get('/me', requireAuth, async (c) => {
    const { userId } = c.get('auth');
    const [u, thesis] = await Promise.all([
      c.env.DB.prepare('SELECT id, name, email, phone, locale, role, created_at FROM users WHERE id = ?').bind(userId).first(),
      thesisEnabled(c.env, userId),
    ]);
    // Features this user can see (the web hides the rest). thesis: FEATURE_THESIS, see src/thesis/flag.ts.
    return c.json({ user: u && { ...u, features: { thesis } } });
  })
  // Sign-up fields other than the password pass the guard (no PAN/Aadhaar in names etc.) before Better Auth sees them.
  .post('/sign-up/email', async (c, next) => {
    const raw = await c.req.raw.clone().json().catch(() => null);
    await body(c, z.object({ name: z.string().min(1).max(100), email: z.string().email().max(200) }).passthrough(), { ...(raw ?? {}), password: undefined });
    return next();
  })
  .post('/sign-out', async (c, next) => {
    const s = await createAuth(c.env, new URL(c.req.url).origin).api.getSession({ headers: c.req.raw.headers }).catch(() => null);
    if (s) await audit(c, 'auth.logout', undefined, undefined, s.user.id);
    return next();
  })
  .on(['GET', 'POST'], '/*', (c) => createAuth(c.env, new URL(c.req.url).origin).handler(c.req.raw));

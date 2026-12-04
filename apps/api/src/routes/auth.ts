import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { hashPassword, newId, sha256Hex, verifyPassword } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { createSession, requireAuth } from '../lib/auth';
import { audit } from '../lib/audit';

const signup = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/).optional(),
  consents: z.object({ terms: z.literal(true), privacy: z.literal(true) }),
});

export const auth = new Hono<AppEnv>()
  .post('/signup', async (c) => {
    const raw = await c.req.json().catch(() => null);
    const pw = z.string().min(8).max(200).safeParse(raw?.password);
    if (!pw.success) throw fail(400, 'password: at least 8 characters');
    // Guard-scan everything except the password.
    const b = { ...(await body(c, signup.omit({ password: true }), { ...raw, password: undefined })), password: pw.data };
    const email = b.email.toLowerCase();
    if (await c.env.DB.prepare('SELECT 1 FROM users WHERE email = ? OR phone = ?').bind(email, b.phone ?? null).first())
      throw fail(409, 'An account with that email or phone exists');
    const id = newId('usr');
    const ip = c.req.header('CF-Connecting-IP') ?? null;
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users (id, email, phone, name, password_hash) VALUES (?,?,?,?,?)').bind(
        id, email, b.phone ?? null, b.name, await hashPassword(b.password)),
      c.env.DB.prepare('INSERT INTO financial_profiles (user_id) VALUES (?)').bind(id),
      ...(['terms', 'privacy'] as const).map((p) =>
        c.env.DB.prepare('INSERT INTO consents (id, user_id, purpose, granted, ip) VALUES (?,?,?,1,?)').bind(newId('con'), id, p, ip)),
    ]);
    await audit(c, 'auth.signup', { type: 'user', id }, undefined, id);
    return c.json({ user: { id, name: b.name, email }, ...(await createSession(c.env.DB, id)) }, 201);
  })
  .post('/login', async (c) => {
    // Password is checked, not scanned by the guard (a password may look like anything).
    const b = z.object({ email: z.string().email(), password: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) throw fail(400, 'email and password required');
    const u = await c.env.DB.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?')
      .bind(b.data.email.toLowerCase())
      .first<{ id: string; name: string; email: string; password_hash: string | null }>();
    if (!u?.password_hash || !(await verifyPassword(b.data.password, u.password_hash))) throw fail(401, 'Wrong email or password');
    await audit(c, 'auth.login', { type: 'user', id: u.id }, undefined, u.id);
    return c.json({ user: { id: u.id, name: u.name, email: u.email }, ...(await createSession(c.env.DB, u.id)) });
  })
  .post('/logout', requireAuth, async (c) => {
    const token = (c.req.header('Authorization') ?? '').slice(7);
    if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
    await audit(c, 'auth.logout');
    return c.json({ ok: true });
  })
  .get('/me', requireAuth, async (c) => {
    const u = await c.env.DB.prepare('SELECT id, name, email, phone, locale, role, created_at FROM users WHERE id = ?')
      .bind(c.get('auth').userId).first();
    return c.json({ user: u });
  });

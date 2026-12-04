import { describe, expect, it } from 'vitest';
import { harness } from './helpers/app';
import { hashPassword } from '../src/lib/crypto';

describe('Better Auth', () => {
  it('signs up, signs in with audit, reads /me and signs out', async () => {
    const h = harness();
    const { token, userId } = await h.signup('ravi@example.com');
    expect(userId).toMatch(/^usr_/);
    expect(h.rows('SELECT provider_id FROM accounts WHERE user_id = ?', userId)).toEqual([{ provider_id: 'credential' }]);
    expect(h.rows('SELECT 1 FROM financial_profiles WHERE user_id = ?', userId)).toHaveLength(1);

    const bad = await h.call('POST', '/v1/auth/sign-in/email', { body: { email: 'ravi@example.com', password: 'nope-nope' } });
    expect(bad.status).toBe(401);
    const ok = await h.call('POST', '/v1/auth/sign-in/email', { body: { email: 'RAVI@example.com', password: 'correct horse' }, headers: { 'CF-Connecting-IP': '9.9.9.9' } });
    expect(ok.status).toBe(200);
    const login = h.rows(`SELECT ip FROM audit_log WHERE user_id = ? AND action = 'auth.login'`, userId);
    expect(login).toEqual([{ ip: '9.9.9.9' }]);

    const me = await h.call('GET', '/v1/auth/me', { token: ok.json.token });
    expect(me.json.user).toMatchObject({ id: userId, email: 'ravi@example.com', role: 'user' });
    expect((await h.call('POST', '/v1/auth/sign-out', { token })).status).toBe(200);
    expect((await h.call('GET', '/v1/auth/me', { token })).status).toBe(401);
    expect((await h.call('GET', '/v1/auth/me', { token: ok.json.token })).status).toBe(200);
    expect(h.rows(`SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'auth.logout'`, userId)).toHaveLength(1);
  });

  it('requires terms and privacy consent, and guards sign-up fields', async () => {
    const h = harness();
    const noConsent = await h.call('POST', '/v1/auth/sign-up/email', { body: { name: 'A', email: 'a@example.com', password: 'correct horse' } });
    expect(noConsent.status).toBe(400);
    const pan = await h.call('POST', '/v1/auth/sign-up/email', { body: { name: 'ABCPE1234F', email: 'b@example.com', password: 'correct horse', consents: { terms: true, privacy: true } } });
    expect(pan.status).toBe(422);
    const role = await h.call('POST', '/v1/auth/sign-up/email', { body: { name: 'C', email: 'c@example.com', password: 'correct horse', role: 'admin', consents: { terms: true, privacy: true } } });
    expect(h.rows('SELECT role FROM users WHERE email = ?', 'c@example.com').map((r) => r.role)).not.toContain('admin');
    expect(h.rows('SELECT COUNT(*) n FROM users')[0].n).toBe(role.status === 200 ? 1 : 0);
  });

  it('signs in seed-style users (PBKDF2 hash in accounts) and keeps their admin role', async () => {
    const h = harness();
    h.rows(`INSERT INTO users (id, email, name, role) VALUES ('usr_demo_admin', 'admin@banana.dev', 'Banana Admin', 'admin') RETURNING id`);
    h.rows(`INSERT INTO accounts (id, user_id, account_id, provider_id, password) VALUES ('acc_x', 'usr_demo_admin', 'usr_demo_admin', 'credential', ?) RETURNING id`, await hashPassword('banana123'));
    const r = await h.call('POST', '/v1/auth/sign-in/email', { body: { email: 'admin@banana.dev', password: 'banana123' } });
    expect(r.status).toBe(200);
    expect((await h.call('GET', '/v1/auth/me', { token: r.json.token })).json.user.role).toBe('admin');
    expect((await h.call('GET', '/v1/admin/stats', { token: r.json.token })).status).toBe(200);
  });

  it('still accepts the service token for agents, and rejects bad ones', async () => {
    const h = harness();
    const { userId } = await h.signup();
    expect((await h.call('GET', '/v1/profile', { headers: h.agent(userId) })).status).toBe(200);
    expect((await h.call('GET', '/v1/profile', { headers: { ...h.agent(userId), 'X-Service-Token': 'wrong' } })).status).toBe(401);
    expect((await h.call('GET', '/v1/profile', { token: 'not-a-session' })).status).toBe(401);
  });
});

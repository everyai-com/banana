import { describe, expect, it } from 'vitest';
import { harness } from './helpers/app';
import { USER_TABLES } from '../src/routes/account';

describe('consent ledger', () => {
  it('records terms and privacy at signup, with audit', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    const c = await h.call('GET', '/v1/consents', { token });
    expect(c.json.items.map((i: any) => i.purpose).sort()).toEqual(['privacy', 'terms']);
    expect(h.rows('SELECT action FROM audit_log WHERE user_id = ?', userId).map((r) => r.action)).toContain('auth.signup');
  });

  it('is append-only, latest wins, and each change is audited', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    await h.call('POST', '/v1/consents', { token, body: { purpose: 'memory', granted: true } });
    await h.call('POST', '/v1/consents', { token, body: { purpose: 'memory', granted: false } });
    const cur = (await h.call('GET', '/v1/consents', { token })).json.items.find((i: any) => i.purpose === 'memory');
    expect(cur.granted).toBe(0);
    expect(h.rows(`SELECT * FROM consents WHERE user_id = ? AND purpose = 'memory'`, userId)).toHaveLength(2);
    const actions = h.rows('SELECT action FROM audit_log WHERE user_id = ?', userId).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['consent.grant', 'consent.revoke']));
  });

  it('blocks memory writes after memory consent is revoked, from agents too', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    const fact = { fact: 'Saving for daughter college', source: 'voice' };
    expect((await h.call('POST', '/v1/profile/memory', { headers: h.agent(userId), body: fact })).status).toBe(201);
    await h.call('POST', '/v1/consents', { token, body: { purpose: 'memory', granted: false } });
    expect((await h.call('POST', '/v1/profile/memory', { headers: h.agent(userId), body: fact })).status).toBe(403);
  });

  it('rejects unknown purposes', async () => {
    const h = harness();
    const { token } = await h.signup();
    expect((await h.call('POST', '/v1/consents', { token, body: { purpose: 'sell_data', granted: true } })).status).toBe(400);
  });
});

describe('audit log coverage', () => {
  it('logs every write and every sensitive read with the right actor', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    const steps: [string, string, any, string][] = [
      ['POST', '/v1/holdings', { asset_type: 'equity', symbol: 'RELIANCE', name: 'Reliance Industries', quantity: 10, avg_cost_paise: 245000 }, 'holding.create'],
      ['POST', '/v1/goals', { name: 'House', target_paise: 500000000 }, 'goal.create'],
      ['PATCH', '/v1/profile', { age: 32 }, 'profile.update'],
      ['POST', '/v1/vault', { kind: 'note', label: 'Locker', value: 'Branch locker 42' }, 'vault.create'],
      ['POST', '/v1/conversations', { channel: 'chat' }, 'conversation.start'],
    ];
    for (const [m, p, b, action] of steps) {
      const r = await h.call(m, p, { token, body: b });
      expect(r.status, `${m} ${p}`).toBeLessThan(300);
      expect(h.rows('SELECT 1 FROM audit_log WHERE user_id = ? AND action = ?', userId, action), action).toHaveLength(1);
    }
    const vaultId = h.rows('SELECT id FROM vault_items WHERE user_id = ?', userId)[0].id;
    await h.call('GET', `/v1/vault/${vaultId}`, { headers: h.agent(userId, 'agent:chat') });
    await h.call('GET', '/v1/context', { headers: h.agent(userId, 'agent:voice') });
    const byAction = Object.fromEntries(h.rows('SELECT action, actor FROM audit_log WHERE user_id = ?', userId).map((r) => [r.action, r.actor]));
    expect(byAction['vault.read']).toBe('agent:chat');
    expect(byAction['context.read']).toBe('agent:voice');
    expect(byAction['holding.create']).toBe('user');
  });

  it('never writes vault plaintext or forbidden identifiers into the audit log', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    const r = await h.call('POST', '/v1/vault', { token, body: { kind: 'note', label: 'secret', value: 'TOPSECRET-PLAINTEXT' } });
    await h.call('GET', `/v1/vault/${r.json.id}`, { token });
    const dump = JSON.stringify(h.rows('SELECT * FROM audit_log WHERE user_id = ?', userId));
    expect(dump).not.toContain('TOPSECRET-PLAINTEXT');
    expect(h.rows('SELECT * FROM vault_items')[0].ciphertext).not.toContain('TOPSECRET');
  });

  it('refuses to store PAN/Aadhaar on write paths (and audits nothing for them)', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    const r = await h.call('POST', '/v1/profile/memory', { token, body: { fact: 'my PAN is ABCPE1234F' } });
    expect(r.status).toBe(422);
    expect(JSON.stringify(h.rows('SELECT * FROM audit_log WHERE user_id = ?', userId))).not.toContain('ABCPE1234F');
  });

  it('only shows a user their own audit trail', async () => {
    const h = harness();
    const a = await h.signup('a@example.com');
    const b = await h.signup('b@example.com');
    await h.call('POST', '/v1/goals', { token: b.token, body: { name: 'B goal', target_paise: 100 } });
    const items = (await h.call('GET', '/v1/audit', { token: a.token })).json.items;
    expect(items.every((i: any) => i.action !== 'goal.create')).toBe(true);
  });
});

describe('DELETE /v1/account', () => {
  async function seeded() {
    const h = harness();
    const u = await h.signup();
    const other = await h.signup('other@example.com');
    const t = u.token;
    await h.call('POST', '/v1/holdings', { token: t, body: { asset_type: 'mutual_fund', symbol: '120503', name: 'Axis Bluechip', quantity: 5 } });
    await h.call('POST', '/v1/goals', { token: t, body: { name: 'Retire', target_paise: 1 } });
    await h.call('POST', '/v1/alerts', { token: t, body: { kind: 'custom', title: 'x' } });
    await h.call('POST', '/v1/vault', { token: t, body: { kind: 'note', label: 'l', value: 'v' } });
    await h.call('POST', '/v1/profile/memory', { token: t, body: { fact: 'likes index funds' } });
    const cnv = await h.call('POST', '/v1/conversations', { token: t, body: { channel: 'voice' } });
    await h.call('POST', `/v1/conversations/${cnv.json.id}/messages`, { token: t, body: { role: 'user', content: 'hi' } });
    return { h, ...u, other };
  }

  it('erases every personal-data table, keeps a scrubbed audit trail, and leaves other users alone', async () => {
    const { h, token, userId, other } = await seeded();
    expect(h.rows('SELECT COUNT(*) n FROM messages')[0].n).toBeGreaterThan(0);
    const r = await h.call('DELETE', '/v1/account', { token, body: { confirm: 'DELETE' }, headers: { 'CF-Connecting-IP': '1.2.3.4' } });
    expect(r.status).toBe(200);
    for (const t of USER_TABLES) {
      const n = t === 'messages' ? h.rows('SELECT COUNT(*) n FROM messages')[0].n
        : h.rows(`SELECT COUNT(*) n FROM ${t} WHERE ${t === 'users' ? 'id' : 'user_id'} = ?`, userId)[0].n;
      expect(n, t).toBe(0);
    }
    const trail = h.rows('SELECT * FROM audit_log WHERE user_id = ?', userId);
    expect(trail.map((x) => x.action)).toContain('account.delete');
    expect(trail.every((x) => x.ip === null)).toBe(true);
    expect(trail.filter((x) => x.action !== 'account.delete').every((x) => x.detail === null)).toBe(true);
    expect(h.rows('SELECT COUNT(*) n FROM users WHERE id = ?', other.userId)[0].n).toBe(1);
    expect((await h.call('GET', '/v1/auth/me', { token })).status).toBe(401);
  });

  it('needs explicit confirmation', async () => {
    const { h, token } = await seeded();
    expect((await h.call('DELETE', '/v1/account', { token, body: {} })).status).toBe(400);
  });

  it('cannot be called by an agent', async () => {
    const { h, userId } = await seeded();
    const r = await h.call('DELETE', '/v1/account', { headers: h.agent(userId), body: { confirm: 'DELETE' } });
    expect(r.status).toBe(403);
  });

  it('covers every table with a user_id column', async () => {
    const hh = harness();
    const tables = hh.rows(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%'`).map((r) => r.name);
    const withUser = tables.filter((t) => hh.rows(`PRAGMA table_info(${t})`).some((c) => c.name === 'user_id') && t !== 'audit_log');
    for (const t of withUser) expect(USER_TABLES, t).toContain(t);
  });
});

import { describe, expect, it } from 'vitest';
import { harness } from './helpers/app';

/** Every D1 round-trip costs ~350ms in production, so the number of queries per request is a latency budget. */
describe('request query budget', () => {
  function spy(env: Record<string, unknown>) {
    const db = env.DB as { prepare: (s: string) => unknown };
    const seen: string[] = [];
    const prep = db.prepare.bind(db);
    db.prepare = (s: string) => { seen.push(s); return prep(s); };
    return seen;
  }

  it('an authenticated read is one session+user query plus the data query, with no schema introspection', async () => {
    const h = harness();
    const { token } = await h.signup();
    const seen = spy(h.env);
    expect((await h.call('GET', '/v1/goals', { token })).status).toBe(200);
    expect(seen.some((s) => /sqlite_master/i.test(s))).toBe(false);
    expect(seen).toHaveLength(2);
  });

  it('an unauthenticated request touches no table', async () => {
    const h = harness();
    await h.signup();
    const seen = spy(h.env);
    expect((await h.call('GET', '/v1/goals')).status).toBe(401);
    expect(seen).toHaveLength(0);
  });
});

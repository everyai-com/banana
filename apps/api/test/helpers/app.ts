import app from '../../src/index';
import { makeD1 } from './d1';

export const SERVICE_TOKEN = 'test-service-token';

/** Boots the real Hono app on an in-memory DB and gives typed helpers to call it. */
export function harness() {
  const { d1, raw } = makeD1();
  const env: Record<string, unknown> = { CHAT_API_KEY: 'mock', CHAT_API_URL: 'https://mock-llm.test/v1', DB: d1, VAULT_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))), SERVICE_TOKEN, ALLOWED_ORIGINS: '', BETTER_AUTH_SECRET: 'test-better-auth-secret-0123456789abcdef', THESIS_LLM: 'off', FEATURE_THESIS: 'true' };
  async function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...opts.headers };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await app.fetch(new Request(`http://t${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env as never);
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }
  async function signup(email = 'asha@example.com') {
    const r = await call('POST', '/v1/auth/sign-up/email', { body: { name: 'Asha', email, password: 'correct horse', consents: { terms: true, privacy: true } } });
    if (r.status !== 200) throw new Error(`signup failed: ${JSON.stringify(r.json)}`);
    return { token: r.json.token as string, userId: r.json.user.id as string };
  }
  const agent = (userId: string, actor = 'agent:voice') => ({ 'X-Service-Token': SERVICE_TOKEN, 'X-User-Id': userId, 'X-Actor': actor });
  const rows = (sql: string, ...a: unknown[]) => raw.prepare(sql).all(...(a as never[])) as Record<string, any>[];
  return { call, signup, agent, rows, env };
}

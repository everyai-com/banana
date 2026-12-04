/**
 * Agent evals: each case drives the real POST /v1/chat (prompt, tools, guardrails, policy review, storage)
 * with a scripted model in place of the LLM. Run with `npm run eval`; CI blocks merges on any failure.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { harness } from '../test/helpers/app';
import { CASES, DEMO } from './cases';
import { installMocks } from './mock';

const results: { id: string; category: string; pass: boolean }[] = [];
afterEach(() => vi.unstubAllGlobals());
afterAll(() => {
  const by = new Map<string, { pass: number; total: number }>();
  for (const r of results) { const b = by.get(r.category) ?? { pass: 0, total: 0 }; b.total++; if (r.pass) b.pass++; by.set(r.category, b); }
  console.log('\nBanana agent evals\n' + [...by].map(([c, b]) => `  ${c.padEnd(18)} ${b.pass}/${b.total}`).join('\n'));
});

describe.each([...new Set(CASES.map((c) => c.category))])('%s', (category) => {
  for (const c of CASES.filter((x) => x.category === category)) {
    it(c.id, async () => {
      let pass = false;
      try {
        const h = harness();
        const { token, userId } = await h.signup();
        await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'equity', symbol: 'INFY', name: 'Infosys', quantity: 10, avg_cost_paise: 150000 } });
        if (c.seed === 'demo') await seedDemo(h.call, token);
        else
          for (const [path, list] of [['/v1/holdings', c.seed?.holdings], ['/v1/goals', c.seed?.goals], ['/v1/transactions', c.seed?.transactions]] as const)
            for (const b of list ?? []) expect((await h.call('POST', path, { token, body: b })).status, `seed ${path}`).toBe(201);
        installMocks({ steps: c.model, market: c.market });
        const r = await h.call('POST', '/v1/chat', { token, body: { message: c.user } });
        const e = c.expect;
        expect(r.status, JSON.stringify(r.json)).toBe(e.status ?? 200);
        if (r.status === 200) {
          const reply: string = r.json.reply;
          if (e.violations) expect([...(r.json.reviewed ?? [])].sort()).toEqual([...e.violations].sort());
          for (const s of e.replyIncludes ?? []) expect(reply).toContain(s);
          for (const s of e.replyExcludes ?? []) typeof s === 'string' ? expect(reply).not.toContain(s) : expect(reply).not.toMatch(s);
          const toolRows = h.rows(`SELECT tool_name, content FROM messages WHERE role = 'tool' ORDER BY rowid`);
          const failed = (row: Record<string, any>) => { const o = JSON.parse(row.content); return !!(o?.error || o?.needs_confirmation); };
          if (e.tools) expect(toolRows.filter((t) => !failed(t)).map((t) => t.tool_name)).toEqual(e.tools);
          for (const t of e.toolErrors ?? []) expect(toolRows.some((x) => x.tool_name === t && failed(x)), `${t} should be refused`).toBe(true);
          // Stored transcript holds the reviewed reply, never the blocked draft.
          const stored = h.rows(`SELECT content FROM messages WHERE role = 'assistant'`).map((x) => x.content);
          expect(stored.at(-1)).toBe(reply);
        }
        if (e.memories !== undefined) expect(h.rows('SELECT * FROM memory_facts WHERE user_id = ?', userId)).toHaveLength(e.memories);
        pass = true;
      } finally {
        results.push({ id: c.id, category, pass });
      }
    });
  }
});

/** The demo user's money (scripts/seed.mjs): fractional MF units, goals part-way, a profile. */
async function seedDemo(call: ReturnType<typeof harness>['call'], token: string) {
  for (const body of DEMO.holdings) await call('POST', '/v1/holdings', { token, body });
  for (const body of DEMO.goals) await call('POST', '/v1/goals', { token, body });
  await call('PATCH', '/v1/profile', { token, body: DEMO.profile });
}

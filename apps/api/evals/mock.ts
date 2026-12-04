/**
 * Mocks every outbound fetch the real agent makes: the OpenAI-compatible chat model (scripted per case)
 * and the market-data APIs (mfapi.in, Yahoo chart, NSE IPO feed), so evals run in CI with no keys or network.
 */
import { vi } from 'vitest';

export interface ToolCallSpec { name: string; args: Record<string, unknown> }
export interface ModelReq { messages: any[]; tools: any[] }
/** A model step: final text, tool calls, or a function of what the model saw so far. */
export type Step = { text: string } | { calls: ToolCallSpec[] } | ((req: ModelReq) => { text: string } | { calls: ToolCallSpec[] });

export const say = (text: string) => ({ text });
export const use = (...calls: ToolCallSpec[]) => ({ calls });
export const tool = (name: string, args: Record<string, unknown> = {}): ToolCallSpec => ({ name, args });
/** Parsed output of the most recent tool result the model saw. */
export const lastTool = (req: ModelReq) => JSON.parse([...req.messages].reverse().find((m) => m.role === 'tool').content);

export const MARKET = {
  navs: { '120503': [{ date: '03-12-2026', nav: '62.4700' }, { date: '02-12-2026', nav: '62.1100' }] } as Record<string, { date: string; nav: string }[]>,
  funds: [{ schemeCode: 120503, schemeName: 'Axis Bluechip Fund - Direct Plan - Growth' }],
  quotes: { INFY: 1876.4, PARLEIND: 9.12, PUMPCO: 41.5, RELIANCE: 1302.55 } as Record<string, number>,
  /** Previous closes, for the daily briefing. */
  prevCloses: { INFY: 1850 } as Record<string, number>,
};

export interface MockOpts { steps: Step[]; market?: Partial<{ navDown: boolean; searchFunds: unknown[]; quotes: Record<string, unknown> }> }

export function installMocks({ steps, market = {} }: MockOpts) {
  const seen: ModelReq[] = [];
  let n = 0;
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://mock-llm.test/')) {
      const req = JSON.parse(String(init?.body)) as ModelReq;
      seen.push(req);
      // Past the script, a model keeps answering the way it last did (as when asked to fix a draft).
      const s = steps[seen.length - 1] ?? steps.at(-1);
      if (!s) throw new Error(`mock model ran out of steps at call ${seen.length}`);
      const r = typeof s === 'function' ? s(req) : s;
      const message = 'text' in r ? { role: 'assistant', content: r.text }
        : { role: 'assistant', content: null, tool_calls: r.calls.map((c) => ({ id: `call_${++n}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) };
      return json({ choices: [{ message }] });
    }
    const u = new URL(url);
    if (u.host === 'api.mfapi.in') {
      if (market.navDown) return json({ error: 'down' }, 503);
      if (u.pathname === '/mf/search') return json(market.searchFunds ?? MARKET.funds.filter((f) => f.schemeName.toLowerCase().includes((u.searchParams.get('q') ?? '').toLowerCase().split(' ')[0])));
      const code = u.pathname.split('/').pop()!;
      return json({ meta: { scheme_code: code, scheme_name: MARKET.funds.find((f) => String(f.schemeCode) === code)?.schemeName }, data: MARKET.navs[code] ?? [] });
    }
    if (u.host === 'query1.finance.yahoo.com') {
      const sym = u.pathname.split('/').pop()!.replace(/\.(NS|BO)$/, '');
      const quotes = { ...MARKET.quotes, ...market.quotes };
      const p = quotes[sym];
      if (p === undefined) return json({ chart: { result: null } });
      if (typeof p !== 'number') return json({ chart: { result: [{ meta: p }] } });
      return json({ chart: { result: [{ meta: { exchangeName: 'NSI', currency: 'INR', regularMarketPrice: p, regularMarketTime: 1796000000, ...(MARKET.prevCloses[sym] ? { previousClose: MARKET.prevCloses[sym] } : {}) } }] } });
    }
    if (u.host === 'www.nseindia.com') return json([]);
    throw new Error(`unexpected network call in eval: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { seen };
}

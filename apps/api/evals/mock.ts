/**
 * Mocks every outbound fetch the real agent makes: Claude's Messages API, streamed (scripted per case)
 * and the market-data APIs (mfapi.in, Yahoo chart, NSE IPO feed), so evals run in CI with no keys or network.
 */
import { vi } from 'vitest';
import { clearQuoteCache } from '../src/agent/quotes';
import { researchFetch } from '../test/helpers/research';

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

const USAGE = { input_tokens: 1200, output_tokens: 80, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

/** An Anthropic Messages API request, in the OpenAI-like shape the scripted steps read (system first, tool results as role 'tool'). */
function asModelReq(body: any): ModelReq {
  const text = (c: any) => (typeof c === 'string' ? c : c.filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''));
  const system = typeof body.system === 'string' ? body.system : (body.system ?? []).map((b: any) => b.text).join('');
  const messages: any[] = [{ role: 'system', content: system }];
  for (const m of body.messages) {
    const results = Array.isArray(m.content) ? m.content.filter((b: any) => b.type === 'tool_result') : [];
    if (results.length) for (const r of results) messages.push({ role: 'tool', tool_call_id: r.tool_use_id, content: typeof r.content === 'string' ? r.content : text(r.content) });
    else messages.push({ role: m.role, content: text(m.content) });
  }
  return { messages, tools: body.tools ?? [] };
}

/** The same reply as a Messages API event stream, text in small chunks so review gating is exercised. */
function sse(content: any[], stop: string) {
  const ev: [string, unknown][] = [['message_start', { type: 'message_start', message: { id: 'msg_mock', type: 'message', role: 'assistant', model: 'mock', content: [], stop_reason: null, usage: { ...USAGE, output_tokens: 1 } } }]];
  content.forEach((b, index) => {
    if (b.type === 'text') {
      ev.push(['content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }]);
      for (const piece of b.text.match(/[\s\S]{1,12}/g) ?? []) ev.push(['content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: piece } }]);
    } else {
      ev.push(['content_block_start', { type: 'content_block_start', index, content_block: { ...b, input: {} } }]);
      ev.push(['content_block_delta', { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }]);
    }
    ev.push(['content_block_stop', { type: 'content_block_stop', index }]);
  });
  ev.push(['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: USAGE.output_tokens } }]);
  ev.push(['message_stop', { type: 'message_stop' }]);
  const body = ev.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
}

export function installMocks({ steps, market = {} }: MockOpts) {
  clearQuoteCache();
  const seen: ModelReq[] = [];
  let n = 0;
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const research = researchFetch();
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://mock-llm.test/')) {
      const body = JSON.parse(String(init?.body));
      const req = asModelReq(body);
      seen.push(req);
      // Past the script, a model keeps answering the way it last did (as when asked to fix a draft).
      const s = steps[seen.length - 1] ?? steps.at(-1);
      if (!s) throw new Error(`mock model ran out of steps at call ${seen.length}`);
      const r = typeof s === 'function' ? s(req) : s;
      const content = 'text' in r ? [{ type: 'text', text: r.text }]
        : r.calls.map((c) => ({ type: 'tool_use', id: `toolu_${++n}`, name: c.name, input: c.args }));
      const stop = 'text' in r ? 'end_turn' : 'tool_use';
      return body.stream ? sse(content, stop) : json({ id: `msg_${n}`, type: 'message', role: 'assistant', model: body.model, content, stop_reason: stop, usage: USAGE });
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
    // Thesis research: Screener pages, Claude for the thesis writer (off in evals), web research.
    if (['www.screener.in', 'api.anthropic.com', 'api.exa.ai', 'api.search.tinyfish.ai'].includes(u.host)) return research(input, init);
    throw new Error(`unexpected network call in eval: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { seen };
}

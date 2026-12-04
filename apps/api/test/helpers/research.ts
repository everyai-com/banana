/**
 * A fake internet for the thesis engine: Screener (a real Reliance page, trimmed), its P/E chart and industry page,
 * Yahoo's 5-year weekly prices and mfapi NAV histories (generated, deterministic), and optionally Claude's Messages
 * API with scripted JSON answers (the draft streamed, the critique not).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const fx = (f: string) => readFileSync(join(import.meta.dirname, '../fixtures', f), 'utf8');
const SCREENER = fx('screener-reliance.html');
const INDUSTRY = fx('screener-industry.html');
const PE = fx('screener-pe-chart.json');
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

/** Weekly closes over 5 years ending `end`: a steady climb with a dip, so returns and drawdowns are known shapes. */
export function weekly(start: number, end = Date.parse('2026-12-04'), weeks = 262) {
  const t: number[] = [], c: number[] = [];
  for (let i = 0; i < weeks; i++) {
    t.push(Math.floor((end - (weeks - 1 - i) * 7 * 86400_000) / 1000));
    c.push(Math.round(start * (1 + i / weeks) * (i > 120 && i < 150 ? 0.8 : 1) * 100) / 100);
  }
  return { t, c };
}
export function navs(start: number, years = 8, end = Date.parse('2026-12-04')) {
  const out: { date: string; nav: string }[] = [];
  for (let d = 0; d <= years * 365; d += 3) {
    const at = new Date(end - d * 86400_000);
    const v = start * Math.pow(1.12, (years * 365 - d) / 365) * (d > 400 && d < 600 ? 0.85 : 1);
    out.push({ date: `${String(at.getUTCDate()).padStart(2, '0')}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${at.getUTCFullYear()}`, nav: v.toFixed(4) });
  }
  return out; // newest first, like mfapi
}

export interface ResearchOpts {
  /** Company names by symbol; any other symbol 404s on Screener. */
  companies?: Record<string, string>;
  funds?: Record<string, string>;
  /** Scripted Claude: the draft's JSON (streamed) and the critique's JSON. */
  llm?: { draft?: unknown; critique?: unknown; fail?: boolean };
  calls?: string[];
  /** mfapi's search answers 503 (the engine falls back to AMFI's scheme list). */
  mfSearchDown?: boolean;
}

export function researchFetch(o: ResearchOpts = {}) {
  const companies = o.companies ?? { RELIANCE: 'Reliance Industries', PUMPCO: 'Pump Co', PARLEIND: 'Parle Industries' };
  const funds = o.funds ?? { '122639': 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth', '147625': 'Motilal Oswal Nifty 500 Index Fund - Direct Plan - Growth', '118989': 'Axis Small Cap Fund - Regular Plan - Growth', '148519': 'Nippon India Nifty Smallcap 250 Index Fund - Direct Plan - Growth Option' };
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    o.calls?.push(url);
    const u = new URL(url);
    if (u.host === 'www.screener.in') {
      if (u.pathname.startsWith('/api/company/search/')) {
        const q = (u.searchParams.get('q') ?? '').toLowerCase();
        return json(Object.entries(companies).filter(([, n]) => n.toLowerCase().includes(q.split(' ')[0])).map(([s, n]) => ({ id: 1, name: n, url: `/company/${s}/consolidated/` })));
      }
      if (u.pathname.includes('/chart/')) return new Response(PE, { headers: { 'content-type': 'application/json' } });
      if (u.pathname.startsWith('/market/')) return new Response(INDUSTRY);
      const sym = u.pathname.split('/')[2];
      const name = companies[sym];
      if (!name) return new Response('not found', { status: 404 });
      return new Response(SCREENER.replaceAll('Reliance Industries', name).replaceAll('symbol=RELIANCE', `symbol=${sym}`).replaceAll('/RELIANCE/', `/${sym}/`));
    }
    if (u.host === 'query1.finance.yahoo.com') {
      const sym = u.pathname.split('/').pop()!.replace(/\.(NS|BO)$/, '');
      const { t, c } = weekly(sym === 'RELIANCE' ? 1000 : 100);
      return json({ chart: { result: [{ meta: { currency: 'INR', regularMarketPrice: c.at(-1)! * 1.02, regularMarketTime: t.at(-1), fiftyTwoWeekHigh: 1, fiftyTwoWeekLow: 1 }, timestamp: t, indicators: { quote: [{ close: c }] } }] } });
    }
    if (u.host === 'api.mfapi.in') {
      if (u.pathname === '/mf/search' && o.mfSearchDown) return new Response('down', { status: 503 });
      if (u.pathname === '/mf/search') {
        const q = (u.searchParams.get('q') ?? '').toLowerCase();
        return json(Object.entries(funds).filter(([, n]) => q.split(' ').every((w) => n.toLowerCase().includes(w))).map(([c, n]) => ({ schemeCode: Number(c), schemeName: n })));
      }
      const code = u.pathname.split('/').pop()!;
      if (!funds[code]) return json({ meta: {}, data: [] });
      const cat = /small/i.test(funds[code]) ? 'Equity Scheme - Small Cap Fund' : /index/i.test(funds[code]) ? 'Other Scheme - Index Funds' : 'Equity Scheme - Flexi Cap Fund';
      return json({ meta: { scheme_code: Number(code), scheme_name: funds[code], scheme_category: cat, fund_house: 'Test AMC' }, data: navs(code === '147625' ? 10 : 20) });
    }
    if (u.host === 'portal.amfiindia.com') {
      const lines = ['Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date', '', 'PPFAS Mutual Fund',
        ...Object.entries(funds).flatMap(([c, n]) => { const [name, plan] = n.split(' - '); return [`${c};INF0;-;${name};${plan};Growth;10.0;04-Dec-2026`, `9${c};INF1;-;${name};${plan};IDCW;10.0;04-Dec-2026`]; })];
      return new Response(lines.join('\n'));
    }
    if (u.host === 'www.nseindia.com') return new Response('denied', { status: 403 });
    if (u.host === 'api.anthropic.com') {
      if (!o.llm || o.llm.fail) return json({ type: 'error', error: { type: 'api_error', message: 'down' } }, 500);
      const body = JSON.parse(String(init?.body));
      const text = JSON.stringify(body.stream ? o.llm.draft : o.llm.critique ?? o.llm.draft);
      const usage = { input_tokens: 100, output_tokens: 50 };
      if (!body.stream) return json({ id: 'msg_c', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage });
      const ev: [string, unknown][] = [
        ['message_start', { type: 'message_start', message: { id: 'msg_d', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage } }],
        ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
        ...(text.match(/[\s\S]{1,15}/g) ?? []).map((piece) => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } }] as [string, unknown]),
        ['content_block_stop', { type: 'content_block_stop', index: 0 }],
        ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } }],
        ['message_stop', { type: 'message_stop' }],
      ];
      return new Response(ev.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
    }
    if (u.host === 'api.exa.ai' || u.host === 'api.search.tinyfish.ai') return json({ results: [] });
    throw new Error(`unexpected network call in test: ${url}`);
  };
}

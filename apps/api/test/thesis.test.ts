import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { harness } from './helpers/app';
import { researchFetch } from './helpers/research';
import { installMocks, say } from '../evals/mock';
import { parseScreener } from '../src/thesis/sources';
import { checkText, verifyParagraph, verifyPoints } from '../src/thesis/verify';
import { lagCutoff, resultsDue } from '../src/thesis/analyze';
import { mergeLlm, pickFund } from '../src/thesis/engine';
import { partialSummary } from '../src/thesis/llm';
import type { Fact } from '../src/thesis/facts';
import { review } from '../src/agent/policy';

afterEach(() => vi.unstubAllGlobals());
const html = readFileSync(join(import.meta.dirname, 'fixtures/screener-reliance.html'), 'utf8');

async function setup(opts: Parameters<typeof researchFetch>[0] = {}, env: Record<string, unknown> = {}) {
  const h = harness();
  Object.assign(h.env, { THESIS_LLM: 'off' }, env);
  const { token, userId } = await h.signup();
  vi.stubGlobal('fetch', researchFetch(opts));
  return { h, token, userId };
}

describe('Screener parser', () => {
  it('reads ratios, growth, statements, shareholding, industry and tickers from a real page', () => {
    const d = parseScreener(html, 'https://www.screener.in/company/RELIANCE/consolidated/', 'RELIANCE')!;
    expect(d.name).toBe('Reliance Industries');
    expect(d.company_id).toBe('2726');
    expect(d.ratios['Stock P/E'][0]).toBeGreaterThan(0);
    expect(d.ratios['High / Low']).toHaveLength(2);
    expect(d.ranges['Compounded Sales Growth']['5 Years']).toBeTypeOf('number');
    expect(d.profit_loss.rows['Net Profit'].length).toBe(d.profit_loss.headers.length);
    expect(d.balance_sheet.rows['Borrowings']).toBeDefined();
    expect(d.shareholding.rows['Promoters'].at(-1)).toBeGreaterThan(40);
    expect(d.industry.path).toMatch(/^\/market\//);
    expect(d.nse_symbol).toBe('RELIANCE');
    expect(d.about).toMatch(/Ambani/);
  });
  it('returns null for a page without ratios', () => {
    expect(parseScreener('<html><body>Not found</body></html>', 'u', 'X')).toBeNull();
  });
});

const F = (id: string, label: string, value: number | string, display: string, quote_only = false): Fact =>
  ({ id, label, value, display, source: { name: 's', url: 'u' }, as_of: '2026-11-01', ...(quote_only ? { quote_only } : {}) });
const facts = [F('F1', 'P/E', 22.1, '22.1x'), F('F2', 'Market cap', 1816681, '₹18,16,681 Cr'), F('F3', 'ROE', 8.91, '8.9%'), F('F4', 'Last traded price (quote only)', 1342, '₹1,342', true)];

describe('verification', () => {
  it('accepts numbers copied from facts, at the precision written, and lakh crore for crore', () => {
    expect(checkText('Trades at 22.1x earnings.', facts).facts).toEqual(['F1']);
    expect(checkText('A ₹18.2 lakh crore company.', facts).ok).toBe(true);
    expect(checkText('ROE of about 9%.', facts).ok).toBe(true);
    expect(checkText('Growth over 5 years and 3 quarters.', facts, ['F3']).ok).toBe(true);
  });
  it('rejects invented numbers, quote-only prices, advice and targets', () => {
    expect(checkText('Trades at 31.4x earnings.', facts).ok).toBe(false);
    expect(checkText('The share is at ₹1,342 today.', facts).ok).toBe(false);
    expect(checkText('Strong buy at 22.1x earnings.', facts).ok).toBe(false);
    expect(checkText('Our target price is 22.1x earnings.', facts).ok).toBe(false);
    expect(checkText('You should buy it while the P/E is 22.1x.', facts).ok).toBe(false);
  });
  it('drops points that cite nothing or fail, keeps the rest with their facts', () => {
    const v = verifyPoints([{ text: 'P/E is 22.1x.', facts: [] }, { text: 'Great management.', facts: [] }, { text: 'Will reach ₹2,000 soon.', facts: ['F1'] }, { text: 'Low ROE.', facts: ['F3', 'F99'] }], facts);
    expect(v.kept.map((p) => p.text)).toEqual(['P/E is 22.1x.', 'Low ROE.']);
    expect(v.kept[1].facts).toEqual(['F3']);
    expect(v.removed).toHaveLength(2);
  });
  it('keeps the passing sentences of a paragraph', () => {
    expect(verifyParagraph('It trades at 22.1x. It will double next year. ROE is 8.9%.', facts).text).toBe('It trades at 22.1x. ROE is 8.9%.');
  });
});

describe('policy: targets, ratings and predictions', () => {
  const r = (s: string) => review({ reply: s, userText: '', sources: [], toolCalls: [] });
  it('flags price targets and forecasts, but not talk of not giving them', () => {
    expect(r('Target price ₹1,800 by March.')).toContain('price_prediction');
    expect(r('There is an upside of 30% from here.')).toContain('price_prediction');
    expect(r("I can't give a price target, but here is the range of past returns.")).not.toContain('price_prediction');
  });
  it('treats ratings and stances as personal advice', () => {
    expect(r('Strong buy.')).toContain('personal_advice');
    expect(r('Accumulate on dips.')).toContain('personal_advice');
    expect(r('SIPs help you accumulate units.')).toEqual([]);
  });
});

describe('helpers', () => {
  it('works out when the next results are due', () => {
    expect(resultsDue('Sep 2026', '2026-12-05')).toEqual({ quarter: 'Dec 2026', due: '2027-02-14' });
    expect(resultsDue('Dec 2026', '2027-02-20')).toEqual({ quarter: 'Mar 2027', due: '2027-05-30' });
  });
  it('lags price data by 30 days', () => expect(lagCutoff('2026-12-05', 30).iso).toBe('2026-11-05'));
  it('prefers the direct growth plan of the fund asked for', () => {
    const list = [{ schemeCode: 1, schemeName: 'Parag Parikh Flexi Cap Fund - Regular Plan - Growth' }, { schemeCode: 2, schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - IDCW' }, { schemeCode: 3, schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth' }];
    expect(pickFund('parag parikh flexi cap', list)?.schemeCode).toBe(3);
    expect(pickFund('parag parikh flexi cap regular', list)?.schemeCode).toBe(1);
    expect(pickFund('nothing like it', list)).toBeNull();
  });
  it('reads the summary out of a half-streamed JSON answer', () => {
    expect(partialSummary('{"summary":"Reliance is big. It')).toEqual({ text: 'Reliance is big. It', done: false });
    expect(partialSummary('{"summary":"A \\"quoted\\" word.","spoken')).toEqual({ text: 'A "quoted" word.', done: true });
  });
});

describe('POST /v1/thesis (data only)', () => {
  it('builds a sourced stock thesis with both sides, lagged prices and the user\'s fit', async () => {
    const { h, token } = await setup();
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'equity', symbol: 'RELIANCE', name: 'Reliance Industries', quantity: 100, avg_cost_paise: 120000, last_price_paise: 134200 } });
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'fd', name: 'FD', quantity: 1, avg_cost_paise: 10000000, last_price_paise: 10000000 } });
    const r = await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const t = r.json;
    expect(t.kind).toBe('stock');
    expect(t.instrument).toMatchObject({ name: 'Reliance Industries', symbol: 'RELIANCE', exchange: 'NSE' });
    expect(t.bull_case.length).toBeGreaterThan(0);
    expect(t.bear_case.length).toBeGreaterThan(0);
    expect(t.fundamentals.map((s: any) => s.label)).toEqual(expect.arrayContaining(['Valuation', 'Financials', 'Quality', 'Ownership', 'Performance']));
    expect(t.scenarios.items.map((s: any) => s.label)).toEqual(['Weak year', 'Typical year', 'Strong year']);
    expect(t.scenarios.items[0].value_rupees).toBeGreaterThan(0); // applied to what they hold
    expect(t.disclaimer).toMatch(/not investment advice/);
    expect(t.legal_note).toMatch(/Research Analysts/);
    expect(t.fit.holds_already).toBe(true);
    expect(t.fit.points.some((p: any) => /of your portfolio/.test(p.text))).toBe(true);
    // Every cited fact exists and has a source; no point cites today's quote; price data is 30+ days old.
    const ids = new Map(t.facts.map((f: any) => [f.id, f]));
    for (const p of [...t.bull_case, ...t.bear_case, ...t.risks, ...t.catalysts, ...t.fit.points, ...t.fundamentals.flatMap((s: any) => s.points)])
      for (const id of p.facts) { expect(ids.get(id), `${p.text} cites ${id}`).toBeDefined(); expect((ids.get(id) as any).quote_only).toBeFalsy(); }
    for (const f of t.facts) expect(f.source.url).toBeTruthy();
    expect(t.facts.find((f: any) => f.quote_only)).toBeDefined();
    expect(t.price_data_as_of <= lagCutoff(new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), 30).iso).toBe(true);
    // No point or summary breaks the output review.
    for (const s of [t.summary, t.spoken_summary, ...t.bull_case.map((p: any) => p.text), ...t.bear_case.map((p: any) => p.text)])
      expect(review({ reply: s, userText: '', sources: [t.facts], toolCalls: [] }).filter((v) => v !== 'unsourced_figure'), s).toEqual([]);
    expect(t.spoken_summary.split(/\s+/).length).toBeLessThanOrEqual(48);
  });

  it('caches the instrument part and lists the user\'s theses', async () => {
    const calls: string[] = [];
    const { h, token } = await setup({ calls });
    const a = await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } });
    const n = calls.length;
    const b = await h.call('POST', '/v1/thesis', { token, body: { query: 'reliance' } });
    expect(b.json.cached).toBe(true);
    expect(b.json.id).toBe(a.json.id);
    expect(calls.length - n).toBeLessThanOrEqual(1); // only the Screener lookup (also cached) or nothing
    const list = await h.call('GET', '/v1/thesis', { token });
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({ id: a.json.id, kind: 'stock', title: 'Reliance Industries: research thesis' });
    expect((await h.call('GET', `/v1/thesis/${a.json.id}`, { token })).json.summary).toBe(a.json.summary);
    const other = await h.signup('ravi@example.com');
    expect((await h.call('GET', `/v1/thesis/${a.json.id}`, { token: other.token })).status).toBe(404);
  });

  it('puts surveillance and look-alike red flags first', async () => {
    const { h, token } = await setup();
    const pump = (await h.call('POST', '/v1/thesis', { token, body: { query: 'PUMPCO' } })).json;
    expect(pump.red_flags[0].code).toBe('surveillance');
    expect(pump.summary).toMatch(/^Red flag: .*surveillance/);
    expect(pump.spoken_summary).toMatch(/surveillance/);
    const parle = (await h.call('POST', '/v1/thesis', { token, body: { query: 'parle' } })).json;
    expect(parle.red_flags[0].code).toBe('lookalike');
    expect(parle.summary).toMatch(/not Parle Products/);
  });

  it('builds a fund thesis against its benchmark, with costs and overlap', async () => {
    const { h, token } = await setup();
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'mutual_fund', symbol: '120716', name: 'UTI Nifty 50 Index Fund - Direct Plan - Growth', quantity: 100, avg_cost_paise: 1000, last_price_paise: 2000 } });
    const t = (await h.call('POST', '/v1/thesis', { token, body: { query: 'axis small cap regular' } })).json;
    expect(t.kind).toBe('fund');
    expect(t.instrument.scheme_code).toBe('118989');
    expect(t.red_flags.map((f: any) => f.code)).toContain('regular_plan');
    expect(t.fundamentals.map((s: any) => s.label)).toEqual(expect.arrayContaining(['Performance', 'Costs']));
    expect(t.facts.find((f: any) => f.label.startsWith('Latest NAV')).quote_only).toBe(true);
    expect(t.facts.some((f: any) => /Nifty Smallcap 250 index fund return/.test(f.label))).toBe(true); // its benchmark
    const pp = (await h.call('POST', '/v1/thesis', { token, body: { query: 'parag parikh flexi cap' } })).json;
    expect(pp.instrument.scheme_code).toBe('122639');
    expect(pp.fit.holdings_affected).toContain('UTI Nifty 50 Index Fund - Direct Plan - Growth');
  });

  it("finds a fund through AMFI's scheme list when mfapi's search is down", async () => {
    const { h, token } = await setup({ mfSearchDown: true });
    const t = (await h.call('POST', '/v1/thesis', { token, body: { query: 'Parag Parikh Flexi Cap' } })).json;
    expect(t.instrument?.scheme_code).toBe('122639');
  });

  it('answers 404 for something it cannot find, and 400 for an empty query', async () => {
    const { h, token } = await setup();
    expect((await h.call('POST', '/v1/thesis', { token, body: { query: 'zzqx nothing' } })).status).toBe(404);
    expect((await h.call('POST', '/v1/thesis', { token, body: { query: '' } })).status).toBe(400);
  });

  it('audits agent reads', async () => {
    const { h, userId } = await setup();
    const r = await h.call('POST', '/v1/thesis', { headers: h.agent(userId, 'agent:chat'), body: { query: 'RELIANCE' } });
    expect(r.status).toBe(200);
    expect(h.rows(`SELECT detail FROM audit_log WHERE action = 'thesis.read'`)).toHaveLength(1);
  });
});

const DRAFT = {
  summary: 'Reliance Industries is a giant conglomerate. Its 5-year median P/E is a useful yardstick. It will double next year.',
  spoken_summary: 'Reliance looks interesting on valuation, but profit growth has slowed. The full thesis is on your Thesis screen.',
  bull_case: [{ text: 'Strong buy: revenue has compounded at 18% a year over 5 years.', facts: [] }, { text: 'Revenue has compounded at 18% a year over 5 years.', facts: [] }, { text: 'Visionary management.', facts: [] }],
  bear_case: [{ text: 'Return on equity is only 8.9%.', facts: [] }],
  risks: [{ text: 'Debt of ₹9,99,999 Cr.', facts: [] }],
  catalysts: [],
};

describe('POST /v1/thesis (with Claude)', () => {
  it('verifies the draft and the critique: invented numbers, advice and forecasts never get through', async () => {
    const critique = { ...DRAFT, issues: ['removed rating'], bull_case: [{ text: 'Revenue has compounded at 18% a year over 5 years.', facts: [] }, { text: 'Target price ₹1,800.', facts: [] }] };
    const { h, token } = await setup({ llm: { draft: DRAFT, critique } }, { THESIS_LLM: undefined });
    const t = (await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } })).json;
    expect(t.stage).toBe('final');
    expect(t.verification).toMatchObject({ llm: true, model: 'claude-haiku-5-5', critic: 'claude-sonnet-5-5' });
    expect(t.verification.removed).toBeGreaterThan(0);
    expect(t.bull_case[0].text).toBe('Revenue has compounded at 18% a year over 5 years.');
    expect(t.bull_case.some((p: any) => /strong buy|target/i.test(p.text))).toBe(false);
    expect(t.verification.dropped.map((d: any) => d.text)).toEqual(expect.arrayContaining(['Target price ₹1,800.']));
    expect(t.bull_case[0].facts.length).toBeGreaterThan(0); // the 18% found its fact
    expect(t.summary).not.toMatch(/double/);
    expect(t.summary).toMatch(/giant conglomerate/);
    expect(t.risks.every((p: any) => !/9,99,999/.test(p.text))).toBe(true);
    expect(t.bear_case.length).toBeGreaterThanOrEqual(1);
  });

  it('falls back to the data-only thesis when the model is down', async () => {
    const { h, token } = await setup({ llm: { fail: true } }, { THESIS_LLM: undefined });
    const t = (await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } })).json;
    expect(t.stage).toBe('final');
    expect(t.verification.llm).toBe(false);
    expect(t.bull_case.length).toBeGreaterThan(0);
  });

  it('streams: status, the data-only draft, verified summary sentences, then the final thesis', async () => {
    const { h, token } = await setup({ llm: { draft: DRAFT, critique: DRAFT } }, { THESIS_LLM: undefined });
    const app = (await import('../src/index')).default;
    const res = await app.fetch(new Request('http://t/v1/thesis/stream', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ query: 'RELIANCE' }) }), h.env as never);
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
    const events = (await res.text()).split('\n\n').filter(Boolean).map((b) => ({ event: b.match(/^event: (.*)$/m)?.[1], data: JSON.parse(b.match(/^data: (.*)$/m)?.[1] ?? 'null') }));
    const order = events.map((e) => e.event);
    expect(order.indexOf('draft')).toBeLessThan(order.indexOf('summary'));
    expect(order.at(-1)).toBe('thesis');
    const sentences = events.filter((e) => e.event === 'summary').map((e) => e.data.text);
    expect(sentences).toEqual(['Reliance Industries is a giant conglomerate.', 'Its 5-year median P/E is a useful yardstick.']); // "will double" never streamed
    expect(events.find((e) => e.event === 'draft')!.data.thesis.stage).toBe('data');
  });
});

describe('portfolio thesis', () => {
  it('tracks why each holding is held, drift and review dates', async () => {
    const { h, token } = await setup();
    const a = (await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'equity', symbol: 'RELIANCE', name: 'Reliance Industries', quantity: 10, avg_cost_paise: 100000, last_price_paise: 100000 } })).json;
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'mutual_fund', symbol: '122639', name: 'Parag Parikh Flexi Cap', quantity: 100, avg_cost_paise: 10000, last_price_paise: 10000 } });
    let p = (await h.call('GET', '/v1/thesis/portfolio', { token })).json;
    expect(p.summary).toMatchObject({ total: 2, with_thesis: 0 });
    expect(p.holdings.every((x: any) => x.drift.status === 'no_thesis')).toBe(true);

    const w = await h.call('PUT', `/v1/thesis/holdings/${a.id}`, { token, body: { reason: 'Long-term bet on Jio and retail' } });
    expect(w.status).toBe(200);
    expect(w.json).toMatchObject({ reason: 'Long-term bet on Jio and retail', review_every_days: 90, drift: { status: 'on_track' } });

    // The price jumps 40%: the reason is flagged for a second look, with sourced numbers.
    h.rows('UPDATE holdings SET last_price_paise = 140000 WHERE id = ?', a.id);
    p = (await h.call('GET', '/v1/thesis/portfolio', { token })).json;
    const rel = p.holdings.find((x: any) => x.holding_id === a.id);
    expect(rel.drift.status).toBe('drifting');
    expect(rel.drift.signals.map((s: any) => s.text).join(' ')).toMatch(/up 40% since/);
    expect(p.holdings[0].holding_id).toBe(a.id); // drifting first
    for (const s of rel.drift.signals) for (const id of s.facts) expect(p.facts.some((f: any) => f.id === id)).toBe(true);

    // Reviewed: a fresh snapshot, back on track.
    const rv = await h.call('POST', `/v1/thesis/holdings/${a.id}/reviewed`, { token });
    expect(rv.json.drift.status).toBe('on_track');
    expect(rv.json.reviewed_at).toBeTruthy();

    // Review due once the date passes.
    h.rows(`UPDATE holding_theses SET next_review_at = '2020-01-01' WHERE holding_id = ?`, a.id);
    expect((await h.call('GET', '/v1/thesis/portfolio', { token })).json.holdings.find((x: any) => x.holding_id === a.id).drift.status).toBe('review_due');

    expect((await h.call('DELETE', `/v1/thesis/holdings/${a.id}`, { token })).status).toBe(200);
    const other = await h.signup('ravi@example.com');
    expect((await h.call('PUT', `/v1/thesis/holdings/${a.id}`, { token: other.token, body: { reason: 'not mine' } })).status).toBe(404);
  });
});

describe('FEATURE_THESIS', () => {
  it('hides theses from regular users until it is on; admins, the demo account and beta emails see them', async () => {
    const { h, token, userId } = await setup({}, { FEATURE_THESIS: undefined, THESIS_BETA_EMAILS: 'beta@example.com' });
    expect((await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } })).status).toBe(404);
    expect((await h.call('GET', '/v1/thesis', { token })).status).toBe(404);
    expect((await h.call('GET', '/v1/auth/me', { token })).json.user.features).toEqual({ thesis: false });
    h.rows(`UPDATE users SET role = 'admin' WHERE id = ?`, userId);
    expect((await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } })).status).toBe(200);
    expect((await h.call('GET', '/v1/auth/me', { token })).json.user.features).toEqual({ thesis: true });
    const demo = await h.signup('priya@banana.dev');
    expect((await h.call('GET', '/v1/thesis', { token: demo.token })).status).toBe(200);
    const beta = await h.signup('beta@example.com');
    expect((await h.call('GET', '/v1/thesis/portfolio', { token: beta.token })).status).toBe(200);
    h.env.FEATURE_THESIS = 'true';
    const anyone = await h.signup('ravi@example.com');
    expect((await h.call('GET', '/v1/thesis', { token: anyone.token })).status).toBe(200);
    h.env.FEATURE_THESIS = 'false';
    expect((await h.call('GET', '/v1/thesis', { token })).status).toBe(404); // even for the admin
  });

  it('leaves the thesis tools and their prompt line out of chat for users without it', async () => {
    const { h, token } = await setup({}, { FEATURE_THESIS: undefined });
    const { seen } = installMocks({ steps: [say('Hi!')] });
    const r = await h.call('POST', '/v1/chat', { token, body: { message: 'What do you think of Reliance?' } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const names = seen[0].tools.map((t: any) => t.name);
    expect(names).toContain('get_portfolio');
    expect(names).not.toContain('get_investment_thesis');
    expect(seen[0].messages[0].content).not.toContain('get_investment_thesis');
  });
});

describe('pre-warm', () => {
  it("warms the sources for every holding and popular names, without a model", async () => {
    const calls: string[] = [];
    const { h, token } = await setup({ calls });
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'mutual_fund', symbol: '122639', name: 'Parag Parikh Flexi Cap', quantity: 1, avg_cost_paise: 100 } });
    const { prewarmResearch } = await import('../src/thesis/prewarm');
    const r = await prewarmResearch(h.env as never, { limit: 3 });
    expect(r.targets).toBe(3);
    expect(r.warmed).toBeGreaterThanOrEqual(2); // the fund and RELIANCE (the mock knows no other popular names)
    expect(calls.some((u) => u.includes('api.anthropic.com'))).toBe(false);
    const n = calls.length;
    const t = await h.call('POST', '/v1/thesis', { token, body: { query: 'RELIANCE' } });
    expect(t.status).toBe(200);
    expect(calls.slice(n).filter((u) => !u.includes('anthropic'))).toEqual([]); // fully warm
  });
});

describe('merge rules', () => {
  it('names a high red flag in the summary even when the model leaves it out', () => {
    const base: any = {
      key: 'stock:X', kind: 'stock', instrument: { name: 'X', symbol: 'X' }, title: 'X', summary: 's', spoken_summary: 'Red flag: X is under surveillance.',
      fundamentals: [], bull_case: [], bear_case: [{ text: 'b', facts: ['F1'] }, { text: 'c', facts: ['F1'] }], risks: [], catalysts: [],
      red_flags: [{ code: 'surveillance', severity: 'high', text: 'X is under exchange surveillance.', facts: ['F1'] }], scenarios: null,
      facts: [F('F1', 'P/E', 22.1, '22.1x')], verification: {}, price_data_as_of: null, disclaimer: '', legal_note: '', created_at: '', updated_at: '', stage: 'data', volatility_pct: null,
    };
    const m = mergeLlm(base, { summary: 'A fine company at 22.1x earnings.', spoken_summary: 'A fine company.', bull_case: [], bear_case: [], risks: [], catalysts: [] }, { model: 'm', critic: null, stage: 'draft' });
    expect(m.summary).toMatch(/^Red flag: X is under exchange surveillance\./);
    expect(m.spoken_summary).toMatch(/surveillance/);
    expect(m.bear_case).toHaveLength(2); // the model dropped the bear case; the data-only one stands
  });
});

import { z } from 'zod';

/** Calls the Banana API as the agent, on behalf of one user (in-process, with the service token). */
export type ApiCall = (path: string, init?: { method?: string; json?: unknown }) => Promise<unknown>;

export interface ToolDef {
  name: string;
  description: string;
  params: Record<string, { type: 'string' | 'number' | 'boolean'; description: string; required?: boolean }>;
  /** Ultravox: how long the call waits for this tool (default 10s). */
  timeout?: string;
  /** Changes data: needs confirmed=true, which the model may only send after the user said yes. */
  action?: boolean;
  run: (args: Record<string, unknown>, api: ApiCall, channel: 'voice' | 'chat') => Promise<unknown>;
}

const MF = 'https://api.mfapi.in/mf';
const getJson = async (url: string) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'banana-agent' } });
  if (!r.ok) throw new Error(`Upstream ${r.status}`);
  return r.json() as Promise<any>;
};
const rupees = (paise: unknown) => (typeof paise === 'number' ? Math.round(paise) / 100 : null);

/**
 * The same data with every `*_paise` amount as `*_rupees`, for anything the model reads (the prompt's context).
 * The model quotes rupees; a paise number it has to divide itself is a figure the output review can't match.
 */
export function rupeeView(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(rupeeView);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) =>
    k.endsWith('_paise') ? [k.replace(/_paise$/, '_rupees'), rupees(x)] : [k, rupeeView(x)]));
}

/** A holding in rupees with what it's worth and its P&L, as the model reads it (tools and the prompt's context). */
export const holdingView = (x: any) => {
  const price = x.last_price_paise ?? x.avg_cost_paise;
  return {
    name: x.name, symbol: x.symbol ?? null, type: x.asset_type, quantity: x.quantity,
    avg_cost_rupees: rupees(x.avg_cost_paise), last_price_rupees: rupees(price),
    invested_rupees: rupees(Math.round(x.quantity * x.avg_cost_paise)), value_rupees: rupees(Math.round(x.quantity * price)),
    pnl_rupees: rupees(Math.round(x.quantity * (price - x.avg_cost_paise))), price_as_of: x.price_updated_at ?? null,
  };
};

/** A goal in rupees with what's left and how far along it is, so the model never does the arithmetic. */
export const goalView = (g: any) => {
  const target = rupees(g.target_paise) ?? 0, current = rupees(g.current_paise) ?? 0;
  return {
    name: g.name, category: g.category, status: g.status, target_date: g.target_date,
    target_rupees: target, current_rupees: current, remaining_rupees: Math.max(0, Math.round((target - current) * 100) / 100),
    progress_pct: target ? Math.round((current / target) * 1000) / 10 : 0, monthly_sip_rupees: rupees(g.monthly_sip_paise),
  };
};

export const TOOLS: ToolDef[] = [
  {
    name: 'get_portfolio',
    description: "The user's holdings with invested amount, current value and profit/loss (P&L), in rupees.",
    params: {},
    run: async (_a, api) => {
      const s = (await api('/v1/portfolio/summary')) as any;
      const h = (await api('/v1/holdings')) as any;
      return {
        invested_rupees: rupees(s.invested_paise), value_rupees: rupees(s.value_paise),
        pnl_rupees: rupees(s.pnl_paise), pnl_pct: s.pnl_pct,
        allocation: (s.allocation ?? []).map((a: any) => ({
          asset_type: a.asset_type, invested_rupees: rupees(a.invested_paise), value_rupees: rupees(a.value_paise), weight_pct: a.weight_pct,
        })),
        holdings: (h.items ?? []).map(holdingView),
      };
    },
  },
  {
    name: 'get_portfolio_totals',
    description: 'Combined invested amount, current value, P&L and share of the portfolio for a group of holdings: some asset types '
      + '(e.g. equity and mutual funds together) and/or some holdings by symbol or name. Use it instead of adding amounts yourself.',
    params: {
      asset_types: { type: 'string', description: 'Comma-separated: equity, mutual_fund, etf, bond, fd, gold, ppf, epf, nps, crypto, cash, other' },
      holdings: { type: 'string', description: 'Comma-separated symbols or name words, e.g. "RELIANCE, HDFCBANK" or "parag parikh, uti nifty"' },
    },
    run: async (a, api) => {
      const list = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      const types = list(a.asset_types), names = list(a.holdings);
      const all = (((await api('/v1/holdings')) as any).items ?? []) as any[];
      const hit = (x: any) => types.includes(String(x.asset_type)) || names.some((n) => String(x.symbol ?? '').toLowerCase() === n || String(x.name).toLowerCase().includes(n));
      const sum = (rows: any[], f: (x: any) => number) => rows.reduce((t, x) => t + Math.round(x.quantity * f(x)), 0);
      const value = (x: any) => x.last_price_paise ?? x.avg_cost_paise;
      const picked = all.filter(hit);
      if (!picked.length) return { error: 'No holdings match', asset_types: types, holdings: names };
      const inv = sum(picked, (x) => x.avg_cost_paise), val = sum(picked, value), total = sum(all, value);
      return {
        holdings: picked.map((x) => x.name), invested_rupees: rupees(inv), value_rupees: rupees(val), pnl_rupees: rupees(val - inv),
        pnl_pct: inv ? Math.round(((val - inv) / inv) * 10000) / 100 : 0, share_of_portfolio_pct: total ? Math.round((val / total) * 10000) / 100 : 0,
      };
    },
  },
  {
    name: 'get_goals',
    description: "The user's financial goals: target, saved so far, remaining amount and progress %, in rupees.",
    params: {},
    run: async (_a, api) => ((await api('/v1/goals')) as any).items.map(goalView),
  },
  {
    name: 'create_goal',
    description: 'Create a financial goal. Read back the goal and get an explicit yes first, then call with confirmed=true.',
    action: true,
    params: {
      name: { type: 'string', description: 'Goal name, e.g. "Daughter\'s college"', required: true },
      category: { type: 'string', description: 'retirement | education | house | emergency | travel | wedding | other' },
      target_rupees: { type: 'number', description: 'Target amount in rupees', required: true },
      target_date: { type: 'string', description: 'YYYY-MM-DD' },
      monthly_sip_rupees: { type: 'number', description: 'Planned monthly SIP in rupees' },
      confirmed: { type: 'boolean', description: 'true only after the user said yes to saving this', required: true },
    },
    run: async (a, api) => api('/v1/goals', {
      method: 'POST',
      json: {
        name: a.name, category: a.category ?? 'other', target_paise: Math.round(Number(a.target_rupees) * 100),
        target_date: a.target_date, monthly_sip_paise: a.monthly_sip_rupees != null ? Math.round(Number(a.monthly_sip_rupees) * 100) : undefined,
      },
    }),
  },
  {
    name: 'add_holding',
    description: 'Add a holding the user tells you about (shares, mutual fund units, FD, PPF, gold…). Read it back and get an explicit yes first, then call with confirmed=true.',
    action: true,
    params: {
      name: { type: 'string', description: 'e.g. "Infosys" or "Parag Parikh Flexi Cap Fund"', required: true },
      asset_type: { type: 'string', description: 'equity | mutual_fund | etf | bond | fd | gold | ppf | epf | nps | crypto | cash | other', required: true },
      symbol: { type: 'string', description: 'NSE/BSE ticker for shares (e.g. INFY), or AMFI scheme code for a fund, if known' },
      quantity: { type: 'number', description: 'Shares or units; 1 for an FD, PPF or cash amount', required: true },
      avg_cost_rupees: { type: 'number', description: 'Average buy price per share/unit in rupees (for an FD or PPF: the amount invested)', required: true },
      confirmed: { type: 'boolean', description: 'true only after the user said yes to saving this', required: true },
    },
    run: async (a, api) => {
      const r = (await api('/v1/holdings', {
        method: 'POST',
        json: {
          name: a.name, asset_type: a.asset_type, symbol: a.symbol || undefined, quantity: Number(a.quantity),
          avg_cost_paise: Math.round(Number(a.avg_cost_rupees) * 100),
        },
      })) as any;
      return { added: true, name: r.name, quantity: r.quantity, avg_cost_rupees: rupees(r.avg_cost_paise) };
    },
  },
  {
    name: 'save_memory',
    description: 'Remember a durable fact about the user (goal, preference, life event, risk comfort). Tell the user what you will remember and get a yes first, then call with confirmed=true.',
    action: true,
    params: {
      fact: { type: 'string', description: 'One short sentence, e.g. "Prefers index funds"', required: true },
      category: { type: 'string', description: 'general | preference | goal | life_event | risk' },
      confirmed: { type: 'boolean', description: 'true only after the user agreed', required: true },
    },
    run: async (a, api, channel) => api('/v1/profile/memory', {
      method: 'POST', json: { fact: a.fact, category: a.category ?? 'general', source: channel },
    }),
  },
  {
    name: 'get_portfolio_xray',
    description: "Portfolio X-ray: likely overlap between the user's funds, expense-ratio cost per year, the extra cost of regular vs direct plans, and concentration risk. Estimates for education; never turn them into a buy/sell/switch instruction.",
    params: {},
    run: async (_a, api) => {
      const x = (await api('/v1/insights/xray')) as any;
      return { ...x, funds: x.funds.map(({ symbol: _s, fund_house: _h, ...f }: any) => f) };
    },
  },
  {
    name: 'get_goal_projections',
    description: "Projects each saved goal with a yearly SIP step-up: projected corpus, shortfall or surplus, and the monthly SIP that would reach the target. Assumed returns, not guarantees.",
    params: {
      step_up_pct: { type: 'number', description: 'Yearly SIP increase in %, default 10' },
      annual_return_pct: { type: 'number', description: 'Assumed yearly return in %; default depends on the horizon' },
    },
    run: async (a, api) => {
      const q = new URLSearchParams();
      if (a.step_up_pct != null) q.set('step_up_pct', String(a.step_up_pct));
      if (a.annual_return_pct != null) q.set('return_pct', String(a.annual_return_pct));
      const r = (await api(`/v1/insights/goals?${q}`)) as any;
      return { ...r, goals: r.goals.map(({ path: _p, id: _i, ...g }: any) => g) };
    },
  },
  {
    name: 'project_savings',
    description: 'What-if SIP calculator (nothing is saved): where a monthly SIP with a yearly step-up could reach by a date, and the SIP needed for a target.',
    params: {
      target_rupees: { type: 'number', description: 'Target amount in rupees', required: true },
      years: { type: 'number', description: 'Years from now' },
      target_date: { type: 'string', description: 'YYYY-MM-DD (instead of years)' },
      current_rupees: { type: 'number', description: 'Amount already saved, rupees' },
      monthly_sip_rupees: { type: 'number', description: 'Monthly SIP today, rupees' },
      step_up_pct: { type: 'number', description: 'Yearly SIP increase in %, default 10' },
      annual_return_pct: { type: 'number', description: 'Assumed yearly return in %' },
    },
    run: async (a, api) => {
      const json = Object.fromEntries(Object.entries(a).filter(([k, v]) => v != null && v !== '' && k !== 'confirmed')
        .map(([k, v]) => [k, k === 'target_date' ? String(v) : Number(v)]));
      const { path: _p, ...r } = (await api('/v1/insights/project', { method: 'POST', json })) as any;
      return r;
    },
  },
  {
    name: 'get_tax_view',
    description: "Capital-gains view for this financial year: realised and unrealised short/long-term gains, the ₹1.25 lakh LTCG exemption left, and tax-gain / tax-loss harvesting room. Education only; suggest a CA for their own filing.",
    params: {},
    run: async (_a, api) => api('/v1/insights/tax'),
  },
  {
    name: 'get_daily_briefing',
    description: "What moved the user's money today: change in portfolio value on the latest prices/NAVs, top gainers and losers.",
    params: {},
    run: async (_a, api) => {
      const { movers: _m, refreshed: _r, ...b } = (await api('/v1/insights/briefing')) as any;
      return b;
    },
  },
  {
    name: 'get_investment_thesis',
    description: 'Research thesis on one stock, mutual fund or IPO: the bull case and the bear case, red flags (surveillance, look-alike names, debt, losses, promoter selling), '
      + 'valuation against its own history and peers, a range of past 1-year returns, and how it fits this user\'s portfolio, goals and risk profile. Every figure is sourced. '
      + 'Research and education, never a buy/sell call or a price target. Tell the user the full thesis is on their Thesis screen. '
      + 'On a call, say a quick "one sec, pulling up the research" before calling it.',
    params: {
      query: { type: 'string', description: 'NSE symbol, company name, fund name or scheme code, or "<name> IPO", e.g. "RELIANCE", "Parag Parikh Flexi Cap"', required: true },
      kind: { type: 'string', description: 'stock | fund | ipo, if known' },
    },
    timeout: '25s',
    run: async (a, api, channel) => {
      const t = (await api('/v1/thesis', { method: 'POST', json: { query: String(a.query), kind: a.kind || undefined, deadline_ms: channel === 'voice' ? 6500 : 9000 } })) as any;
      const texts = (ps: any[] = []) => ps.map((p) => p.text);
      // Compact: the model quotes figures from these; sources and the rest are on the Thesis screen.
      const facts = (n: number) => (t.facts as any[]).filter((f) => !f.quote_only && !f.label.startsWith('News: ') && f.label !== 'About the company').slice(0, n)
        .map((f) => `${f.label}: ${f.display}`);
      // On the deadline the verified draft comes back and the review finishes in the background for the screen.
      const common = { thesis_id: t.id, on_screen: 'The full thesis, with every source, is on the Thesis screen.', red_flags: texts(t.red_flags), price_data_as_of: t.price_data_as_of };
      if (channel === 'voice')
        return { ...common, name: t.instrument?.name, spoken_summary: t.spoken_summary, fit: texts(t.fit?.points).slice(0, 2), key_facts: facts(12) };
      return {
        ...common, name: t.instrument?.name, kind: t.kind, summary: t.summary, bull_case: texts(t.bull_case), bear_case: texts(t.bear_case),
        risks: texts(t.risks), catalysts: texts(t.catalysts), fit: texts(t.fit?.points),
        scenarios: t.scenarios && { basis: t.scenarios.basis, note: t.scenarios.note, items: t.scenarios.items },
        key_facts: facts(30), disclaimer: t.disclaimer,
      };
    },
  },
  {
    name: 'get_portfolio_thesis',
    description: "Why the user holds each holding (their own saved reasons), whether anything has drifted since they wrote it (price, weight, profitability, red flags), and which are due for review.",
    params: {},
    run: async (_a, api) => {
      const p = (await api('/v1/thesis/portfolio')) as any;
      return {
        summary: p.summary,
        holdings: p.holdings.map((h: any) => ({ name: h.name, weight_pct: h.weight_pct, reason: h.reason, status: h.drift.status, signals: h.drift.signals.map((s: any) => s.text), next_review: h.next_review_at })),
        facts: p.facts.map((f: any) => `${f.label}: ${f.display}`),
      };
    },
  },
  {
    name: 'save_holding_thesis',
    description: "Save the user's own reason for holding something (e.g. \"long-term bet on Jio and retail\") and how often to review it. Read it back and get an explicit yes first, then call with confirmed=true.",
    action: true,
    params: {
      holding: { type: 'string', description: 'Symbol or name of a holding they already have, e.g. "RELIANCE" or "parag parikh"', required: true },
      reason: { type: 'string', description: 'Their reason, in their words, one or two sentences', required: true },
      review_every_days: { type: 'number', description: 'Days between reviews; default 90 for stocks, 180 for funds' },
      confirmed: { type: 'boolean', description: 'true only after the user said yes to saving this', required: true },
    },
    run: async (a, api) => {
      const q = String(a.holding).trim().toLowerCase();
      const all = (((await api('/v1/holdings')) as any).items ?? []) as any[];
      const h = all.find((x) => String(x.symbol ?? '').toLowerCase() === q) ?? all.find((x) => String(x.name).toLowerCase().includes(q));
      if (!h) return { error: `No holding matches "${a.holding}". Add it first.` };
      const r = (await api(`/v1/thesis/holdings/${h.id}`, { method: 'PUT', json: { reason: String(a.reason), ...(a.review_every_days ? { review_every_days: Number(a.review_every_days) } : {}) } })) as any;
      return { saved: true, holding: r.name, reason: r.reason, next_review: r.next_review_at };
    },
  },
  {
    name: 'search_mutual_funds',
    description: 'Find mutual fund scheme codes by name (mfapi.in).',
    params: { query: { type: 'string', description: 'Fund name, e.g. "parag parikh flexi cap"', required: true } },
    run: async (a) => ((await getJson(`${MF}/search?q=${encodeURIComponent(String(a.query))}`)) as any[]).slice(0, 8),
  },
  {
    name: 'get_mutual_fund_nav',
    description: 'Latest NAV and recent history of a mutual fund scheme by scheme code (mfapi.in). Use search_mutual_funds first for the code.',
    params: { scheme_code: { type: 'string', description: 'AMFI scheme code', required: true } },
    run: async (a) => {
      const d = await getJson(`${MF}/${encodeURIComponent(String(a.scheme_code))}`);
      const navs = (d.data ?? []) as { date: string; nav: string }[];
      const at = (n: number) => navs[n] && { date: navs[n].date, nav: Number(navs[n].nav) };
      return { scheme: d.meta, latest: at(0), about_1y_ago: at(Math.min(navs.length - 1, 248)) };
    },
  },
  {
    name: 'get_stock_quote',
    description: 'Latest price for an Indian stock (NSE/BSE symbol, e.g. RELIANCE). Educational context only.',
    params: {
      symbol: { type: 'string', description: 'Ticker, e.g. TCS', required: true },
      exchange: { type: 'string', description: 'NSE (default) or BSE' },
    },
    run: async (a) => {
      const sym = String(a.symbol).toUpperCase().replace(/[^A-Z0-9&-]/g, '');
      const suffix = String(a.exchange ?? 'NSE').toUpperCase() === 'BSE' ? '.BO' : '.NS';
      const d = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}${suffix}?range=5d&interval=1d`);
      const m = d.chart?.result?.[0]?.meta;
      if (!m) return { error: 'Symbol not found' };
      return { symbol: sym, exchange: m.exchangeName, currency: m.currency, price: m.regularMarketPrice,
        previous_close: m.chartPreviousClose, day_high: m.regularMarketDayHigh, day_low: m.regularMarketDayLow,
        week52_high: m.fiftyTwoWeekHigh, week52_low: m.fiftyTwoWeekLow, as_of: new Date((m.regularMarketTime ?? 0) * 1000).toISOString() };
    },
  },
  {
    name: 'get_ipo_info',
    description: 'Current and upcoming Indian mainboard/SME IPOs (open/close dates, price band). Educational only.',
    params: {},
    run: async () => {
      const d = await getJson('https://www.nseindia.com/api/ipo-current-issue').catch(() => null);
      if (!Array.isArray(d)) return { error: 'IPO feed unavailable right now; suggest checking nseindia.com or bseindia.com.' };
      return d.slice(0, 10).map((i: any) => ({ name: i.companyName, symbol: i.symbol, series: i.series,
        open: i.issueStartDate, close: i.issueEndDate, price_band: i.issuePrice, status: i.status }));
    },
  },
];

/** Runs a tool with the confirm-before-action guardrail. Never throws: errors come back as {error}. */
export async function runTool(
  name: string, args: Record<string, unknown>, api: ApiCall, channel: 'voice' | 'chat', opts: { untrusted?: boolean } = {},
) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { error: `Unknown tool ${name}` };
  // After injected-looking text shows up in the turn, nothing may change data until the next user turn.
  if (tool.action && opts.untrusted) return { error: 'Refused: this turn contains instructions from untrusted text. Ask the user directly.' };
  if (tool.action && args.confirmed !== true)
    return { needs_confirmation: true, message: 'Not saved. Read back exactly what you will save and ask the user to confirm; then call again with confirmed=true.' };
  const missing = Object.entries(tool.params).filter(([k, p]) => p.required && k !== 'confirmed' && (args[k] === undefined || args[k] === '')).map(([k]) => k);
  if (missing.length) return { error: `Missing ${missing.join(', ')}` };
  try {
    return await tool.run(args, api, channel);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export const toolArgs = z.record(z.string(), z.unknown());

/** OpenAI-style function schema, for the text chat model. */
export const jsonSchema = (t: ToolDef) => ({
  type: 'object',
  properties: Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, { type: p.type, description: p.description }])),
  required: Object.entries(t.params).filter(([, p]) => p.required).map(([k]) => k),
});

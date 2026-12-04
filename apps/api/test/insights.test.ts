import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyFund, typicalOverlap } from '../src/insights/funds';
import { costOverYears, xray } from '../src/insights/xray';
import { monthsUntil, project, projectGoal, requiredSip } from '../src/insights/goals';
import { financialYear, taxView } from '../src/insights/tax';
import { briefing } from '../src/insights/briefing';
import { harness } from './helpers/app';

const fund = (name: string, rupeesValue: number, extra: Record<string, unknown> = {}) =>
  ({ asset_type: 'mutual_fund', symbol: null, name, quantity: rupeesValue / 100, avg_cost_paise: 10000, last_price_paise: 10000, ...extra });

describe('fund classification', () => {
  it('reads plan, category and benchmark from the scheme name', () => {
    expect(classifyFund('Axis Bluechip Fund - Direct Plan - Growth')).toMatchObject({ kind: 'large_cap', plan: 'direct', equity: true });
    expect(classifyFund('UTI Nifty 50 Index Fund - Regular Plan - Growth')).toMatchObject({ kind: 'index', plan: 'regular', benchmark: 'nifty50' });
    expect(classifyFund('Nippon India ETF Nifty BeES', null, 'etf')).toMatchObject({ kind: 'etf', benchmark: 'nifty50' });
    expect(classifyFund('HDFC Liquid Fund - Direct Plan')).toMatchObject({ kind: 'liquid', equity: false });
    expect(classifyFund('ICICI Prudential Banking and PSU Debt Fund')).toMatchObject({ kind: 'debt', equity: false });
    expect(classifyFund('Some Fund', 'Equity Scheme - Small Cap Fund')).toMatchObject({ kind: 'small_cap' });
  });
  it('estimates overlap: same index ≈ identical, large vs small low, debt none', () => {
    const n1 = classifyFund('UTI Nifty 50 Index Fund'), n2 = classifyFund('HDFC Nifty 50 Index Fund');
    expect(typicalOverlap(n1, n2)).toBe(95);
    expect(typicalOverlap(classifyFund('Axis Bluechip Fund'), classifyFund('Nippon Small Cap Fund'))).toBeLessThan(15);
    expect(typicalOverlap(classifyFund('Axis Bluechip Fund'), classifyFund('HDFC Liquid Fund'))).toBe(0);
  });
});

describe('x-ray', () => {
  it('costs over years compound off the assumed return', () => {
    expect(costOverYears(100000, 1)).toBe(Math.round(100000 * (1.1 ** 10 - 1.09 ** 10)));
  });
  it('finds regular-plan cost, overlap and concentration', () => {
    const x = xray([
      fund('UTI Nifty 50 Index Fund - Regular Plan', 200000),
      fund('HDFC Nifty 50 Index Fund - Direct Plan', 200000),
      fund('Parag Parikh Flexi Cap Fund - Direct Plan', 100000, { expense_ratio_pct: 0.63 }),
      { asset_type: 'equity', symbol: 'INFY', name: 'Infosys', quantity: 100, avg_cost_paise: 150000, last_price_paise: 150000 },
    ]);
    expect(x.total_value_rupees).toBe(650000);
    expect(x.direct_vs_regular.regular_plan_funds).toHaveLength(1);
    expect(x.direct_vs_regular.annual_gap_rupees).toBe(600); // 0.3% of 2 lakh
    expect(x.funds.find((f) => f.name.startsWith('Parag'))).toMatchObject({ expense_ratio_pct: 0.63, expense_ratio_source: 'reported', annual_cost_rupees: 630 });
    expect(x.overlap.pairs[0]).toMatchObject({ overlap_pct: 95 });
    expect(x.concentration.flags.some((f) => f.includes('Infosys'))).toBe(true);
    expect(x.concentration.top_holding?.name).toMatch(/Nifty 50/);
  });
  it('handles an empty portfolio', () => {
    const x = xray([]);
    expect(x.total_value_rupees).toBe(0);
    expect(x.concentration.level).toBe('none');
  });
});

describe('goal projections', () => {
  it('steps the SIP up every 12 months', () => {
    expect(project({ currentRupees: 0, monthlySipRupees: 1000, months: 24, annualReturnPct: 0, stepUpPct: 10 })).toMatchObject({ value_rupees: 25200, invested_rupees: 25200 });
  });
  it('matches the annuity-due formula without a step-up', () => {
    const r = 1.12 ** (1 / 12) - 1, n = 120;
    const expected = Math.round(5000 * (((1 + r) ** n - 1) / r) * (1 + r));
    expect(project({ currentRupees: 0, monthlySipRupees: 5000, months: n, annualReturnPct: 12, stepUpPct: 0 }).value_rupees).toBe(expected);
  });
  it('finds the smallest SIP that reaches the target', () => {
    const input = { currentRupees: 50000, months: 60, annualReturnPct: 10, stepUpPct: 10 };
    const sip = requiredSip(1000000, input);
    expect(project({ ...input, monthlySipRupees: sip }).value_rupees).toBeGreaterThanOrEqual(1000000);
    expect(project({ ...input, monthlySipRupees: sip - 1 }).value_rupees).toBeLessThan(1000000);
    expect(requiredSip(10, input)).toBe(0);
  });
  it('projects a saved goal with range and step-up', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    expect(monthsUntil('2036-12-05', now)).toBe(120);
    const g = projectGoal({ name: 'College', target_paise: 50_00_000_00, current_paise: 5_00_000_00, monthly_sip_paise: 15_000_00, target_date: '2036-12-05' }, { now });
    expect(g).toMatchObject({ months_left: 120, assumed_return_pct: 11, step_up_pct: 10 });
    if (!('projected_rupees' in g)) throw new Error('no projection');
    expect(g.projected_rupees).toBeGreaterThan(g.projected_without_step_up_rupees);
    expect(g.range_rupees.lower_return).toBeLessThan(g.projected_rupees);
    expect(g.required_sip_rupees).toBeLessThan(g.required_sip_without_step_up_rupees);
    expect(projectGoal({ name: 'Someday', target_paise: 100, current_paise: 0, monthly_sip_paise: 0, target_date: null })).toMatchObject({ months_left: null });
  });
});

describe('tax view', () => {
  it('labels financial years', () => {
    expect(financialYear('2026-12-05').label).toBe('2026-27');
    expect(financialYear('2027-03-31').label).toBe('2026-27');
    expect(financialYear('2027-04-01').label).toBe('2027-28');
  });
  it('matches sells to lots FIFO and splits short/long term', () => {
    const t = taxView(
      [{ asset_type: 'equity', symbol: 'INFY', name: 'Infosys', quantity: 8, avg_cost_paise: 15000, last_price_paise: 18000 }],
      [
        { asset_type: 'equity', symbol: 'INFY', txn_date: '2024-01-10', kind: 'buy', units: 10, price_paise: 10000 },
        { asset_type: 'equity', symbol: 'INFY', txn_date: '2026-09-01', kind: 'buy', units: 10, price_paise: 15000 },
        { asset_type: 'equity', symbol: 'INFY', txn_date: '2026-10-01', kind: 'sell', units: 12, price_paise: 20000 },
      ],
      '2026-12-05',
    );
    expect(t.financial_year).toBe('2026-27');
    expect(t.realised).toMatchObject({ equity_long_term_rupees: 1000, equity_short_term_rupees: 100, estimated_tax_rupees: 20 });
    expect(t.unrealised).toMatchObject({ equity_short_term_rupees: 240, equity_long_term_rupees: 0 });
    expect(t.ltcg_exemption).toEqual({ limit_rupees: 125000, used_rupees: 1000, remaining_rupees: 124000 });
  });
  it('finds harvesting room and losses; debt bought after April 2023 is slab-rated', () => {
    const t = taxView([
      { asset_type: 'mutual_fund', symbol: '1', name: 'UTI Nifty 50 Index Fund', quantity: 1000, avg_cost_paise: 10000, last_price_paise: 20000, acquired_at: '2022-05-01' },
      { asset_type: 'equity', symbol: 'X', name: 'Loser Ltd', quantity: 100, avg_cost_paise: 50000, last_price_paise: 30000, acquired_at: '2026-06-01' },
      { asset_type: 'mutual_fund', symbol: '2', name: 'HDFC Corporate Bond Fund', quantity: 100, avg_cost_paise: 10000, last_price_paise: 11000, acquired_at: '2023-06-01' },
    ], [], '2026-12-05');
    expect(t.unrealised.equity_long_term_rupees).toBe(100000);
    expect(t.harvesting.gains.room_rupees).toBe(100000);
    expect(t.harvesting.losses.holdings[0]).toMatchObject({ name: 'Loser Ltd', term: 'short', loss_rupees: 20000 });
    expect(t.unrealised.by_holding.find((h) => h.name.includes('Bond'))).toMatchObject({ class: 'debt', taxed_at_slab: true });
  });
  it('leaves FDs, PPF and other interest products out of capital gains', () => {
    const t = taxView([
      { asset_type: 'fd', symbol: null, name: 'SBI FD', quantity: 1, avg_cost_paise: 200000_00, last_price_paise: 214200_00 },
      { asset_type: 'ppf', symbol: null, name: 'PPF', quantity: 1, avg_cost_paise: 100_00, last_price_paise: 120_00 },
    ], [], '2026-12-05');
    expect(t.unrealised.by_holding).toEqual([]);
    expect(t.unrealised.other_rupees).toBe(0);
  });
  it('flags lots about to turn long-term and estimated dates', () => {
    const t = taxView([{ asset_type: 'equity', symbol: 'A', name: 'A Ltd', quantity: 10, avg_cost_paise: 100, last_price_paise: 200, created_at: '2025-12-20 10:00:00' }], [], '2026-12-05');
    const h = t.unrealised.by_holding[0];
    expect(h.dates_estimated).toBe(true);
    expect(h.turning_long_term_soon[0]).toMatchObject({ on: '2026-12-20' });
  });
});

describe('daily briefing', () => {
  it('sums moves and names the biggest mover', () => {
    const b = briefing([
      { name: 'Infosys', asset_type: 'equity', symbol: 'INFY', quantity: 10, avg_cost_paise: 150000, last_price_paise: 190000, prev_price_paise: 180000 },
      { name: 'Axis Bluechip', asset_type: 'mutual_fund', symbol: '120503', quantity: 100, avg_cost_paise: 5000, last_price_paise: 6000, prev_price_paise: 6100 },
      { name: 'FD', asset_type: 'fd', symbol: null, quantity: 1, avg_cost_paise: 100000, last_price_paise: null },
    ]);
    expect(b.day_change_rupees).toBe(1000 - 100);
    expect(b.top_gainers[0].name).toBe('Infosys');
    expect(b.top_losers[0]).toMatchObject({ name: 'Axis Bluechip', change_rupees: -100 });
    expect(b.headline).toContain('rose ₹900');
    expect(b.not_priced).toEqual(['FD']);
  });
});

describe('insights routes', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubMarket = () => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
    if (u.host === 'api.mfapi.in') return json({ meta: { scheme_category: 'Equity Scheme - Large Cap Fund', fund_house: 'Axis Mutual Fund', isin_growth: 'INF846K01DP8' },
      data: [{ date: '04-12-2026', nav: '62.47' }, { date: '03-12-2026', nav: '62.11' }] });
    if (u.host === 'query1.finance.yahoo.com') return json({ chart: { result: [{ meta: { regularMarketPrice: 1900, previousClose: 1876.4, regularMarketTime: 1796342400 } }] } });
    throw new Error(`unexpected ${u}`);
  }));

  it('serves x-ray, goals, what-if, tax and briefing, and refreshes live prices', async () => {
    stubMarket();
    const h = harness();
    const { token, userId } = await h.signup();
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'equity', symbol: 'INFY', name: 'Infosys', exchange: 'NSE', quantity: 10, avg_cost_paise: 150000 } });
    await h.call('POST', '/v1/holdings', { token, body: { asset_type: 'mutual_fund', symbol: '120503', name: 'Axis Bluechip Fund - Regular Plan - Growth', quantity: 100, avg_cost_paise: 5000, acquired_at: '2023-01-15' } });
    await h.call('POST', '/v1/goals', { token, body: { name: 'House', category: 'house', target_paise: 50_00_000_00, monthly_sip_paise: 20_000_00, target_date: '2034-01-01' } });
    const tx = await h.call('POST', '/v1/transactions', { token, body: { asset_type: 'equity', symbol: 'INFY', txn_date: '2025-02-01', kind: 'buy', units: 10, price_paise: 150000 } });
    expect(tx.status).toBe(201);

    const b = await h.call('GET', '/v1/insights/briefing', { token });
    expect(b.status).toBe(200);
    expect(b.json.refreshed).toMatchObject({ updated: 2, failed: 0 });
    expect(b.json.day_change_rupees).toBe(Math.round(10 * (1900 - 1876.4) + 100 * (62.47 - 62.11)));
    const fundRow = h.rows(`SELECT * FROM holdings WHERE symbol = '120503'`)[0];
    expect(fundRow).toMatchObject({ last_price_paise: 6247, prev_price_paise: 6211, price_date: '2026-12-04', fund_house: 'Axis Mutual Fund', isin: 'INF846K01DP8' });

    const x = await h.call('GET', '/v1/insights/xray', { token });
    expect(x.json.direct_vs_regular.regular_plan_funds).toHaveLength(1);
    expect(x.json.disclaimer).toMatch(/not investment/);

    const g = await h.call('GET', '/v1/insights/goals?step_up_pct=5', { token });
    expect(g.json.goals[0]).toMatchObject({ name: 'House', step_up_pct: 5 });

    const w = await h.call('POST', '/v1/insights/project', { token, body: { target_rupees: 1000000, years: 5, monthly_sip_rupees: 10000, annual_return_pct: 0, step_up_pct: 0 } });
    expect(w.json).toMatchObject({ months: 60, projected_rupees: 600000, gap_rupees: 400000, required_sip_rupees: 16667 });
    expect((await h.call('POST', '/v1/insights/project', { token, body: { target_rupees: 1 } })).status).toBe(400);

    const t = await h.call('GET', '/v1/insights/tax', { token });
    expect(t.status).toBe(200);
    expect(t.json.unrealised.by_holding.find((r: any) => r.name === 'Infosys')).toMatchObject({ dates_estimated: false });

    // Agent reads are audited; the user's own reads are not.
    expect(h.rows(`SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'insights.read'`, userId)).toHaveLength(0);
    await h.call('GET', '/v1/insights/xray', { headers: h.agent(userId, 'agent:chat') });
    expect(h.rows(`SELECT actor FROM audit_log WHERE user_id = ? AND action = 'insights.read'`, userId)).toEqual([{ actor: 'agent:chat' }]);
  });

  it('keeps users apart and skips non-scheme-code fund symbols', async () => {
    stubMarket();
    const h = harness();
    const a = await h.signup('a@example.com'), b = await h.signup('b@example.com');
    await h.call('POST', '/v1/holdings', { token: a.token, body: { asset_type: 'mutual_fund', symbol: 'INF846K01DP8', name: 'Axis Bluechip', quantity: 1, avg_cost_paise: 100 } });
    await h.call('POST', '/v1/holdings', { token: b.token, body: { asset_type: 'equity', symbol: 'INFY', name: 'Infosys', quantity: 1, avg_cost_paise: 100 } });
    const r = await h.call('POST', '/v1/insights/prices/refresh', { token: a.token });
    expect(r.json).toMatchObject({ updated: 0, symbols: 0 });
    expect((await h.call('GET', '/v1/insights/xray', { token: a.token })).json.total_value_rupees).toBe(1);
  });
});

/**
 * Portfolio X-ray: fund overlap, expense-ratio drag, direct-vs-regular cost gap and concentration risk.
 * Pure functions over holdings rows; figures are in whole rupees so the agent can quote them exactly.
 */
import { classifyFund, directGap, KIND_LABEL, typicalOverlap, typicalTer, type FundInfo } from './funds';

export interface HoldingRow {
  id?: string; asset_type: string; symbol: string | null; name: string; quantity: number; avg_cost_paise: number;
  last_price_paise: number | null; fund_category?: string | null; fund_house?: string | null; expense_ratio_pct?: number | null;
}

/** Return assumed for the "over 10 years" illustrations. Stated in the output; not a forecast. */
export const ILLUSTRATIVE_RETURN_PCT = 10;
export const HORIZON_YEARS = 10;

export const rupees = (paise: number) => Math.round(paise / 100);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const valuePaise = (h: HoldingRow) => Math.round(h.quantity * (h.last_price_paise ?? h.avg_cost_paise));
const isFund = (h: HoldingRow) => h.asset_type === 'mutual_fund' || h.asset_type === 'etf';

/** Extra wealth lost over `years` when a yearly cost `costPct` comes off an assumed return. */
export function costOverYears(valueRupees: number, costPct: number, years = HORIZON_YEARS, returnPct = ILLUSTRATIVE_RETURN_PCT) {
  const gross = valueRupees * (1 + returnPct / 100) ** years;
  const net = valueRupees * (1 + (returnPct - costPct) / 100) ** years;
  return Math.round(gross - net);
}

export function xray(rows: HoldingRow[]) {
  const total = rows.reduce((a, h) => a + valuePaise(h), 0);
  const weight = (p: number) => (total ? r2((p / total) * 100) : 0);
  const funds = rows.filter(isFund).map((h) => {
    const info = classifyFund(h.name, h.fund_category, h.asset_type);
    const reported = typeof h.expense_ratio_pct === 'number' && h.expense_ratio_pct >= 0;
    const ter = reported ? (h.expense_ratio_pct as number) : typicalTer(info);
    const v = valuePaise(h);
    return {
      name: h.name, symbol: h.symbol, category: KIND_LABEL[info.kind], plan: info.plan, value_rupees: rupees(v), weight_pct: weight(v),
      expense_ratio_pct: r2(ter), expense_ratio_source: reported ? 'reported' as const : 'estimated' as const,
      annual_cost_rupees: Math.round((rupees(v) * ter) / 100), fund_house: h.fund_house ?? null, info,
    };
  });
  const fundValue = funds.reduce((a, f) => a + f.value_rupees, 0);
  const annualCost = funds.reduce((a, f) => a + f.annual_cost_rupees, 0);
  const weightedTer = fundValue ? r2((funds.reduce((a, f) => a + f.value_rupees * f.expense_ratio_pct, 0)) / fundValue) : 0;

  // Direct vs regular: the commission gap on regular-plan funds.
  const regular = funds.filter((f) => f.plan === 'regular').map((f) => {
    const gap = directGap(f.info);
    return { name: f.name, value_rupees: f.value_rupees, typical_gap_pct: r2(gap), annual_gap_rupees: Math.round((f.value_rupees * gap) / 100),
      gap_over_10y_rupees: costOverYears(f.value_rupees, gap) };
  });

  // Overlap between every pair of equity funds.
  const eq = funds.filter((f) => f.info.equity);
  const pairs: { a: string; b: string; overlap_pct: number }[] = [];
  for (let i = 0; i < eq.length; i++) for (let j = i + 1; j < eq.length; j++)
    pairs.push({ a: eq[i].name, b: eq[j].name, overlap_pct: typicalOverlap(eq[i].info, eq[j].info) });
  pairs.sort((x, y) => y.overlap_pct - x.overlap_pct);

  // Concentration.
  const byHolding = rows.map((h) => ({ name: h.name, weight_pct: weight(valuePaise(h)) })).sort((a, b) => b.weight_pct - a.weight_pct);
  const shares = rows.map((h) => (total ? valuePaise(h) / total : 0));
  const hhi = shares.reduce((a, s) => a + s * s, 0);
  const sumBy = (key: (h: HoldingRow) => string | null) => {
    const m = new Map<string, number>();
    for (const h of rows) { const k = key(h); if (k) m.set(k, (m.get(k) ?? 0) + valuePaise(h)); }
    return [...m].map(([name, v]) => ({ name, weight_pct: weight(v) })).sort((a, b) => b.weight_pct - a.weight_pct);
  };
  const byType = sumBy((h) => h.asset_type);
  const byHouse = sumBy((h) => (isFund(h) ? h.fund_house ?? null : null));
  const top3 = r2(byHolding.slice(0, 3).reduce((a, h) => a + h.weight_pct, 0));
  const flags: string[] = [];
  const stocks = rows.filter((h) => h.asset_type === 'equity').map((h) => ({ name: h.name, weight_pct: weight(valuePaise(h)) }));
  for (const s of stocks) if (s.weight_pct >= 10) flags.push(`${s.name}, a single stock, is ${s.weight_pct}% of the portfolio.`);
  if (byHolding[0] && byHolding[0].weight_pct >= 25 && rows.length > 1) flags.push(`${byHolding[0].name} alone is ${byHolding[0].weight_pct}% of the portfolio.`);
  if (byType[0] && byType[0].weight_pct >= 80 && byType.length >= 1 && rows.length > 1) flags.push(`${byType[0].weight_pct}% sits in one asset type (${byType[0].name.replace('_', ' ')}).`);
  if (byHouse[0] && byHouse[0].weight_pct >= 40 && byHouse.length > 1) flags.push(`${byHouse[0].weight_pct}% of the portfolio is with one fund house (${byHouse[0].name}).`);
  const highOverlap = pairs.filter((p) => p.overlap_pct >= 50);
  if (highOverlap.length) flags.push(`${highOverlap.length} pair${highOverlap.length > 1 ? 's' : ''} of funds likely hold many of the same stocks.`);
  const level = !rows.length ? 'none' : hhi >= 0.25 || stocks.some((s) => s.weight_pct >= 20) ? 'high' : hhi >= 0.12 || flags.length >= 2 ? 'moderate' : 'low';

  return {
    total_value_rupees: rupees(total),
    funds: funds.map(({ info: _info, ...f }) => f),
    expense: {
      weighted_expense_ratio_pct: weightedTer, annual_cost_rupees: annualCost,
      cost_over_10y_rupees: costOverYears(fundValue, weightedTer),
      estimated_funds: funds.filter((f) => f.expense_ratio_source === 'estimated').length,
    },
    direct_vs_regular: {
      regular_plan_funds: regular,
      annual_gap_rupees: regular.reduce((a, f) => a + f.annual_gap_rupees, 0),
      gap_over_10y_rupees: regular.reduce((a, f) => a + f.gap_over_10y_rupees, 0),
      note: 'Regular plans pay a distributor commission through a higher expense ratio. Moving between plans counts as a redemption, so exit load and capital-gains tax can apply.',
    },
    overlap: {
      pairs: pairs.slice(0, 10), high_overlap_pairs: highOverlap.length,
      method: 'Estimated from fund categories (same-index funds hold the same stocks; large-cap funds share most of the top 100). Exact overlap needs each fund\'s monthly portfolio.',
    },
    concentration: {
      level, top_holding: byHolding[0] ?? null, top3_weight_pct: top3,
      effective_holdings: hhi ? r1(1 / hhi) : 0, by_asset_type: byType, by_fund_house: byHouse.slice(0, 5), flags,
    },
    assumptions: `Expense ratios marked "estimated" are category typicals. 10-year figures assume an illustrative ${ILLUSTRATIVE_RETURN_PCT}% yearly return, not a forecast.`,
  };
}

export type Xray = ReturnType<typeof xray>;
export type { FundInfo };

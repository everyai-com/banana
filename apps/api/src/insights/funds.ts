/**
 * Mutual fund reference heuristics: plan (direct/regular), category, typical expense ratios and typical
 * portfolio overlap between categories. Everything here is an estimate, labelled as such wherever it is used;
 * a reported TER on the holding (holdings.expense_ratio_pct) always wins over the table.
 */

export type FundKind =
  | 'index' | 'etf' | 'large_cap' | 'large_mid' | 'flexi_cap' | 'multi_cap' | 'mid_cap' | 'small_cap' | 'elss'
  | 'value' | 'sectoral' | 'hybrid' | 'conservative_hybrid' | 'arbitrage' | 'debt' | 'liquid' | 'gold' | 'international' | 'other_equity';

export type Plan = 'direct' | 'regular' | 'unknown';
export type Benchmark = 'nifty50' | 'sensex' | 'nifty_next50' | 'nifty_midcap150' | 'nifty_smallcap250' | 'nifty500' | null;

export interface FundInfo { kind: FundKind; plan: Plan; benchmark: Benchmark; equity: boolean }

const has = (s: string, re: RegExp) => re.test(s);

/** Classifies a fund from its scheme name and, when known, the AMFI category string (mfapi.in meta.scheme_category). */
export function classifyFund(name: string, category?: string | null, assetType = 'mutual_fund'): FundInfo {
  const n = `${name} ${category ?? ''}`.toLowerCase();
  const plan: Plan = has(n, /\bdirect\b/) ? 'direct' : has(n, /\bregular\b/) ? 'regular' : 'unknown';
  const benchmark: Benchmark = has(n, /next\s*50/) ? 'nifty_next50'
    : has(n, /midcap\s*150|mid\s*cap\s*150/) ? 'nifty_midcap150'
    : has(n, /smallcap\s*250|small\s*cap\s*250/) ? 'nifty_smallcap250'
    : has(n, /nifty\s*500/) ? 'nifty500'
    : has(n, /sensex/) ? 'sensex'
    : has(n, /nifty\s*50\b|nifty\s*bees|niftybees|nifty 50/) ? 'nifty50' : null;
  const indexLike = has(n, /\bindex\b|\betf\b|\bbees\b|index fund/) || assetType === 'etf';
  let kind: FundKind;
  if (has(n, /\bgold\b|\bsilver\b/)) kind = 'gold';
  else if (has(n, /liquid|overnight|money market/)) kind = 'liquid';
  else if (has(n, /arbitrage/)) kind = 'arbitrage';
  else if (has(n, /conservative hybrid|debt hybrid|monthly income/)) kind = 'conservative_hybrid';
  else if (has(n, /gilt|debt|bond|corporate|banking and psu|banking & psu|duration|credit risk|dynamic bond|floater|income fund|treasury|savings fund|target maturity|sdl|g-sec|psu bond/)) kind = 'debt';
  else if (has(n, /international|global|overseas|nasdaq|s&p 500|us equity|world|emerging market|fof.*(us|global)/)) kind = 'international';
  else if (indexLike && benchmark) kind = assetType === 'etf' ? 'etf' : 'index';
  else if (assetType === 'etf') kind = 'etf';
  else if (has(n, /hybrid|balanced|equity savings|asset allocat|multi asset|dynamic asset/)) kind = 'hybrid';
  else if (has(n, /elss|tax saver|taxsaver|long term equity/)) kind = 'elss';
  else if (has(n, /large\s*&\s*mid|large and mid|large & midcap|large and midcap/)) kind = 'large_mid';
  else if (has(n, /small\s*cap|smallcap/)) kind = 'small_cap';
  else if (has(n, /mid\s*cap|midcap/)) kind = 'mid_cap';
  else if (has(n, /large\s*cap|largecap|bluechip|blue chip|top 100|focused 30/)) kind = 'large_cap';
  else if (has(n, /flexi\s*cap|flexicap/)) kind = 'flexi_cap';
  else if (has(n, /multi\s*cap|multicap/)) kind = 'multi_cap';
  else if (has(n, /value|contra|dividend yield/)) kind = 'value';
  else if (has(n, /sector|thematic|pharma|healthcare|banking|financial services|technology|infra|consumption|psu|manufactur|energy|auto|fmcg|digital|innovation|esg|business cycle|defence/)) kind = 'sectoral';
  else if (indexLike) kind = 'index';
  else kind = 'other_equity';
  const equity = !['debt', 'liquid', 'gold', 'conservative_hybrid', 'international'].includes(kind);
  return { kind, plan: assetType === 'etf' ? 'unknown' : plan, benchmark, equity };
}

/**
 * Typical total expense ratio (TER, % a year) by category and plan, rounded from AMFI-disclosed ranges.
 * An estimate, never a quote: shown as "estimated" and replaced by the reported TER when we have it.
 */
const TYPICAL_TER: Record<FundKind, { direct: number; regular: number }> = {
  index: { direct: 0.2, regular: 0.5 }, etf: { direct: 0.1, regular: 0.1 },
  large_cap: { direct: 0.9, regular: 1.8 }, large_mid: { direct: 0.8, regular: 1.8 }, flexi_cap: { direct: 0.8, regular: 1.8 },
  multi_cap: { direct: 0.8, regular: 1.9 }, mid_cap: { direct: 0.7, regular: 1.9 }, small_cap: { direct: 0.7, regular: 1.9 },
  elss: { direct: 0.8, regular: 1.8 }, value: { direct: 0.9, regular: 1.9 }, sectoral: { direct: 0.9, regular: 2.1 },
  other_equity: { direct: 0.9, regular: 1.9 }, hybrid: { direct: 0.8, regular: 1.9 }, conservative_hybrid: { direct: 0.6, regular: 1.6 },
  arbitrage: { direct: 0.4, regular: 1.0 }, debt: { direct: 0.4, regular: 1.0 }, liquid: { direct: 0.2, regular: 0.4 },
  gold: { direct: 0.2, regular: 0.6 }, international: { direct: 0.6, regular: 1.5 },
};

export function typicalTer(info: FundInfo): number {
  const t = TYPICAL_TER[info.kind];
  return info.plan === 'regular' ? t.regular : info.plan === 'direct' ? t.direct : (t.direct + t.regular) / 2;
}

/** Typical gap between the regular and direct plan of the same fund (the distributor commission). */
export const directGap = (info: FundInfo) => Math.max(0, TYPICAL_TER[info.kind].regular - TYPICAL_TER[info.kind].direct);

/**
 * Typical stock-level overlap (%) between two equity funds of these categories, from published overlap studies of
 * Indian funds. Coarse on purpose: real overlap needs each fund's monthly portfolio disclosure, which a data feed can
 * add later. Same-benchmark index funds/ETFs hold the same stocks.
 */
const BAND: Partial<Record<FundKind, number>> = {
  // 0 = large, 1 = large+mid, 2 = mid, 3 = small; diversified funds sit between.
  index: 0, etf: 0, large_cap: 0, large_mid: 1, flexi_cap: 0.5, multi_cap: 1.3, elss: 0.6, value: 0.7, other_equity: 0.7, mid_cap: 2, small_cap: 3, hybrid: 0.2,
};

export function typicalOverlap(a: FundInfo, b: FundInfo): number {
  if (!a.equity || !b.equity || a.kind === 'arbitrage' || b.kind === 'arbitrage') return 0;
  if (a.benchmark && a.benchmark === b.benchmark && (['index', 'etf'] as FundKind[]).includes(a.kind) && (['index', 'etf'] as FundKind[]).includes(b.kind)) return 95;
  if (a.kind === 'sectoral' || b.kind === 'sectoral') return a.kind === b.kind ? 30 : 15;
  const ba = BAND[a.kind], bb = BAND[b.kind];
  if (ba === undefined || bb === undefined) return 10;
  const passive = (['index', 'etf'] as FundKind[]);
  const base = passive.includes(a.kind) && passive.includes(b.kind) ? 60 // different benchmarks, both large-cap-ish
    : a.kind === b.kind ? ({ large_cap: 65, mid_cap: 40, small_cap: 25 } as Record<string, number>)[a.kind] ?? 45
    : 55;
  const overlap = base - Math.abs(ba - bb) * 25;
  const hybridScale = a.kind === 'hybrid' || b.kind === 'hybrid' ? 0.65 : 1; // hybrids hold ~65% equity
  return Math.max(2, Math.round(overlap * hybridScale));
}

export const KIND_LABEL: Record<FundKind, string> = {
  index: 'Index fund', etf: 'ETF', large_cap: 'Large cap', large_mid: 'Large & mid cap', flexi_cap: 'Flexi cap', multi_cap: 'Multi cap',
  mid_cap: 'Mid cap', small_cap: 'Small cap', elss: 'ELSS (tax saver)', value: 'Value / contra', sectoral: 'Sectoral / thematic',
  hybrid: 'Hybrid', conservative_hybrid: 'Conservative hybrid', arbitrage: 'Arbitrage', debt: 'Debt', liquid: 'Liquid', gold: 'Gold',
  international: 'International', other_equity: 'Equity',
};

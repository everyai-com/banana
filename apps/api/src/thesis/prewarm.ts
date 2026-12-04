/**
 * Morning pre-warm (cron): fetch the research sources for every stock and fund any user holds, plus the largest
 * Nifty 50 names, so the day's theses start from cache (first words in about a second) instead of the open web.
 * No model calls: free sources only. Bounded so one run stays well inside a Worker's subrequest budget.
 */
import type { Env } from '../types';
import { warmSources } from './engine';

/** The largest Nifty 50 companies by weight: what people ask about most. */
export const POPULAR = ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS', 'BHARTIARTL', 'ITC', 'LT', 'SBIN', 'KOTAKBANK', 'AXISBANK', 'HINDUNILVR', 'BAJFINANCE', 'MARUTI', 'SUNPHARMA', 'TATAMOTORS', 'M&M', 'NTPC', 'TITAN', 'ZOMATO'];

export async function prewarmResearch(env: Env, opts: { limit?: number; f?: typeof fetch } = {}) {
  const limit = opts.limit ?? 40;
  const { results } = await env.DB.prepare(
    `SELECT asset_type, symbol, COUNT(*) AS n FROM holdings WHERE symbol IS NOT NULL AND symbol != '' AND asset_type IN ('equity','mutual_fund')
     GROUP BY asset_type, symbol ORDER BY n DESC LIMIT ?`,
  ).bind(limit).all<{ asset_type: string; symbol: string }>();
  const targets: { q: string; kind: 'stock' | 'fund' }[] = results.map((r) => ({ q: r.symbol, kind: r.asset_type === 'mutual_fund' ? 'fund' as const : 'stock' as const }));
  for (const s of POPULAR) if (targets.length < limit && !targets.some((t) => t.q.toUpperCase() === s)) targets.push({ q: s, kind: 'stock' });
  let warmed = 0, failed = 0;
  for (let i = 0; i < targets.length; i += 4) {
    await Promise.all(targets.slice(i, i + 4).map((t) =>
      warmSources(env, t.q, t.kind, opts.f).then(() => { warmed++; }, () => { failed++; })));
  }
  return { warmed, failed, targets: targets.length };
}

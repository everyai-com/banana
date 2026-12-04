/**
 * Live prices for holdings: mutual fund NAVs from mfapi.in (AMFI scheme code in holdings.symbol) and stock/ETF prices
 * from Yahoo Finance. Keeps the previous close/NAV for the daily briefing and fills fund category/house for the X-ray.
 */
import type { Env } from '../types';

const MF = 'https://api.mfapi.in/mf';
const paise = (n: number) => Math.round(n * 100);
const isSchemeCode = (s: string) => /^\d{5,7}$/.test(s);
/** mfapi dates are DD-MM-YYYY. */
const isoDate = (d: string) => { const [dd, mm, yy] = d.split('-'); return yy && mm && dd ? `${yy}-${mm}-${dd}` : null; };

export interface PriceUpdate {
  price_paise: number; prev_price_paise: number | null; price_date: string | null;
  fund_category?: string | null; fund_house?: string | null; isin?: string | null;
}

export async function fetchFund(code: string, f: typeof fetch = fetch): Promise<PriceUpdate | null> {
  const res = await f(`${MF}/${code}`, { headers: { 'User-Agent': 'banana-api' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const d = (await res.json()) as { meta?: Record<string, unknown>; data?: { date: string; nav: string }[] };
  const [now, prev] = d.data ?? [];
  const nav = now ? parseFloat(now.nav) : NaN;
  if (!Number.isFinite(nav) || nav <= 0) return null;
  const prevNav = prev ? parseFloat(prev.nav) : NaN;
  const m = d.meta ?? {};
  return {
    price_paise: paise(nav), prev_price_paise: Number.isFinite(prevNav) ? paise(prevNav) : null, price_date: isoDate(now.date),
    fund_category: typeof m.scheme_category === 'string' ? m.scheme_category : null,
    fund_house: typeof m.fund_house === 'string' ? m.fund_house : null,
    isin: typeof m.isin_growth === 'string' && m.isin_growth ? m.isin_growth : typeof m.isin_div_reinvestment === 'string' && m.isin_div_reinvestment ? m.isin_div_reinvestment : null,
  };
}

export async function fetchStock(symbol: string, exchange: string | null, f: typeof fetch = fetch): Promise<PriceUpdate | null> {
  const sym = symbol.toUpperCase().replace(/[^A-Z0-9&-]/g, '');
  const res = await f(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}${exchange === 'BSE' ? '.BO' : '.NS'}?range=5d&interval=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (banana-api)' }, signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const d = (await res.json()) as { chart?: { result?: { meta?: Record<string, number> }[] | null } };
  const m = d.chart?.result?.[0]?.meta;
  const p = m?.regularMarketPrice;
  if (typeof p !== 'number' || p <= 0) return null;
  const prev = m?.previousClose ?? m?.chartPreviousClose;
  return {
    price_paise: paise(p), prev_price_paise: typeof prev === 'number' && prev > 0 ? paise(prev) : null,
    price_date: m?.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString().slice(0, 10) : null,
  };
}

type Target = { asset_type: string; symbol: string; exchange: string | null };

/**
 * Refreshes prices for one user's holdings, or every user's when userId is omitted (cron).
 * `types` limits which asset types to touch (the market-hours cron only does stocks and ETFs).
 */
export async function refreshHoldingPrices(
  env: Env, opts: { userId?: string; types?: string[]; limit?: number } = {}, f: typeof fetch = fetch,
): Promise<{ updated: number; failed: number; symbols: number }> {
  const types = opts.types ?? ['mutual_fund', 'equity', 'etf'];
  const { results } = await env.DB.prepare(
    `SELECT asset_type, symbol, MAX(exchange) AS exchange FROM holdings
     WHERE symbol IS NOT NULL AND symbol != '' AND asset_type IN (${types.map(() => '?').join(',')}) ${opts.userId ? 'AND user_id = ?' : ''}
     GROUP BY asset_type, symbol ORDER BY MIN(COALESCE(price_updated_at, '')) LIMIT ?`,
  ).bind(...types, ...(opts.userId ? [opts.userId] : []), opts.limit ?? 200).all<Target>();
  const targets = results.filter((t) => t.asset_type !== 'mutual_fund' || isSchemeCode(t.symbol));
  let updated = 0, failed = 0;
  for (let i = 0; i < targets.length; i += 6) {
    await Promise.all(targets.slice(i, i + 6).map(async (t) => {
      const q = await (t.asset_type === 'mutual_fund' ? fetchFund(t.symbol, f) : fetchStock(t.symbol, t.exchange, f)).catch(() => null);
      if (!q) { failed++; return; }
      await env.DB.prepare(
        `UPDATE holdings SET last_price_paise = ?, prev_price_paise = ?, price_date = ?, price_updated_at = datetime('now'),
           fund_category = COALESCE(?, fund_category), fund_house = COALESCE(?, fund_house), isin = COALESCE(isin, ?)
         WHERE asset_type = ? AND symbol = ? ${opts.userId ? 'AND user_id = ?' : ''}`,
      ).bind(q.price_paise, q.prev_price_paise, q.price_date, q.fund_category ?? null, q.fund_house ?? null, q.isin ?? null,
        t.asset_type, t.symbol, ...(opts.userId ? [opts.userId] : [])).run();
      updated++;
    }));
  }
  return { updated, failed, symbols: targets.length };
}

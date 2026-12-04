import type { Env } from '../types';

/** Alert symbols for indices map to Yahoo Finance tickers; numeric symbols are AMFI scheme codes (mfapi.in). */
const INDEX: Record<string, string> = { NIFTY50: '^NSEI', NIFTY: '^NSEI', SENSEX: '^BSESN', BANKNIFTY: '^NSEBANK', NIFTYNEXT50: '^NSMIDCP' };
export const isSchemeCode = (s: string) => /^\d{5,7}$/.test(s);
export const yahooTicker = (s: string) => INDEX[s.toUpperCase()] ?? `${s.toUpperCase()}.NS`;

export interface QuoteRow { symbol: string; price_paise: number; prev_close_paise: number | null }
const paise = (n: number) => Math.round(n * 100);

export async function fetchNav(code: string, f: typeof fetch = fetch): Promise<QuoteRow | null> {
  const res = await f(`https://api.mfapi.in/mf/${code}`);
  if (!res.ok) return null;
  const d = (await res.json()) as { data?: { nav: string }[] };
  const [now, prev] = d.data ?? [];
  if (!now) return null;
  return { symbol: code, price_paise: paise(parseFloat(now.nav)), prev_close_paise: prev ? paise(parseFloat(prev.nav)) : null };
}

export async function fetchMarket(symbol: string, f: typeof fetch = fetch): Promise<QuoteRow | null> {
  const res = await f(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooTicker(symbol))}?range=1d&interval=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (banana-api)' },
  });
  if (!res.ok) return null;
  const d = (await res.json()) as { chart?: { result?: { meta: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number } }[] } };
  const m = d.chart?.result?.[0]?.meta;
  if (!m?.regularMarketPrice) return null;
  const prev = m.chartPreviousClose ?? m.previousClose;
  return { symbol, price_paise: paise(m.regularMarketPrice), prev_close_paise: prev ? paise(prev) : null };
}

/** Indices every run refreshes: the nudge engine compares the day's market move with the user's. */
export const BASE_SYMBOLS = ['NIFTY50', 'SENSEX'];

/** Fills market_quotes for the base indices and every symbol an active alert rule watches. Failures are skipped per symbol. */
export async function refreshQuotes(env: Env, f: typeof fetch = fetch): Promise<{ updated: number; failed: number }> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT json_extract(rule, '$.symbol') AS symbol FROM alerts
     WHERE status = 'active' AND json_valid(rule) AND json_extract(rule, '$.symbol') IS NOT NULL`,
  ).all<{ symbol: string }>();
  let updated = 0, failed = 0;
  const symbols = [...new Set([...BASE_SYMBOLS, ...results.map((r) => String(r.symbol))])].map((symbol) => ({ symbol }));
  for (const { symbol } of symbols) {
    const q = await (isSchemeCode(String(symbol)) ? fetchNav(String(symbol), f) : fetchMarket(String(symbol), f)).catch(() => null);
    if (!q) { failed++; continue; }
    await env.DB.prepare(
      `INSERT INTO market_quotes (symbol, price_paise, prev_close_paise, updated_at) VALUES (?,?,?, datetime('now'))
       ON CONFLICT(symbol) DO UPDATE SET price_paise = excluded.price_paise, prev_close_paise = excluded.prev_close_paise, updated_at = excluded.updated_at`,
    ).bind(q.symbol, q.price_paise, q.prev_close_paise).run();
    updated++;
  }
  return { updated, failed };
}

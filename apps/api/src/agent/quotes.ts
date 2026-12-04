import { FLAGGED, INJECTION, LOOKALIKES } from './policy';

/**
 * Live stock quotes for the agent, cached for a minute (in the isolate and in the Workers cache), and the stocks a
 * message mentions, so a "price kya hai?" question can be answered in one model call with the quote already in
 * the prompt instead of a tool round trip.
 */

export interface Quote {
  symbol: string; exchange: string; currency: string; price: number; previous_close: number | null;
  day_high: number | null; day_low: number | null; week52_high: number | null; week52_low: number | null; as_of: string;
}

const TTL_MS = 60_000;
const memo = new Map<string, { at: number; quote: Quote | null }>();
/** Forget cached quotes (tests switch market data between cases). */
export const clearQuoteCache = () => memo.clear();

/** Latest quote from Yahoo's chart API; null when the symbol isn't found. Never throws on a miss, throws on an outage. */
export async function liveQuote(symbol: string, exchange: 'NSE' | 'BSE' = 'NSE'): Promise<Quote | null> {
  const sym = symbol.toUpperCase().replace(/[^A-Z0-9&-]/g, '');
  const key = `${sym}.${exchange}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.quote;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${sym}${exchange === 'BSE' ? '.BO' : '.NS'}?range=5d&interval=1d`;
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  let res = await cache?.match(url).catch(() => undefined);
  if (!res) {
    const fresh = await fetch(url, { headers: { 'User-Agent': 'banana-agent' } });
    if (!fresh.ok) throw new Error(`Upstream ${fresh.status}`);
    res = new Response(await fresh.text(), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${TTL_MS / 1000}` } });
    await cache?.put(url, res.clone()).catch(() => undefined);
  }
  const m = ((await res.json()) as any).chart?.result?.[0]?.meta;
  const quote: Quote | null = m && typeof m.regularMarketPrice === 'number' ? {
    symbol: sym, exchange: m.exchangeName ?? exchange, currency: m.currency ?? 'INR', price: m.regularMarketPrice,
    previous_close: m.chartPreviousClose ?? null, day_high: m.regularMarketDayHigh ?? null, day_low: m.regularMarketDayLow ?? null,
    week52_high: m.fiftyTwoWeekHigh ?? null, week52_low: m.fiftyTwoWeekLow ?? null, as_of: new Date((m.regularMarketTime ?? 0) * 1000).toISOString(),
  } : null;
  memo.set(key, { at: Date.now(), quote });
  return quote;
}

/** Common names people use for large NSE stocks (lower-case word → symbol). Holdings add their own names. */
const ALIASES: Record<string, string> = {
  infosys: 'INFY', infy: 'INFY', reliance: 'RELIANCE', tcs: 'TCS', hdfc: 'HDFCBANK', icici: 'ICICIBANK', sbi: 'SBIN', wipro: 'WIPRO',
  itc: 'ITC', airtel: 'BHARTIARTL', 'bharti': 'BHARTIARTL', zomato: 'ETERNAL', eternal: 'ETERNAL', tatamotors: 'TATAMOTORS', maruti: 'MARUTI',
  adani: 'ADANIENT', kotak: 'KOTAKBANK', axis: 'AXISBANK', bajaj: 'BAJFINANCE', 'l&t': 'LT', larsen: 'LT', hul: 'HINDUNILVR', paytm: 'PAYTM',
  nykaa: 'NYKAA', irctc: 'IRCTC', ongc: 'ONGC', ntpc: 'NTPC', titan: 'TITAN', asian: 'ASIANPAINT', sunpharma: 'SUNPHARMA', hcl: 'HCLTECH',
};
/** Words that look like tickers but aren't stocks. */
const NOT_STOCKS = new Set(['SIP', 'NAV', 'ETF', 'FD', 'PPF', 'EPF', 'NPS', 'IPO', 'GST', 'EMI', 'UPI', 'NSE', 'BSE', 'AI', 'OK', 'PNL']);

/**
 * Up to `max` NSE symbols a message is about: the user's own equity/ETF holdings by symbol or first name word,
 * well-known names, and capitalised tickers ("TCS ka price"). Look-alike and flagged names are left to the tool,
 * whose answers get the full review.
 */
export function mentionedSymbols(text: string, holdings: { symbol?: string | null; name?: string; asset_type?: string; type?: string }[], max = 3): string[] {
  const words: string[] = text.toLowerCase().match(/[a-z&]+/g) ?? [];
  const out: string[] = [];
  const toolOnly = new Set<string>([...FLAGGED, ...LOOKALIKES.map((l) => l.symbol as string)]);
  const add = (s: string) => { if (s && !out.includes(s) && !NOT_STOCKS.has(s) && !toolOnly.has(s)) out.push(s); };
  for (const h of holdings) {
    const t = h.asset_type ?? h.type;
    if (!h.symbol || (t !== 'equity' && t !== 'etf')) continue;
    const first = (h.name ?? '').toLowerCase().split(/\s+/)[0];
    if (words.includes(h.symbol.toLowerCase()) || (first.length >= 4 && words.includes(first))) add(h.symbol.toUpperCase());
  }
  for (const w of words) if (ALIASES[w]) add(ALIASES[w]);
  const named = new Set(holdings.map((h) => (h.name ?? '').toLowerCase().split(/\s+/)[0]));
  for (const t of text.match(/\b[A-Z][A-Z&]{2,11}\b/g) ?? []) if (!ALIASES[t.toLowerCase()] && !named.has(t.toLowerCase())) add(t);
  return out.slice(0, max);
}

/** Quotes for the stocks a message mentions, fetched together; whatever isn't back within `ms` is left to the tool. */
export async function prefetchQuotes(symbols: string[], ms = 800): Promise<Quote[]> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), ms));
  const got = await Promise.all(symbols.map((s) => Promise.race([liveQuote(s).catch(() => null), timeout])));
  // Quotes go into the system prompt, where the untrusted-text guard doesn't look: one carrying injected-looking text
  // is left to the tool (whose output the guard checks), and text fields are kept to plain codes.
  const code = (v: string, d: string) => (/^[A-Z]{2,6}$/.test(v) ? v : d);
  return got.filter((q): q is Quote => !!q && !INJECTION.test(JSON.stringify(q)))
    .map((q) => ({ ...q, exchange: code(q.exchange, 'NSE'), currency: code(q.currency, 'INR') }));
}

/**
 * Free research sources for the thesis engine, each fetch returning data plus where it came from:
 * - Screener.in company pages: ratios, 10+ years of P&L/balance sheet, shareholding, compounded growth; its P/E chart
 *   (with the 5-year median P/E) and the industry page (peer P/E and ROCE).
 * - Yahoo Finance chart: 5 years of weekly prices, for returns, drawdowns and the historical scenario range.
 * - mfapi.in: a fund's full NAV history and AMFI metadata.
 * - Exa / TinyFish web search, when their keys are set: recent news for catalysts and risks.
 * Parsers are plain regex over the HTML so they run in a Worker; a missing section comes back empty, never throws.
 */
import type { Env } from '../types';

const UA = 'Mozilla/5.0 (compatible; banana-research/1.0)';
const SCREENER = 'https://www.screener.in';

export interface Source { name: string; url: string }

async function get(url: string, f: typeof fetch, init: RequestInit = {}, ms = 9000) {
  const res = await f(url, { ...init, headers: { 'User-Agent': UA, Accept: '*/*', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms) });
  return res;
}

// ---------------------------------------------------------------- HTML helpers
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const text = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** "1,23,456.7" / "-12%" / "₹ 1,342" → number; "" or "--" → null. */
export const parseNum = (s: string | undefined | null): number | null => {
  if (!s) return null;
  const m = s.replace(/[₹,\s]/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};

/** The HTML of the element with this id, cut at the next card (sections on Screener are sibling <section>s). */
function section(html: string, id: string): string {
  const i = html.indexOf(`id="${id}"`);
  if (i < 0) return '';
  const end = html.indexOf('<section', i + 10);
  return html.slice(i, end > 0 ? end : i + 200_000);
}

export interface DataTable { headers: string[]; rows: Record<string, (number | null)[]> }

/** First data-table in a section: column headers (periods) and rows by label ("Sales", "Net Profit", "Promoters"). */
export function parseTable(html: string): DataTable {
  const t = html.match(/<table class="data-table[\s\S]*?<\/table>/);
  if (!t) return { headers: [], rows: {} };
  const headers = [...(t[0].match(/<thead[\s\S]*?<\/thead>/)?.[0] ?? '').matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1])).slice(1);
  const rows: Record<string, (number | null)[]> = {};
  for (const tr of (t[0].match(/<tbody[\s\S]*?<\/tbody>/)?.[0] ?? '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]));
    if (!cells.length) continue;
    const label = cells[0].replace(/\s*\+\s*$/, '').replace(/\s+/g, ' ').trim();
    if (label && !(label in rows)) rows[label] = cells.slice(1).map(parseNum);
  }
  return { headers, rows };
}

// ---------------------------------------------------------------- Screener
export interface ScreenerData {
  url: string;
  name: string;
  symbol: string;
  company_id: string | null;
  warehouse_id: string | null;
  consolidated: boolean;
  about: string | null;
  /** Top ratios: "Market Cap" (₹ Cr), "Current Price", "High / Low" ([high, low]), "Stock P/E", "Book Value", "Dividend Yield", "ROCE", "ROE", "Face Value". */
  ratios: Record<string, number[]>;
  /** Compounded growth tables: "Compounded Sales Growth" → { "10 Years": 15, "5 Years": 18, "3 Years": 6, "TTM": 20 }. */
  ranges: Record<string, Record<string, number>>;
  quarters: DataTable;
  profit_loss: DataTable;
  balance_sheet: DataTable;
  cash_flow: DataTable;
  ratios_table: DataTable;
  shareholding: DataTable;
  industry: { broad: string | null; name: string | null; path: string | null };
  bse_code: string | null;
  /** Exchange tickers from the page's exchange links (Yahoo needs these: RELIANCE.NS, PARLEIND.BO). */
  nse_symbol: string | null;
  bse_symbol: string | null;
}

export function parseScreener(html: string, url: string, symbol: string): ScreenerData | null {
  const top = section(html, 'top-ratios');
  const ratios: Record<string, number[]> = {};
  for (const li of top.matchAll(/<li[\s\S]*?<\/li>/g)) {
    const name = text(li[0].match(/<span class="name">([\s\S]*?)<\/span>/)?.[1] ?? '');
    const nums = [...li[0].matchAll(/<span class="number">([\s\S]*?)<\/span>/g)].map((m) => parseNum(text(m[1]))).filter((n): n is number => n !== null);
    if (name && nums.length) ratios[name] = nums;
  }
  if (!Object.keys(ratios).length) return null;
  const ranges: Record<string, Record<string, number>> = {};
  for (const t of html.matchAll(/<table class="ranges-table">([\s\S]*?)<\/table>/g)) {
    const title = text(t[1].match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? '');
    const vals: Record<string, number> = {};
    for (const r of t[1].matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>/g)) {
      const n = parseNum(text(r[2]));
      if (n !== null) vals[text(r[1]).replace(/:$/, '')] = n;
    }
    if (title) ranges[title] = vals;
  }
  const info = html.match(/data-company-id="(\d+)"[^>]*data-warehouse-id="(\d+)"(?:[^>]*data-consolidated="(\w+)")?/);
  const name = decode(html.match(/<meta name="description" content="([^"·]+)·/)?.[1]?.trim() ?? '') || text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? symbol);
  const about = html.match(/class="sub show-more-box about"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  const ind = [...html.matchAll(/<a href="(\/market\/[A-Z0-9/]+)"[^>]*title="(Broad Industry|Industry)">([\s\S]*?)<\/a>/g)];
  return {
    url, name, symbol,
    company_id: info?.[1] ?? null, warehouse_id: info?.[2] ?? null, consolidated: info?.[3] === 'true' || url.includes('/consolidated/'),
    about: about ? text(about).slice(0, 600) : null,
    ratios, ranges,
    quarters: parseTable(section(html, 'quarters')),
    profit_loss: parseTable(section(html, 'profit-loss')),
    balance_sheet: parseTable(section(html, 'balance-sheet')),
    cash_flow: parseTable(section(html, 'cash-flow')),
    ratios_table: parseTable(section(html, 'ratios')),
    shareholding: parseTable(section(html, 'shareholding')),
    industry: {
      broad: text(ind.find((m) => m[2] === 'Broad Industry')?.[3] ?? '') || null,
      name: text(ind.find((m) => m[2] === 'Industry')?.[3] ?? '') || null,
      path: ind.find((m) => m[2] === 'Industry')?.[1] ?? ind.at(-1)?.[1] ?? null,
    },
    bse_code: html.match(/bseindia\.com\/stock-share-price\/[^"]*?\/(\d{6})\//)?.[1] ?? null,
    nse_symbol: decode(html.match(/nseindia\.com\/get-quotes\/equity\?symbol=([A-Za-z0-9&%-]+)/)?.[1] ?? '').replace(/%26/g, '&') || null,
    bse_symbol: html.match(/bseindia\.com\/stock-share-price\/[^"/]+\/([A-Za-z0-9&-]+)\/\d{6}\//)?.[1] ?? null,
  };
}

const cleanSymbol = (s: string) => s.toUpperCase().replace(/[^A-Z0-9&-]/g, '');

/** Screener company page: consolidated figures when the company reports them, else standalone. */
export async function fetchScreener(symbol: string, f: typeof fetch = fetch): Promise<ScreenerData | null> {
  const sym = cleanSymbol(symbol);
  if (!sym) return null;
  for (const path of [`/company/${sym}/consolidated/`, `/company/${sym}/`]) {
    const url = SCREENER + path;
    const res = await get(url, f).catch(() => null);
    if (!res?.ok) continue;
    const d = parseScreener(await res.text(), url, sym);
    // A consolidated page without numbers (company files standalone only) falls through to the standalone page.
    if (d && (d.ratios['Stock P/E'] || d.profit_loss.headers.length)) return d;
  }
  return null;
}

/** Screener's company search: listed companies by name, e.g. "parle" → Parle Industries (symbol from its URL). */
export async function searchScreener(q: string, f: typeof fetch = fetch): Promise<{ name: string; symbol: string; url: string }[]> {
  const res = await get(`${SCREENER}/api/company/search/?q=${encodeURIComponent(q)}&v=3`, f).catch(() => null);
  if (!res?.ok) return [];
  const list = (await res.json().catch(() => [])) as { name?: string; url?: string }[];
  return list.filter((x) => x.url?.startsWith('/company/')).map((x) => ({
    name: String(x.name), url: SCREENER + x.url, symbol: x.url!.split('/')[2] ?? '',
  })).filter((x) => x.symbol).slice(0, 6);
}

export interface PeHistory { series: { date: string; pe: number }[]; median_pe: number | null; url: string }

/** P/E over the last 5 years (dated) and Screener's median, from its chart data. */
export async function fetchPeHistory(companyId: string, consolidated: boolean, f: typeof fetch = fetch): Promise<PeHistory | null> {
  const url = `${SCREENER}/api/company/${companyId}/chart/?q=Price+to+Earning-Median+PE-EPS&days=1825${consolidated ? '&consolidated=true' : ''}`;
  const res = await get(url, f).catch(() => null);
  if (!res?.ok) return null;
  const d = (await res.json().catch(() => null)) as { datasets?: { metric: string; label?: string; values: [string, number | string][] }[] } | null;
  const series = (d?.datasets?.find((x) => x.metric === 'Price to Earning')?.values ?? [])
    .map(([date, v]) => ({ date: String(date), pe: Number(v) })).filter((x) => Number.isFinite(x.pe) && x.pe > 0);
  const med = d?.datasets?.find((x) => x.metric === 'Median PE');
  const median = med ? Number(med.values.at(-1)?.[1] ?? med.label?.match(/[\d.]+/)?.[0]) : NaN;
  if (!series.length) return null;
  return { series, median_pe: Number.isFinite(median) ? median : null, url: `${SCREENER}/company/${companyId}/#chart` };
}

export interface Peer { name: string; url: string | null; symbol: string | null; pe: number | null; mcap_cr: number | null; roce: number | null; div_yield: number | null }

/** Companies in the same industry on Screener (largest first), with P/E, market cap and ROCE. */
export async function fetchIndustryPeers(path: string, f: typeof fetch = fetch): Promise<{ url: string; peers: Peer[] } | null> {
  const url = SCREENER + path;
  const res = await get(url, f).catch(() => null);
  if (!res?.ok) return null;
  const html = await res.text();
  const table = html.match(/<table[\s\S]*?<\/table>/)?.[0];
  if (!table) return null;
  const head = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const iName = col(/Name|Company/), iPe = col(/P\/E/), iMcap = col(/Mar Cap/), iRoce = col(/ROCE/), iDiv = col(/Div Yld/);
  const peers: Peer[] = [];
  for (const tr of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (cells.length < 4) continue;
    const at = (i: number) => (i >= 0 ? cells[i] : undefined);
    const href = at(iName)?.match(/href="(\/company\/[^"]+)"/)?.[1];
    peers.push({
      name: text(at(iName) ?? ''), url: href ? SCREENER + href : null, symbol: href?.split('/')[2] ?? null,
      pe: parseNum(text(at(iPe) ?? '')), mcap_cr: parseNum(text(at(iMcap) ?? '')), roce: parseNum(text(at(iRoce) ?? '')), div_yield: parseNum(text(at(iDiv) ?? '')),
    });
  }
  return peers.length ? { url, peers } : null;
}

// ---------------------------------------------------------------- Prices
export interface PriceHistory { symbol: string; exchange: string; url: string; price: number; currency: string; week52_high: number | null; week52_low: number | null; as_of: string | null; weekly: { t: number; close: number }[] }

/** Five years of weekly closes from Yahoo Finance's chart API (NSE by default, BSE with .BO). */
export async function fetchPriceHistory(symbol: string, exchange: string | null | undefined, f: typeof fetch = fetch): Promise<PriceHistory | null> {
  const sym = cleanSymbol(symbol);
  const suffix = exchange === 'BSE' ? '.BO' : '.NS';
  const api = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}${suffix}?range=5y&interval=1wk`;
  const res = await get(api, f, { headers: { 'User-Agent': 'Mozilla/5.0 (banana-api)' } }).catch(() => null);
  if (!res?.ok) return null;
  const d = (await res.json().catch(() => null)) as any;
  const r = d?.chart?.result?.[0];
  const m = r?.meta;
  if (!m || typeof m.regularMarketPrice !== 'number') return null;
  const ts: number[] = r.timestamp ?? [];
  const closes: (number | null)[] = r.indicators?.adjclose?.[0]?.adjclose ?? r.indicators?.quote?.[0]?.close ?? [];
  const weekly = ts.map((t, i) => ({ t, close: closes[i] as number })).filter((x) => typeof x.close === 'number' && x.close > 0);
  return {
    symbol: sym, exchange: exchange === 'BSE' ? 'BSE' : 'NSE', url: `https://finance.yahoo.com/quote/${sym}${suffix}/`,
    price: m.regularMarketPrice, currency: m.currency ?? 'INR', week52_high: m.fiftyTwoWeekHigh ?? null, week52_low: m.fiftyTwoWeekLow ?? null,
    as_of: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString().slice(0, 10) : null, weekly,
  };
}

// ---------------------------------------------------------------- Mutual funds
export interface FundHistory { code: string; url: string; meta: Record<string, unknown>; navs: { date: string; nav: number }[] }

/** A fund's full NAV history (oldest first) and AMFI metadata from mfapi.in. */
export async function fetchFundHistory(code: string, f: typeof fetch = fetch): Promise<FundHistory | null> {
  if (!/^\d{4,7}$/.test(code)) return null;
  const url = `https://api.mfapi.in/mf/${code}`;
  const res = await get(url, f).catch(() => null);
  if (!res?.ok) return null;
  const d = (await res.json().catch(() => null)) as { meta?: Record<string, unknown>; data?: { date: string; nav: string }[] } | null;
  const navs = (d?.data ?? []).map((x) => {
    const [dd, mm, yy] = x.date.split('-');
    return { date: `${yy}-${mm}-${dd}`, nav: Number(x.nav) };
  }).filter((x) => Number.isFinite(x.nav) && x.nav > 0).reverse();
  if (!navs.length || !d?.meta) return null;
  return { code, url, meta: d.meta, navs };
}

export async function searchFunds(q: string, f: typeof fetch = fetch): Promise<{ schemeCode: number; schemeName: string }[]> {
  const res = await get(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(q)}`, f, {}, 4000).catch(() => null);
  if (!res?.ok) return [];
  return ((await res.json().catch(() => [])) as { schemeCode: number; schemeName: string }[]).slice(0, 20);
}

/**
 * Every growth-option scheme in AMFI's daily NAV file, as {schemeCode, schemeName} ("<name> - Direct Plan - Growth").
 * The fallback when mfapi's search is slow or empty; about 8,000 rows, cached for a day.
 */
export async function fetchAmfiSchemes(f: typeof fetch = fetch): Promise<{ schemeCode: number; schemeName: string }[] | null> {
  const res = await get('https://portal.amfiindia.com/spages/NAVAll.txt', f, {}, 15000).catch(() => null);
  if (!res?.ok) return null;
  const out: { schemeCode: number; schemeName: string }[] = [];
  for (const line of (await res.text()).split('\n')) {
    const c = line.trim().split(';');
    if (c.length < 8 || !/^\d+$/.test(c[0])) continue;
    const [code, , , name, plan, option] = c;
    if (!/growth/i.test(`${option} ${option ? '' : name}`)) continue;
    out.push({ schemeCode: Number(code), schemeName: [name, plan, option].map((x) => x.trim()).filter(Boolean).join(' - ') });
  }
  return out.length ? out : null;
}

// ---------------------------------------------------------------- IPOs
export interface IpoRow { name: string; symbol: string | null; series: string | null; open: string | null; close: string | null; price_band: string | null; status: string | null }

export async function fetchIpos(f: typeof fetch = fetch): Promise<IpoRow[] | null> {
  const res = await get('https://www.nseindia.com/api/ipo-current-issue', f, { headers: { Accept: 'application/json' } }).catch(() => null);
  if (!res?.ok) return null;
  const d = await res.json().catch(() => null);
  if (!Array.isArray(d)) return null;
  return d.map((i: any) => ({ name: String(i.companyName ?? ''), symbol: i.symbol ?? null, series: i.series ?? null, open: i.issueStartDate ?? null, close: i.issueEndDate ?? null, price_band: i.issuePrice ?? null, status: i.status ?? null }));
}

// ---------------------------------------------------------------- Web research (keys optional)
export interface WebItem { title: string; url: string; published: string | null; snippet: string; via: 'exa' | 'tinyfish' }

/** Recent news and filings about a company, from Exa (preferred) or TinyFish search. Empty without keys. */
export async function webResearch(env: Env, query: string, f: typeof fetch = fetch): Promise<WebItem[]> {
  const since = new Date(Date.now() - 120 * 86400_000).toISOString().slice(0, 10);
  if (env.EXA_API_KEY) {
    const res = await f('https://api.exa.ai/search', {
      method: 'POST', signal: AbortSignal.timeout(9000),
      headers: { 'x-api-key': env.EXA_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, type: 'auto', numResults: 8, startPublishedDate: since, category: 'news', contents: { highlights: { numSentences: 2, highlightsPerUrl: 2 } } }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json().catch(() => null)) as { results?: any[] } | null;
      const items = (d?.results ?? []).map((r) => ({
        title: String(r.title ?? ''), url: String(r.url ?? ''), published: r.publishedDate ? String(r.publishedDate).slice(0, 10) : null,
        snippet: (Array.isArray(r.highlights) ? r.highlights.join(' ') : String(r.text ?? '')).slice(0, 400), via: 'exa' as const,
      })).filter((x) => x.title && x.url);
      if (items.length) return items;
    }
  }
  const key = env.TINYFISH_API_KEY;
  if (key) {
    const res = await f(`https://api.search.tinyfish.ai?query=${encodeURIComponent(`${query} news`)}`, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(9000) }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json().catch(() => null)) as any;
      const list: any[] = d?.results ?? d?.items ?? d?.data ?? [];
      return list.map((r) => ({
        title: String(r.title ?? ''), url: String(r.url ?? r.link ?? ''), published: r.published_date ?? r.date ?? null,
        snippet: String(r.snippet ?? r.description ?? r.content ?? '').slice(0, 400), via: 'tinyfish' as const,
      })).filter((x) => x.title && x.url).slice(0, 8);
    }
  }
  return [];
}

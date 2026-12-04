/**
 * The deterministic half of the thesis engine: turns sourced data into facts, fundamentals, candidate bull and bear
 * points, red flags, a historical scenario range and the fit with one user's portfolio. Every point cites the facts it
 * rests on. The LLM (./llm.ts) only rewrites and adds to these, and ./verify.ts checks whatever it writes.
 */
import { FLAGGED, LOOKALIKES } from '../agent/policy';
import { classifyFund, KIND_LABEL, typicalOverlap, typicalTer, type FundInfo } from '../insights/funds';
import { crore, FactBook, inr, median, pct, percentile, pp, pts, round, times, type Point, type RedFlag } from './facts';
import type { FundHistory, IpoRow, PeHistory, Peer, PriceHistory, ScreenerData, Source, WebItem } from './sources';

export type Kind = 'stock' | 'fund' | 'ipo';

export interface Section { label: 'Financials' | 'Valuation' | 'Quality' | 'Performance' | 'Costs' | 'Ownership' | 'Offer'; points: Point[] }
export interface ScenarioSet {
  basis: string; horizon: '1y'; note: string;
  items: { label: 'Weak year' | 'Typical year' | 'Strong year'; return_pct: number; value_rupees?: number }[];
  facts: string[];
}

/** What the data alone says about an instrument, before any model writes a word. */
export interface Analysis {
  kind: Kind;
  key: string; // 'stock:RELIANCE', 'fund:122639'
  instrument: { name: string; symbol: string | null; exchange?: string | null; scheme_code?: string | null; category?: string | null; sector?: string | null; aliases?: string[] };
  about: string | null;
  book: FactBook;
  fundamentals: Section[];
  bull: Point[];
  bear: Point[];
  risks: Point[];
  catalysts: Point[];
  red_flags: RedFlag[];
  scenarios: ScenarioSet | null;
  /** For portfolio fit: how volatile it has been (annualised %), and fund details for overlap. */
  volatility_pct: number | null;
  fund?: FundInfo;
  limited: boolean;
  /** Date of the newest price data any valuation or return uses. */
  price_data_as_of: string | null;
}

const SEBI_LODR: Source = { name: 'SEBI LODR Regulation 33 (results within 45 days of quarter end, 60 for Q4)', url: 'https://www.sebi.gov.in/legal/regulations/jul-2023/securities-and-exchange-board-of-india-listing-obligations-and-disclosure-requirements-regulations-2015-last-amended-on-july-10-2023-_74309.html' };
const EXCHANGE_SURVEILLANCE: Source = { name: 'Banana surveillance list (NSE/BSE GSM/ASM, SEBI orders)', url: 'https://www.nseindia.com/reports/asm' };

// ---------------------------------------------------------------- series statistics
type Pt = { day: number; v: number }; // day = epoch days
const DAY = 86400_000;

/** Value at or before `day` (the series is oldest first). */
function at(s: Pt[], day: number): Pt | null {
  let lo = 0, hi = s.length - 1, best: Pt | null = null;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m].day <= day) { best = s[m]; lo = m + 1; } else hi = m - 1; }
  return best;
}
export function cagr(s: Pt[], years: number): number | null {
  const last = s.at(-1);
  if (!last || s[0].day > last.day - years * 365 + 7) return null;
  const then = at(s, last.day - Math.round(years * 365.25));
  if (!then) return null;
  return (Math.pow(last.v / then.v, 1 / years) - 1) * 100;
}
export function maxDrawdown(s: Pt[]): number | null {
  if (s.length < 2) return null;
  let peak = s[0].v, dd = 0;
  for (const p of s) { peak = Math.max(peak, p.v); dd = Math.min(dd, p.v / peak - 1); }
  return dd * 100;
}
/** Every 1-year return in the series (one per week), in %. */
export function rollingYear(s: Pt[]): number[] {
  const out: number[] = [];
  const weekly = weeklyOf(s);
  for (let i = 0; i < weekly.length; i++) {
    const then = at(weekly, weekly[i].day - 365);
    if (then && weekly[i].day - then.day >= 358 && weekly[i].day - then.day <= 372) out.push((weekly[i].v / then.v - 1) * 100);
  }
  return out;
}
function weeklyOf(s: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of s) if (!out.length || p.day - out.at(-1)!.day >= 7) out.push(p);
  if (s.length && out.at(-1) !== s.at(-1)) out.push(s.at(-1)!);
  return out;
}
export function annualVol(s: Pt[]): number | null {
  const w = weeklyOf(s);
  if (w.length < 20) return null;
  const r = w.slice(1).map((p, i) => Math.log(p.v / w[i].v));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1));
  return sd * Math.sqrt(52) * 100;
}
const isoDay = (iso: string) => Math.floor(Date.parse(iso) / DAY);

/** Historical 1-year outcomes: the 10th, 50th and 90th percentile of every rolling year in the data. */
function scenarioRange(book: FactBook, s: Pt[], source: Source, years: string): ScenarioSet | null {
  const r = rollingYear(s);
  if (r.length < 26) return null;
  const [p10, p50, p90] = [0.1, 0.5, 0.9].map((p) => round(percentile(r, p)!, 1));
  const ids = [
    book.add(`Worst 10% of 1-year returns over the last ${years} (10th percentile)`, p10, pct(p10), source),
    book.add(`Median 1-year return over the last ${years}`, p50, pct(p50), source),
    book.add(`Best 10% of 1-year returns over the last ${years} (90th percentile)`, p90, pct(p90), source),
  ];
  const losing = round((r.filter((x) => x < 0).length / r.length) * 100, 0);
  ids.push(book.add(`Share of 1-year periods with a loss, last ${years}`, losing, pct(losing, 0), source));
  return {
    basis: `Range of every 1-year return over the last ${years} (${r.length} rolling periods)`, horizon: '1y',
    note: 'What past years looked like, not a forecast. The next year can land outside this range.',
    items: [{ label: 'Weak year', return_pct: p10 }, { label: 'Typical year', return_pct: p50 }, { label: 'Strong year', return_pct: p90 }],
    facts: ids,
  };
}

// ---------------------------------------------------------------- red flags shared by every kind
/** The look-alike entry for this company: its listed symbol, or a brand word in what the user asked plus the company's own name. */
export function lookalikeOf(query: string, name: string, symbol: string | null) {
  const sym = (symbol ?? '').toUpperCase();
  return LOOKALIKES.find((l) => {
    const listed = l.note.split(' is not ')[0].replace(/\s*\(.*\)/, '').toLowerCase().split(' ').slice(0, 2).join(' ');
    return sym === l.symbol || (l.brand.test(`${query} ${name}`) && name.toLowerCase().includes(listed));
  });
}

function lookalikeAndSurveillance(book: FactBook, name: string, symbol: string | null, query: string, flags: RedFlag[]) {
  const sym = (symbol ?? '').toUpperCase();
  const l = lookalikeOf(query, name, symbol);
  if (l) {
    const id = book.add('Look-alike name', l.note, l.note, { name: 'Banana look-alike list (exchange company names)', url: 'https://www.bseindia.com/corporates/List_Scrips.html' });
    flags.push({ code: 'lookalike', severity: 'high', text: `Look-alike name: ${l.note}`, facts: [id] });
  }
  if (FLAGGED.has(sym)) {
    const id = book.add('Exchange surveillance (GSM/ASM) or SEBI order', 'flagged', 'Under surveillance', EXCHANGE_SURVEILLANCE);
    flags.push({ code: 'surveillance', severity: 'high', text: `${sym} is under exchange surveillance (GSM/ASM) or a SEBI order. Tips about such stocks are a common pump-and-dump pattern.`, facts: [id] });
  }
}

// ---------------------------------------------------------------- stocks
/** Most serious first: what a first-time investor must hear before anything else. */
const FLAG_ORDER = ['surveillance', 'lookalike', 'losses', 'promoter_selling', 'high_debt', 'ipo_sme', 'regular_plan', 'low_promoter', 'small_cap_volatility', 'new_fund'];
const FINANCIAL = /bank|finance|nbfc|insurance|financial|lending|housing finance|asset management|broking/i;
const last = <T>(xs: (T | null)[]) => { for (let i = xs.length - 1; i >= 0; i--) if (xs[i] !== null) return { v: xs[i] as T, i }; return null; };

export function analyzeStock(input: {
  query: string; sc: ScreenerData; pe: PeHistory | null; peers: { url: string; peers: Peer[] } | null; peerPx: Record<string, PriceHistory | null>;
  px: PriceHistory | null; web: WebItem[]; today: string; lagDays: number;
}): Analysis {
  const { sc, pe, peers, px, web } = input;
  const book = new FactBook();
  const src: Source = { name: `Screener.in: ${sc.name}${sc.consolidated ? ' (consolidated)' : ''}`, url: sc.url };
  const asOfQ = sc.quarters.headers.at(-1) ?? null;
  const fin = FINANCIAL.test(`${sc.industry.broad} ${sc.industry.name}`);
  const fundamentals: Section[] = [];
  const bull: Point[] = [], bear: Point[] = [], risks: Point[] = [], catalysts: Point[] = [], red_flags: RedFlag[] = [];
  const r = (k: string) => sc.ratios[k]?.[0] ?? null;

  // --- Prices: every price-based figure uses prices at least `lagDays` old (SEBI's price-data norms for education);
  // today's price is shown only as a quote, which no point may cite.
  const cutoff = lagCutoff(input.today, input.lagDays);
  const series = px?.weekly.map((w) => ({ day: Math.floor((w.t * 1000) / DAY), v: w.close })) ?? [];
  const lagged = series.filter((p) => p.day <= cutoff.day);
  const nowPrice = r('Current Price') ?? px?.price ?? null;
  const lagPrice = input.lagDays > 0 ? lagged.at(-1)?.v ?? null : nowPrice;
  const lagDate = input.lagDays > 0 ? (lagged.length ? new Date(lagged.at(-1)!.day * DAY).toISOString().slice(0, 10) : null) : input.today;
  const pSrc: Source = { name: 'Yahoo Finance weekly prices (5 years)', url: px?.url ?? 'https://finance.yahoo.com' };
  if (nowPrice !== null) book.add('Last traded price (quote only)', nowPrice, inr(nowPrice, 2), px ? { name: 'Yahoo Finance', url: px.url } : src, px?.as_of ?? input.today, true);
  const fPrice = lagPrice !== null && lagDate ? book.add(`Share price on ${lagDate}`, round(lagPrice, 2), inr(lagPrice, 2), pSrc, lagDate) : null;
  const scale = lagPrice && nowPrice ? lagPrice / nowPrice : null;
  const mcapNow = r('Market Cap');
  const mcap = mcapNow !== null && scale ? Math.round(mcapNow * scale) : null;
  const fMcap = mcap !== null ? book.add(`Market cap on ${lagDate}`, mcap, crore(mcap), { name: 'Banana calculation from Screener.in and Yahoo Finance', url: sc.url }, lagDate) : null;
  const year = lagged.filter((p) => p.day > cutoff.day - 365);
  const hi = year.length ? Math.max(...year.map((p) => p.v)) : null, lo = year.length ? Math.min(...year.map((p) => p.v)) : null;
  const fHiLo = hi && lo ? book.add(`52-week high / low to ${lagDate}`, `${round(hi, 0)}/${round(lo, 0)}`, `${inr(hi)} / ${inr(lo)}`, pSrc, lagDate) : null;

  // --- Valuation
  const val: Point[] = [];
  const peAt = pe?.series.filter((x) => x.date <= cutoff.iso) ?? [];
  const stockPe = input.lagDays > 0 ? peAt.at(-1)?.pe ?? null : r('Stock P/E');
  const peDate = input.lagDays > 0 ? peAt.at(-1)?.date ?? null : input.today;
  const peSrc: Source = pe ? { name: 'Screener.in P/E chart (5 years)', url: pe.url } : src;
  const fPe = stockPe ? book.add(`P/E (price to earnings) on ${peDate}`, stockPe, times(stockPe), peSrc, peDate) : null;
  const pb = lagPrice && r('Book Value') ? lagPrice / r('Book Value')! : null;
  const fPb = pb ? book.add(`Price to book on ${lagDate}`, round(pb, 1), times(pb), { name: 'Banana calculation from Screener.in book value', url: sc.url }, lagDate) : null;
  if (fPe) val.push({ text: `It traded at ${times(stockPe!)} earnings on ${peDate}.`, facts: [fPe] });
  const medPe = input.lagDays > 0 ? median(peAt.map((x) => x.pe)) : pe?.median_pe ?? null;
  if (medPe && stockPe && pe) {
    const fMed = book.add('5-year median P/E', round(medPe, 1), times(medPe), peSrc, peDate);
    const gap = (stockPe / medPe - 1) * 100;
    const fGap = book.add('P/E vs its 5-year median', round(gap, 0), pct(gap, 0), { name: 'Banana calculation from Screener.in', url: pe.url }, peDate);
    val.push({ text: `Its 5-year median P/E is ${times(medPe)}, so it was ${gap < 0 ? 'cheaper' : 'pricier'} than its own history by ${pct(Math.abs(gap), 0)}.`, facts: [fPe!, fMed, fGap] });
    if (gap <= -15) bull.push({ text: `Valued below its own history: P/E ${times(stockPe)} against a 5-year median of ${times(medPe)}.`, facts: [fPe!, fMed] });
    if (gap >= 30) bear.push({ text: `Priced well above its own history: P/E ${times(stockPe)} against a 5-year median of ${times(medPe)}, which leaves less room for disappointment.`, facts: [fPe!, fMed] });
  }
  if (peers?.peers.length && stockPe) {
    // Peer P/E moved back to the same date: today's P/E scaled by each peer's own price change since then.
    const pes: { name: string; pe: number }[] = [];
    for (const p of peersOf(sc, peers.peers)) {
      if (p.pe === null || p.pe <= 0 || !p.symbol) continue;
      if (input.lagDays <= 0) { pes.push({ name: p.name, pe: p.pe }); continue; }
      const h = input.peerPx[p.symbol];
      const then = h ? at(h.weekly.map((w) => ({ day: Math.floor((w.t * 1000) / DAY), v: w.close })), cutoff.day) : null;
      if (h && then && h.price > 0) pes.push({ name: p.name, pe: (p.pe * then.v) / h.price });
    }
    const med = median(pes.map((x) => x.pe));
    if (med && pes.length >= 2) {
      const names = pes.map((p) => p.name).join(', ');
      const fPeer = book.add(`Median P/E of ${pes.length} largest industry peers on ${peDate} (${names})`, round(med, 1), times(med), { name: `Screener.in industry: ${sc.industry.name ?? 'peers'}, prices from Yahoo Finance`, url: peers.url }, peDate);
      val.push({ text: `Industry peers (${names}) traded at a median ${times(med)}.`, facts: [fPeer] });
      if (stockPe < med * 0.8) bull.push({ text: `Cheaper than its industry: P/E ${times(stockPe)} against a peer median of ${times(med)}.`, facts: [fPe!, fPeer] });
      if (stockPe > med * 1.5) bear.push({ text: `More expensive than its industry: P/E ${times(stockPe)} against a peer median of ${times(med)}.`, facts: [fPe!, fPeer] });
    }
  }
  if (fPb) val.push({ text: `Price to book was ${times(pb!)}.`, facts: [fPb] });
  if (val.length) fundamentals.push({ label: 'Valuation', points: val });

  // --- Financials
  const finPts: Point[] = [];
  const sales = sc.profit_loss.rows['Sales'] ?? sc.profit_loss.rows['Revenue'];
  const np = sc.profit_loss.rows['Net Profit'];
  const plHead = sc.profit_loss.headers;
  const lastSales = sales && last(sales);
  if (lastSales) finPts.push({ text: `Revenue of ${crore(lastSales.v)} (${plHead[lastSales.i]}).`, facts: [book.add(`Revenue (${plHead[lastSales.i]})`, lastSales.v, crore(lastSales.v), src, plHead[lastSales.i])] });
  const lastNp = np && last(np);
  if (lastNp) {
    const fNp = book.add(`Net profit (${plHead[lastNp.i]})`, lastNp.v, crore(lastNp.v), src, plHead[lastNp.i]);
    finPts.push({ text: `Net profit of ${crore(lastNp.v)} (${plHead[lastNp.i]}).`, facts: [fNp] });
    if (lastNp.v < 0) {
      red_flags.push({ code: 'losses', severity: 'high', text: `Loss-making: net profit of ${crore(lastNp.v)} (${plHead[lastNp.i]}).`, facts: [fNp] });
      bear.push({ text: `The company is losing money: net profit of ${crore(lastNp.v)} (${plHead[lastNp.i]}).`, facts: [fNp] });
    }
  }
  for (const [title, label] of [['Compounded Sales Growth', 'Revenue growth'], ['Compounded Profit Growth', 'Profit growth']] as const) {
    const g = sc.ranges[title];
    if (!g) continue;
    const g5 = g['5 Years'], g3 = g['3 Years'];
    const ids: string[] = [];
    if (g5 !== undefined) ids.push(book.add(`${label}, 5-year CAGR`, g5, pct(g5, 0), src, input.today));
    if (g3 !== undefined) ids.push(book.add(`${label}, 3-year CAGR`, g3, pct(g3, 0), src, input.today));
    if (!ids.length) continue;
    finPts.push({ text: `${label}: ${g5 !== undefined ? `${pct(g5, 0)} a year over 5 years` : ''}${g5 !== undefined && g3 !== undefined ? ', ' : ''}${g3 !== undefined ? `${pct(g3, 0)} over 3 years` : ''}.`, facts: ids });
    if (g5 !== undefined && g5 >= 15) bull.push({ text: `${label} has compounded at ${pct(g5, 0)} a year over 5 years.`, facts: [ids[0]] });
    if (g3 !== undefined && g3 <= 5) bear.push({ text: `${label} has slowed to ${pct(g3, 0)} a year over 3 years${g5 !== undefined && g5 > g3 + 3 ? `, down from ${pct(g5, 0)} over 5 years` : ''}.`, facts: ids });
  }
  // Latest quarter against the same quarter a year earlier.
  const qh = sc.quarters.headers, qnp = sc.quarters.rows['Net Profit'], qs = sc.quarters.rows['Sales'] ?? sc.quarters.rows['Revenue'];
  if (qh.length >= 5 && qnp) {
    const n = qh.length - 1, y = n - 4;
    const a = qnp[n], b = qnp[y];
    if (a !== null && b !== null && b > 0) {
      const g = (a / b - 1) * 100;
      const f1 = book.add(`Net profit, ${qh[n]} quarter`, a, crore(a), src, qh[n]);
      const f0 = book.add(`Net profit, ${qh[y]} quarter`, b, crore(b), src, qh[y]);
      const fg = book.add(`Quarterly net profit growth, ${qh[n]} vs ${qh[y]}`, round(g, 0), pct(g, 0), src, qh[n]);
      finPts.push({ text: `Latest quarter (${qh[n]}) net profit was ${crore(a)}, ${g >= 0 ? 'up' : 'down'} ${pct(Math.abs(g), 0)} on a year earlier.`, facts: [f1, f0, fg] });
      if (g >= 20) bull.push({ text: `Profit momentum: ${qh[n]} quarter net profit up ${pct(g, 0)} on a year earlier.`, facts: [fg] });
      if (g <= -15) bear.push({ text: `Profit fell ${pct(Math.abs(g), 0)} in the ${qh[n]} quarter against a year earlier.`, facts: [fg] });
    }
    const sa = qs?.[n], sb = qs?.[y];
    if (sa && sb && sb > 0) book.add(`Quarterly revenue growth, ${qh[n]} vs ${qh[y]}`, round((sa / sb - 1) * 100, 0), pct((sa / sb - 1) * 100, 0), src, qh[n]);
  }
  const fcf = sc.cash_flow.rows['Free Cash Flow'];
  const cfHead = sc.cash_flow.headers;
  if (fcf && fcf.length >= 2 && !fin) {
    const a = last(fcf);
    if (a) {
      const fF = book.add(`Free cash flow (${cfHead[a.i]})`, a.v, crore(a.v), src, cfHead[a.i]);
      finPts.push({ text: `Free cash flow of ${crore(a.v)} (${cfHead[a.i]}).`, facts: [fF] });
      const prev = fcf[a.i - 1];
      if (a.v < 0 && prev !== null && prev !== undefined && prev < 0) bear.push({ text: `Free cash flow has been negative for two years (${crore(a.v)} in ${cfHead[a.i]}), so growth is being funded from outside.`, facts: [fF] });
      else if (a.v > 0 && lastNp && lastNp.v > 0 && a.v >= lastNp.v * 0.6) bull.push({ text: `Profits turn into cash: free cash flow of ${crore(a.v)} (${cfHead[a.i]}).`, facts: [fF] });
    }
  }
  if (finPts.length) fundamentals.push({ label: 'Financials', points: finPts });

  // --- Quality
  const qual: Point[] = [];
  const roe = r('ROE'), roce = r('ROCE');
  if (roe !== null) {
    const f = book.add('Return on equity (ROE)', roe, pct(roe), src, input.today);
    qual.push({ text: `Return on equity is ${pct(roe)}.`, facts: [f] });
    if (roe >= 18) bull.push({ text: `High return on equity of ${pct(roe)}: the business earns well on shareholders' money.`, facts: [f] });
    if (roe < 10) bear.push({ text: `Return on equity is low at ${pct(roe)}.`, facts: [f] });
  }
  if (roce !== null && !fin) {
    const f = book.add('Return on capital employed (ROCE)', roce, pct(roce), src, input.today);
    qual.push({ text: `Return on capital employed is ${pct(roce)}.`, facts: [f] });
    if (roce >= 18) bull.push({ text: `Return on capital employed of ${pct(roce)} points to a strong business.`, facts: [f] });
    if (roce < 10) bear.push({ text: `Return on capital employed is ${pct(roce)}, thin for the capital the business uses.`, facts: [f] });
  }
  const bs = sc.balance_sheet;
  const borrow = bs.rows['Borrowings'] ?? bs.rows['Borrowing'];
  const eq = bs.rows['Equity Capital'], res = bs.rows['Reserves'];
  if (borrow && eq && res && !fin) {
    const i = bs.headers.length - 1;
    const b = borrow[i], e = (eq[i] ?? 0) + (res[i] ?? 0);
    if (b !== null && e > 0) {
      const de = b / e;
      const fB = book.add(`Borrowings (${bs.headers[i]})`, b, crore(b), src, bs.headers[i]);
      const fDe = book.add(`Debt to equity (${bs.headers[i]})`, round(de, 2), `${round(de, 2)}x`, { name: 'Banana calculation from Screener.in balance sheet', url: sc.url }, bs.headers[i]);
      qual.push({ text: `Debt to equity is ${round(de, 2)}x (borrowings of ${crore(b)}).`, facts: [fDe, fB] });
      if (de > 1) {
        red_flags.push({ code: 'high_debt', severity: de > 2 ? 'high' : 'medium', text: `High debt: debt to equity of ${round(de, 2)}x.`, facts: [fDe] });
        bear.push({ text: `Carries a lot of debt: debt to equity of ${round(de, 2)}x, which hurts when rates rise or profits dip.`, facts: [fDe] });
      } else if (de < 0.2) bull.push({ text: `Little debt: debt to equity of ${round(de, 2)}x.`, facts: [fDe] });
    }
  }
  if (qual.length) fundamentals.push({ label: 'Quality', points: qual });

  // --- Ownership
  const own: Point[] = [];
  const sh = sc.shareholding, sHead = sh.headers;
  const holder = (label: string) => {
    const row = sh.rows[label];
    if (!row || !sHead.length) return null;
    const n = row.length - 1, y = Math.max(0, n - 4);
    if (row[n] === null) return null;
    return { now: row[n]!, then: row[y], period: sHead[n], thenPeriod: sHead[y] };
  };
  const pr = holder('Promoters');
  if (pr) {
    const f = book.add(`Promoter holding (${pr.period})`, pr.now, pct(pr.now, 2), src, pr.period);
    own.push({ text: `Promoters own ${pct(pr.now, 2)}.`, facts: [f] });
    if (pr.then !== null && pr.then !== undefined) {
      const d = pr.now - pr.then;
      const fd = book.add(`Change in promoter holding, ${pr.thenPeriod} to ${pr.period}`, round(d, 2), pp(d), src, pr.period);
      if (d <= -2) {
        red_flags.push({ code: 'promoter_selling', severity: 'medium', text: `Promoters cut their stake by ${pts(d)} in a year.`, facts: [fd] });
        bear.push({ text: `Promoters have been selling: their stake fell ${pts(d)} between ${pr.thenPeriod} and ${pr.period}.`, facts: [f, fd] });
      } else if (d >= 1) bull.push({ text: `Promoters raised their stake by ${pts(d)} between ${pr.thenPeriod} and ${pr.period}.`, facts: [fd] });
    }
    if (pr.now < 30 && pr.now > 0) red_flags.push({ code: 'low_promoter', severity: 'info', text: `Promoters own only ${pct(pr.now, 2)}.`, facts: [f] });
  }
  for (const who of ['FIIs', 'DIIs'] as const) {
    const h = holder(who);
    if (!h || h.then === null || h.then === undefined) continue;
    const d = h.now - h.then;
    const f = book.add(`${who} holding (${h.period})`, h.now, pct(h.now, 2), src, h.period);
    const fd = book.add(`Change in ${who} holding, ${h.thenPeriod} to ${h.period}`, round(d, 2), pp(d), src, h.period);
    own.push({ text: `${who === 'FIIs' ? 'Foreign' : 'Domestic'} institutions own ${pct(h.now, 2)} (${pp(d)} in a year).`, facts: [f, fd] });
    if (Math.abs(d) >= 2) catalysts.push({ text: `${who === 'FIIs' ? 'Foreign' : 'Domestic'} institutions ${d > 0 ? 'raised' : 'cut'} their holding by ${pts(d)} over the last year; watch whether that continues.`, facts: [fd] });
    if (who === 'FIIs' && d <= -3) bear.push({ text: `Foreign institutions have been selling: their holding fell ${pts(d)} in a year.`, facts: [f, fd] });
  }
  // Promoter pledge isn't on Screener's public page; say so rather than imply there is none.
  const fPledge = book.add('Promoter pledge', 'not checked', 'Not in our free data yet', { name: 'NSE pledge disclosures', url: `https://www.nseindia.com/companies-listing/corporate-filings-pledged-data` }, null);
  own.push({ text: 'Promoter pledge data is not in our free sources yet: check the NSE pledge disclosures before relying on this.', facts: [fPledge] });
  if (own.length) fundamentals.push({ label: 'Ownership', points: own });

  // --- Price behaviour, scenarios (lagged prices)
  let scenarios: ScenarioSet | null = null;
  let vol: number | null = null;
  if (lagged.length > 20) {
    const perf: Point[] = [];
    const c5 = cagr(lagged, 4.9), c1 = cagr(lagged, 1);
    const dd = maxDrawdown(lagged);
    vol = annualVol(lagged);
    if (c5 !== null) perf.push({ text: `The share price returned ${pct(c5)} a year over about 5 years to ${lagDate}.`, facts: [book.add(`Share price return, 5-year CAGR to ${lagDate}`, round(c5, 1), pct(c5), pSrc, lagDate)] });
    if (c1 !== null) {
      const f1 = book.add(`Share price return, 1 year to ${lagDate}`, round(c1, 1), pct(c1), pSrc, lagDate);
      perf.push({ text: `In the year to ${lagDate} it ${c1 >= 0 ? 'rose' : 'fell'} ${pct(Math.abs(c1))}.`, facts: [f1] });
      if (c1 <= -15) bear.push({ text: `The share price fell ${pct(Math.abs(c1))} in the year to ${lagDate}.`, facts: [f1] });
    }
    if (dd !== null) {
      const f = book.add(`Largest fall from a peak, 5 years to ${lagDate}`, round(dd, 0), pct(dd, 0), pSrc, lagDate);
      perf.push({ text: `Its worst fall from a peak in that time was ${pct(Math.abs(dd), 0)}.`, facts: [f] });
      if (dd <= -40) risks.push({ text: `Big swings: the price fell ${pct(Math.abs(dd), 0)} from a peak at its worst in 5 years.`, facts: [f] });
    }
    if (vol !== null) book.add('Volatility (annualised, weekly prices)', round(vol, 0), pct(vol, 0), pSrc, lagDate);
    if (perf.length) fundamentals.push({ label: 'Performance', points: perf });
    // Every stock can fall: if nothing else made the bear case, its own worst fall does.
    if (!bear.length && dd !== null && dd <= -15) bear.push({ text: `It can fall hard: its worst drop from a peak in 5 years was ${pct(Math.abs(dd), 0)}.`, facts: [book.facts.find((x) => x.label.startsWith('Largest fall'))!.id] });
    scenarios = scenarioRange(book, lagged, pSrc, '5 years');
  }
  if (mcap !== null && mcap < 5000 && fMcap) {
    red_flags.push({ code: 'small_cap_volatility', severity: 'info', text: `Small company (market cap ${crore(mcap)}): prices can swing hard and trading can be thin.`, facts: [fMcap] });
    risks.push({ text: `As a small company (market cap ${crore(mcap)}), its shares can be hard to sell quickly in a falling market.`, facts: [fMcap] });
  }
  if (fHiLo && fPrice && lagPrice && hi) {
    const fromHi = (lagPrice / hi - 1) * 100;
    if (fromHi <= -25) risks.push({ text: `On ${lagDate} it was ${pct(Math.abs(fromHi), 0)} below its 52-week high of ${inr(hi)}.`, facts: [fHiLo, fPrice] });
  }
  if (stockPe && stockPe > 60) risks.push({ text: `A P/E of ${times(stockPe)} means the price already assumes years of strong growth.`, facts: [fPe!] });

  // --- Catalysts: results calendar, news
  const nextResults = resultsDue(asOfQ, input.today);
  if (nextResults) {
    const f = book.add(`Next quarterly results due by (quarter ending ${nextResults.quarter})`, nextResults.due, nextResults.due, SEBI_LODR, input.today);
    catalysts.push({ text: `Results for the quarter ending ${nextResults.quarter} are due by ${nextResults.due}.`, facts: [f] });
  }
  for (const w of web.slice(0, 6)) book.add(`News: ${w.title}`, w.title, w.snippet ? `${w.title}: ${w.snippet}` : w.title, { name: w.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: w.url }, w.published);

  const ticker = sc.nse_symbol ?? sc.bse_symbol ?? sc.symbol;
  lookalikeAndSurveillance(book, sc.name, ticker, input.query, red_flags);
  red_flags.sort((x, y) => FLAG_ORDER.indexOf(x.code) - FLAG_ORDER.indexOf(y.code));
  if (sc.about) book.add('About the company', sc.about, sc.about, src, null);

  return {
    kind: 'stock', key: `stock:${sc.symbol}`,
    instrument: {
      name: sc.name, symbol: ticker, exchange: sc.nse_symbol ? 'NSE' : sc.bse_symbol ? 'BSE' : px?.exchange ?? null, category: sc.industry.broad, sector: sc.industry.name,
      aliases: [...new Set([sc.symbol, sc.nse_symbol, sc.bse_symbol, sc.bse_code].filter((x): x is string => !!x).map((x) => x.toUpperCase()))],
    },
    about: sc.about, book, fundamentals, bull, bear, risks, catalysts, red_flags, scenarios, volatility_pct: vol,
    limited: !fPe && !lastNp, price_data_as_of: lagDate,
  };
}

/** The latest date price data may come from: `lagDays` before today. */
export function lagCutoff(today: string, lagDays: number) {
  const day = Math.floor(Date.parse(today) / DAY) - Math.max(0, lagDays);
  return { day, iso: new Date(day * DAY).toISOString().slice(0, 10) };
}

/** The largest companies in the same industry, without the company itself. */
export function peersOf(sc: ScreenerData, peers: Peer[], n = 5): Peer[] {
  const self = (p: Peer) => p.symbol?.toUpperCase() === sc.symbol.toUpperCase() || p.name.toLowerCase().slice(0, 10) === sc.name.toLowerCase().slice(0, 10);
  return peers.filter((p) => p.name && !self(p)).sort((a, b) => (b.mcap_cr ?? 0) - (a.mcap_cr ?? 0)).slice(0, n);
}

/** When the next quarterly results are due, from the last reported quarter ("Sep 2026"). */
export function resultsDue(lastQuarter: string | null, today: string): { quarter: string; due: string } | null {
  const m = lastQuarter?.match(/^([A-Z][a-z]{2}) (\d{4})$/);
  if (!m) return null;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[1]);
  if (month < 0) return null;
  let y = Number(m[2]), mo = month + 3;
  for (let k = 0; k < 4; k++) {
    if (mo > 11) { mo -= 12; y++; }
    const end = new Date(Date.UTC(y, mo + 1, 0));
    const due = new Date(end.getTime() + (mo === 2 ? 60 : 45) * DAY);
    if (due.toISOString().slice(0, 10) >= today)
      return { quarter: end.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }), due: due.toISOString().slice(0, 10) };
    mo += 3;
  }
  return null;
}

// ---------------------------------------------------------------- funds
/** Index funds that stand in for a category's benchmark index (direct plans, long histories). */
export const BENCHMARK_FUNDS: Record<string, { code: string; index: string }> = {
  nifty50: { code: '120716', index: 'Nifty 50' },
  midcap: { code: '147622', index: 'Nifty Midcap 150' },
  smallcap: { code: '148519', index: 'Nifty Smallcap 250' },
  broad: { code: '147625', index: 'Nifty 500' },
};
export function benchmarkFor(info: FundInfo): { code: string; index: string } | null {
  if (!info.equity) return null;
  if (info.kind === 'mid_cap' || info.benchmark === 'nifty_midcap150') return BENCHMARK_FUNDS.midcap;
  if (info.kind === 'small_cap' || info.benchmark === 'nifty_smallcap250') return BENCHMARK_FUNDS.smallcap;
  if (info.kind === 'large_cap' || info.kind === 'index' || info.kind === 'etf' || info.benchmark === 'nifty50' || info.benchmark === 'sensex') return BENCHMARK_FUNDS.nifty50;
  if (['flexi_cap', 'multi_cap', 'large_mid', 'elss', 'value', 'other_equity'].includes(info.kind)) return BENCHMARK_FUNDS.broad;
  return null;
}

export function analyzeFund(input: { query: string; fund: FundHistory; bench: FundHistory | null; benchIndex: string | null; web: WebItem[]; today: string; lagDays: number }): Analysis {
  const { fund, bench } = input;
  const book = new FactBook();
  const m = fund.meta as Record<string, string | number | null>;
  const name = String(m.scheme_name ?? `Scheme ${fund.code}`);
  const category = m.scheme_category ? String(m.scheme_category) : null;
  const info = classifyFund(name, category);
  const src: Source = { name: `mfapi.in (AMFI NAVs): ${name}`, url: fund.url };
  const cutoff = lagCutoff(input.today, input.lagDays);
  const all = fund.navs.map((n) => ({ day: isoDay(n.date), v: n.nav }));
  const s = all.filter((p) => p.day <= cutoff.day);
  const latest = fund.navs.at(-1)!;
  // Returns and ranges use NAVs at least `lagDays` old; today's NAV is a quote only.
  const lastNav = [...fund.navs].reverse().find((n) => isoDay(n.date) <= cutoff.day) ?? latest;
  const bull: Point[] = [], bear: Point[] = [], risks: Point[] = [], catalysts: Point[] = [], red_flags: RedFlag[] = [];
  const fundamentals: Section[] = [];

  book.add('Latest NAV (quote only)', latest.nav, inr(latest.nav, 2), src, latest.date, true);
  if (s.length < 2) return analyzeFundEmpty(name, fund.code, info, category, book, latest.date);
  const fCat = book.add('Category', category ?? KIND_LABEL[info.kind], `${KIND_LABEL[info.kind]}${category ? ` (${category})` : ''}`, src, lastNav.date);
  const ageYears = (s.at(-1)!.day - s[0].day) / 365.25;
  const fAge = book.add('NAV history since', fund.navs[0].date, `${fund.navs[0].date} (${round(ageYears, 1)} years)`, src, lastNav.date);

  // --- Performance against the benchmark
  const perf: Point[] = [];
  const b = bench ? bench.navs.map((n) => ({ day: isoDay(n.date), v: n.nav })).filter((p) => p.day <= cutoff.day) : null;
  const bSrc: Source | null = bench ? { name: `mfapi.in: ${String(bench.meta.scheme_name)} (tracks the ${input.benchIndex})`, url: bench.url } : null;
  for (const y of [1, 3, 5] as const) {
    const c = cagr(s, y);
    if (c === null) continue;
    const f = book.add(`Return, ${y}-year CAGR`, round(c, 1), pct(c), src, lastNav.date);
    const bc = b ? cagr(b, y) : null;
    if (bc !== null && bSrc) {
      const fb = book.add(`${input.benchIndex} index fund return, ${y}-year CAGR`, round(bc, 1), pct(bc), bSrc, lastNav.date);
      const gap = c - bc;
      const fg = book.add(`Gap to ${input.benchIndex} index fund, ${y}-year CAGR`, round(gap, 1), `${gap >= 0 ? '+' : ''}${round(gap, 1)} pts`, { name: 'Banana calculation from mfapi.in NAVs', url: fund.url }, lastNav.date);
      perf.push({ text: `${y}-year return of ${pct(c)} a year, against ${pct(bc)} for a ${input.benchIndex} index fund.`, facts: [f, fb, fg] });
      if (y >= 3 && gap >= 2) bull.push({ text: `Beat a ${input.benchIndex} index fund by ${round(gap, 1)} points a year over ${y} years (${pct(c)} against ${pct(bc)}).`, facts: [f, fb, fg] });
      if (y >= 3 && gap <= -1.5) bear.push({ text: `Trailed a plain ${input.benchIndex} index fund by ${round(Math.abs(gap), 1)} points a year over ${y} years (${pct(c)} against ${pct(bc)}), before counting its higher fees.`, facts: [f, fb, fg] });
    } else perf.push({ text: `${y}-year return of ${pct(c)} a year.`, facts: [f] });
  }
  const c1 = cagr(s, 1);
  if (c1 !== null && c1 < 0) bear.push({ text: `It lost ${pct(Math.abs(c1))} in the year to ${lastNav.date}.`, facts: [book.add('Return, 1-year CAGR', round(c1, 1), pct(c1), src, lastNav.date)] });
  const dd = maxDrawdown(s.filter((p) => p.day >= s.at(-1)!.day - 10 * 365));
  const vol = annualVol(s.filter((p) => p.day >= s.at(-1)!.day - 5 * 365));
  if (dd !== null) {
    const f = book.add('Largest fall from a peak, last 10 years', round(dd, 0), pct(dd, 0), src, lastNav.date);
    perf.push({ text: `Its worst fall from a peak was ${pct(Math.abs(dd), 0)}.`, facts: [f] });
    if (dd <= -25 && info.equity) bear.push({ text: `It can fall hard: its worst drop from a peak was ${pct(Math.abs(dd), 0)}, so money needed within a few years is exposed.`, facts: [f] });
  }
  if (vol !== null) book.add('Volatility (annualised, weekly NAVs, 5 years)', round(vol, 0), pct(vol, 0), src, lastNav.date);
  if (perf.length) fundamentals.push({ label: 'Performance', points: perf });

  // --- Costs
  const costs: Point[] = [];
  const ter = typicalTer(info);
  const fTer = book.add(`Typical expense ratio for a ${info.plan === 'unknown' ? '' : `${info.plan} plan `}${KIND_LABEL[info.kind]} fund (estimate)`, ter, `${ter}% a year (estimate)`, { name: 'AMFI TER disclosures, category typicals (Banana estimate)', url: 'https://www.amfiindia.com/ter-of-mf-schemes' }, null);
  costs.push({ text: `Funds like this typically charge about ${ter}% a year; check the scheme's factsheet for its exact expense ratio.`, facts: [fTer] });
  if (info.plan === 'regular') {
    red_flags.push({ code: 'regular_plan', severity: 'medium', text: 'Regular plan: it pays a distributor commission every year, so it costs more than the direct plan of the same fund.', facts: [fTer] });
    bear.push({ text: `This is the regular plan, which typically costs ${ter}% a year including a distributor commission the direct plan doesn't pay.`, facts: [fTer] });
  }
  if (info.kind === 'index' || info.kind === 'etf') bull.push({ text: `An index fund: low cost (typically ${ter}% a year) and no stock-picking risk.`, facts: [fTer] });
  fundamentals.push({ label: 'Costs', points: costs });

  if (ageYears < 3) red_flags.push({ code: 'new_fund', severity: 'info', text: `Short track record: NAVs only go back to ${fund.navs[0].date}.`, facts: [fAge] });
  if (info.kind === 'sectoral') risks.push({ text: 'A sector or theme fund rides on one part of the economy; it can lag the market for years.', facts: [fCat] });
  if (info.kind === 'small_cap' || info.kind === 'mid_cap') risks.push({ text: `${KIND_LABEL[info.kind]} funds swing more than the broad market, in both directions.`, facts: [fCat] });
  if (info.kind === 'international') risks.push({ text: 'Overseas funds add currency risk and can be capped by RBI limits on new money.', facts: [fCat] });
  if (m.fund_house) catalysts.push({ text: `Monthly portfolio and factsheet disclosures from ${m.fund_house} show what it holds now.`, facts: [book.add('Fund house', String(m.fund_house), String(m.fund_house), src, null)] });
  for (const w of input.web.slice(0, 5)) book.add(`News: ${w.title}`, w.title, w.snippet ? `${w.title}: ${w.snippet}` : w.title, { name: w.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: w.url }, w.published);

  const scenarios = scenarioRange(book, s.filter((p) => p.day >= s.at(-1)!.day - 10 * 365), src, ageYears >= 10 ? '10 years' : `${Math.floor(ageYears)} years`);
  return {
    kind: 'fund', key: `fund:${fund.code}`,
    instrument: { name, symbol: fund.code, scheme_code: fund.code, category: KIND_LABEL[info.kind], sector: category },
    about: null, book, fundamentals, bull, bear, risks, catalysts, red_flags, scenarios, volatility_pct: vol, fund: info,
    limited: false, price_data_as_of: lastNav.date,
  };
}

function analyzeFundEmpty(name: string, code: string, info: FundInfo, category: string | null, book: FactBook, asOf: string): Analysis {
  return {
    kind: 'fund', key: `fund:${code}`, instrument: { name, symbol: code, scheme_code: code, category: KIND_LABEL[info.kind], sector: category },
    about: null, book, fundamentals: [], bull: [], bear: [], risks: [], catalysts: [],
    red_flags: [{ code: 'new_fund', severity: 'info', text: 'Too new to judge: less than a month of NAV history.', facts: [] }],
    scenarios: null, volatility_pct: null, fund: info, limited: true, price_data_as_of: asOf,
  };
}

// ---------------------------------------------------------------- IPOs
export function analyzeIpo(input: { query: string; ipo: IpoRow | null; web: WebItem[]; today: string }): Analysis {
  const book = new FactBook();
  const { ipo } = input;
  const name = ipo?.name || input.query.replace(/\bipo\b/i, '').trim();
  const nse: Source = { name: 'NSE current issues', url: 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo' };
  const red_flags: RedFlag[] = [], offer: Point[] = [], risks: Point[] = [], catalysts: Point[] = [];
  if (ipo) {
    const ids = [
      ipo.price_band ? book.add('Price band', ipo.price_band, `₹${ipo.price_band}`, nse, input.today) : null,
      ipo.open ? book.add('Opens', ipo.open, ipo.open, nse, input.today) : null,
      ipo.close ? book.add('Closes', ipo.close, ipo.close, nse, input.today) : null,
    ].filter((x): x is string => !!x);
    offer.push({ text: `Price band ₹${ipo.price_band ?? '?'}, open ${ipo.open ?? '?'} to ${ipo.close ?? '?'}.`, facts: ids });
    if (ipo.close) catalysts.push({ text: `Bidding closes ${ipo.close}; listing usually follows within a few working days (T+3).`, facts: ids.slice(-1) });
    if (/sme/i.test(ipo.series ?? '')) {
      const f = book.add('Board', 'SME', 'SME platform', nse, input.today);
      red_flags.push({ code: 'ipo_sme', severity: 'medium', text: 'SME IPO: small issues with thin trading after listing, and SEBI has warned about inflated numbers in some SME offers.', facts: [f] });
    }
  }
  const rhp = book.add('Red herring prospectus (RHP)', 'SEBI offer documents', 'SEBI public issue offer documents', { name: 'SEBI offer documents', url: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=11' }, null);
  risks.push({ text: 'Check in the RHP how much of the issue is an offer for sale (existing owners cashing out) rather than fresh money for the company.', facts: [rhp] });
  risks.push({ text: 'Grey market premium (GMP) figures are unofficial and unregulated; they are not a guide to listing price.', facts: [rhp] });
  for (const w of input.web.slice(0, 6)) book.add(`News: ${w.title}`, w.title, w.snippet ? `${w.title}: ${w.snippet}` : w.title, { name: w.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: w.url }, w.published);
  lookalikeAndSurveillance(book, name, ipo?.symbol ?? null, input.query, red_flags);
  return {
    kind: 'ipo', key: `ipo:${(ipo?.symbol ?? name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`,
    instrument: { name, symbol: ipo?.symbol ?? null, category: ipo?.series ?? null },
    about: null, book, fundamentals: offer.length ? [{ label: 'Offer', points: offer }] : [], bull: [], bear: [], risks, catalysts, red_flags,
    scenarios: null, volatility_pct: null, limited: !ipo || input.web.length === 0, price_data_as_of: null,
  };
}

// ---------------------------------------------------------------- portfolio fit (per user)
export interface FitHolding { id: string; name: string; symbol: string | null; asset_type: string; quantity: number; avg_cost_paise: number; last_price_paise: number | null; fund_category?: string | null }
export interface FitGoal { name: string; target_date: string | null; target_paise: number; current_paise: number }
export interface Fit { holds_already: boolean; weight_pct: number | null; risk_profile: string | null; points: Point[]; holdings_affected: string[] }

const PORTFOLIO: Source = { name: 'Your portfolio in Banana', url: '/#/portfolio' };
const GOALS: Source = { name: 'Your goals in Banana', url: '/#/goals' };
const PROFILE: Source = { name: 'Your risk profile in Banana', url: '/#/settings' };

export function portfolioFit(a: Pick<Analysis, 'kind' | 'instrument' | 'volatility_pct' | 'fund' | 'scenarios'>, book: FactBook,
  holdings: FitHolding[], goals: FitGoal[], risk: string | null, today: string): Fit & { scenarioValue?: number } {
  const value = (h: FitHolding) => (h.quantity * (h.last_price_paise ?? h.avg_cost_paise)) / 100;
  const total = holdings.reduce((t, h) => t + value(h), 0);
  const sym = (a.instrument.symbol ?? '').toUpperCase();
  const names = new Set([sym, ...(a.instrument.aliases ?? [])].filter(Boolean));
  const mine = holdings.filter((h) => names.has((h.symbol ?? '').toUpperCase()));
  const points: Point[] = [];
  const affected: string[] = [];
  const held = mine.reduce((t, h) => t + value(h), 0);
  let weight: number | null = null;
  if (!holdings.length) {
    points.push({ text: "You haven't added any holdings yet, so there is nothing to compare it with. Add yours to see how it would fit.", facts: [] });
  } else {
    const fTotal = book.add('Your portfolio value', round(total, 0), inr(total), PORTFOLIO, today);
    if (mine.length) {
      weight = round((held / total) * 100, 1);
      const fW = book.add(`Your holding in ${a.instrument.name}`, round(held, 0), inr(held), PORTFOLIO, today);
      const fP = book.add(`${a.instrument.name} as a share of your portfolio`, weight, pct(weight), PORTFOLIO, today);
      points.push({ text: `You already hold it: ${inr(held)}, ${pct(weight)} of your portfolio.`, facts: [fW, fP, fTotal] });
      if (a.kind === 'stock' && weight >= 10) points.push({ text: `At ${pct(weight)} of your portfolio, one company's bad news would move your whole portfolio.`, facts: [fP] });
      affected.push(...mine.map((h) => h.name));
    }
    const equityTypes = ['equity', 'mutual_fund', 'etf'];
    const eqShare = round((holdings.filter((h) => equityTypes.includes(h.asset_type)).reduce((t, h) => t + value(h), 0) / total) * 100, 1);
    const fEq = book.add('Market-linked share of your portfolio (stocks, funds, ETFs)', eqShare, pct(eqShare), PORTFOLIO, today);
    if (a.kind === 'stock') {
      const stocks = holdings.filter((h) => h.asset_type === 'equity');
      const fS = book.add('Direct stocks you hold', stocks.length, String(stocks.length), PORTFOLIO, today);
      points.push({ text: `Market-linked investments are ${pct(eqShare)} of your portfolio, across ${stocks.length} direct stock${stocks.length === 1 ? '' : 's'}.`, facts: [fEq, fS] });
    } else points.push({ text: `Market-linked investments are ${pct(eqShare)} of your portfolio.`, facts: [fEq] });
    if (a.kind === 'fund' && a.fund) {
      for (const h of holdings.filter((x) => x.asset_type === 'mutual_fund' || x.asset_type === 'etf')) {
        if ((h.symbol ?? '') === sym) continue;
        const o = typicalOverlap(a.fund, classifyFund(h.name, h.fund_category ?? null, h.asset_type));
        if (o >= 40) {
          const f = book.add(`Typical stock overlap with ${h.name} (estimate)`, o, `about ${o}% (estimate)`, { name: 'Banana overlap estimate from fund categories', url: '/#/insights' }, today);
          points.push({ text: `It would likely overlap with ${h.name}: funds of these two kinds typically share about ${o}% of their stocks.`, facts: [f] });
          affected.push(h.name);
        }
      }
    }
  }
  if (risk) {
    const fR = book.add('Your risk profile', risk, risk, PROFILE, today);
    const v = a.volatility_pct;
    if (v !== null) {
      const fV = book.get(book.facts.find((f) => f.label.startsWith('Volatility'))?.id ?? '') ? book.facts.find((f) => f.label.startsWith('Volatility'))!.id : null;
      const high = v >= 28 || a.fund?.kind === 'small_cap' || a.fund?.kind === 'sectoral';
      if (risk === 'conservative' && high) points.push({ text: `You described your risk comfort as conservative; this has swung about ${pct(v, 0)} a year, more than that usually allows.`, facts: [fR, ...(fV ? [fV] : [])] });
      else if (risk === 'conservative' && v >= 12 && a.fund?.equity !== false) points.push({ text: 'You described your risk comfort as conservative; any equity investment can fall sharply in a bad year.', facts: [fR] });
      else points.push({ text: `It has swung about ${pct(v, 0)} a year, which you can weigh against your ${risk} risk profile.`, facts: [fR, ...(fV ? [fV] : [])] });
    }
  }
  const soon = goals.filter((g) => g.target_date && g.target_date > today && Date.parse(g.target_date) - Date.parse(today) < 3 * 365 * DAY && g.current_paise < g.target_paise);
  if (soon.length && (a.kind !== 'fund' || a.fund?.equity)) {
    const g = soon[0];
    const fG = book.add(`Goal "${g.name}" target date`, g.target_date!, g.target_date!, GOALS, today);
    points.push({ text: `Your goal "${g.name}" is due by ${g.target_date}; money needed within 3 years is usually kept away from investments that can fall sharply.`, facts: [fG] });
  }
  return { holds_already: mine.length > 0, weight_pct: weight, risk_profile: risk, points, holdings_affected: [...new Set(affected)], scenarioValue: held || undefined };
}

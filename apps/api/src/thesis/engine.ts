/**
 * The thesis engine. For a stock, fund or IPO:
 *   resolve the name → fetch every source in parallel (each cached in D1) → data-only thesis (sent at once)
 *   → Claude drafts, summary streamed sentence by sentence (each sentence verified before it is sent)
 *   → a stronger model critiques the draft → every sentence verified again → final thesis, cached and saved.
 * The instrument part is shared by all users for 12 hours; the portfolio fit is worked out per user every time.
 */
import type { Env } from '../types';
import { newId } from '../lib/crypto';
import { cached, HOUR, put } from './cache';
import { analyzeFund, analyzeIpo, analyzeStock, benchmarkFor, peersOf, portfolioFit, type Analysis, type FitGoal, type FitHolding, type Kind, type ScenarioSet, type Section } from './analyze';
import { FactBook, type Fact, type Point, type RedFlag } from './facts';
import { critiqueThesis, draftThesis, type LlmInput, type LlmThesis } from './llm';
import { fetchAmfiSchemes, fetchFundHistory, fetchIndustryPeers, fetchIpos, fetchPeHistory, fetchPriceHistory, fetchScreener, searchFunds, searchScreener, webResearch, type FundHistory, type IpoRow, type PriceHistory, type ScreenerData, type WebItem } from './sources';
import { checkText, verifyParagraph, verifyPoints } from './verify';
import { classifyFund } from '../insights/funds';

export const THESIS_DISCLAIMER = 'Research and education, not investment advice or a recommendation to buy, sell or hold. Banana is not a SEBI-registered investment adviser or research analyst. Past returns do not predict future returns; investments are subject to market risk.';
export const LEGAL_NOTE = 'Open legal question: whether a personalised, AI-written bull and bear case on a named security counts as "research" under the SEBI (Research Analysts) Regulations is not settled for Banana yet. Until it is, theses carry no rating, target or recommendation, and valuations and returns use prices at least 30 days old (SEBI circular of 8 May 2026 on price data for education).';
const VERSION = 'v2';
/** Sources change slowly (quarterly results, prices lagged 30 days), and the morning cron re-warms them. */
const SOURCE_TTL = 24 * HOUR;
/** A finished thesis is shared for a day; news in it is up to a day old. */
const THESIS_TTL = 24 * HOUR;

export interface Thesis {
  id: string; kind: Kind;
  instrument: Analysis['instrument'];
  title: string; summary: string; spoken_summary: string;
  fundamentals: Section[];
  bull_case: Point[]; bear_case: Point[]; risks: Point[]; red_flags: RedFlag[]; catalysts: Point[];
  scenarios: Omit<ScenarioSet, 'facts'> & { facts: string[] } | null;
  fit: { holds_already: boolean; weight_pct: number | null; risk_profile: string | null; points: Point[]; holdings_affected: string[] };
  facts: Fact[];
  verification: { checked: number; removed: number; model: string | null; critic: string | null; llm: boolean; issues?: string[]; dropped?: { text: string; reason: string }[]; notes?: string[] };
  price_data_as_of: string | null;
  disclaimer: string; legal_note: string;
  created_at: string; updated_at: string; cached: boolean; stage: 'data' | 'draft' | 'final';
  timings?: Record<string, number | null>;
  limited?: boolean;
}

/** What is shared across users (cached): everything but the portfolio fit. */
type InstrumentThesis = Omit<Thesis, 'id' | 'fit' | 'cached' | 'timings'> & { key: string; volatility_pct: number | null; fund_name?: string };

export type ThesisEvent =
  | { type: 'status'; stage: 'resolving' | 'sources' | 'writing' | 'reviewing' }
  | { type: 'draft'; thesis: Thesis }
  | { type: 'summary'; text: string }
  | { type: 'thesis'; thesis: Thesis };

export class NotFound extends Error {}

const today = () => new Date(Date.now() + 5.5 * HOUR * 1000).toISOString().slice(0, 10);
const timed = <T>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
const llmOn = (env: Env) => !!env.CHAT_API_KEY && env.THESIS_LLM !== 'off';

// ---------------------------------------------------------------- resolve
export type Resolved =
  | { kind: 'stock'; symbol: string; sc: ScreenerData }
  | { kind: 'fund'; code: string }
  | { kind: 'ipo'; name: string; ipo: IpoRow | null };

const FUNDISH = /\b(fund|index|etf|elss|flexi\s?cap|multi\s?cap|direct|regular|growth|idcw|bees|nifty\s?50|sensex|mutual)\b/i;
const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !['fund', 'the', 'plan', 'direct', 'regular', 'growth', 'option'].includes(t));

export function pickFund(q: string, list: { schemeCode: number; schemeName: string }[]): { schemeCode: number; schemeName: string } | null {
  const want = tokens(q), wantsRegular = /\bregular\b/i.test(q);
  let best: { s: number; f: (typeof list)[number] } | null = null;
  for (const f of list) {
    const n = f.schemeName.toLowerCase();
    let s = want.filter((t) => n.includes(t)).length * 10;
    s += /direct/.test(n) !== wantsRegular ? 4 : 0;
    s += /growth/.test(n) ? 3 : 0;
    s -= /idcw|dividend|bonus|segregated/.test(n) ? 5 : 0;
    if (!best || s > best.s) best = { s, f };
  }
  return best && best.s >= 10 ? best.f : null;
}

type Cache = <T>(key: string, ttlSec: number, load: () => Promise<T | null>) => Promise<T | null>;

export async function resolve(env: Env, query: string, kind: Kind | undefined, f: typeof fetch = fetch,
  cache: Cache = (k, t, l) => cached(env, k, t, l)): Promise<Resolved> {
  const q = query.trim();
  if (kind === 'ipo' || (!kind && /\bipo\b/i.test(q))) {
    const name = q.replace(/\bipo\b/i, '').trim();
    const list = await cache('ipos:nse', HOUR, () => fetchIpos(f)) ?? [];
    const t = tokens(name);
    const ipo = list.find((i) => t.length && t.every((x) => i.name.toLowerCase().includes(x))) ?? null;
    return { kind: 'ipo', name: ipo?.name ?? name, ipo };
  }
  if (kind === 'fund' || (!kind && (/^\d{5,7}$/.test(q) || FUNDISH.test(q)))) {
    if (/^\d{5,7}$/.test(q)) return { kind: 'fund', code: q };
    const list = await cache(`mfsearch:${q.toLowerCase()}`, 24 * HOUR, async () => { const r = await searchFunds(q, f); return r.length ? r : null; }) ?? [];
    const best = pickFund(q, list) ?? pickFund(q, await cache('amfi:schemes', 24 * HOUR, () => fetchAmfiSchemes(f)) ?? []);
    if (best) return { kind: 'fund', code: String(best.schemeCode) };
    if (kind === 'fund') throw new NotFound(`No mutual fund matches "${q}"`);
  }
  const loadScreener = (sym: string) => cache(`scr:${sym.toUpperCase()}`, SOURCE_TTL, () => fetchScreener(sym, f));
  if (/^[A-Za-z0-9&-]{2,20}$/.test(q)) {
    const sc = await loadScreener(q);
    if (sc) return { kind: 'stock', symbol: sc.symbol, sc };
  }
  const hits = await cache(`scrsearch:${q.toLowerCase()}`, 24 * HOUR, async () => { const r = await searchScreener(q, f); return r.length ? r : null; }) ?? [];
  for (const h of hits.slice(0, 2)) {
    const sc = await loadScreener(h.symbol);
    if (sc) return { kind: 'stock', symbol: sc.symbol, sc };
  }
  throw new NotFound(`Couldn't find a listed company, fund or IPO called "${q}"`);
}

// ---------------------------------------------------------------- sources → analysis
async function analyse(env: Env, r: Resolved, query: string, f: typeof fetch, lagDays: number, cache: Cache): Promise<{ a: Analysis; web: Promise<WebItem[]> }> {
  const day = today();
  const webFor = (name: string) => cache(`web:${name.toLowerCase()}`, 12 * HOUR, async () => {
    const w = await webResearch(env, `${name} India`, f);
    return w.length ? w : null;
  }).then((x) => x ?? []).catch(() => [] as WebItem[]);
  if (r.kind === 'stock') {
    const sc = r.sc;
    const yahoo = (sym: string, exchange: 'NSE' | 'BSE' = 'NSE') => cache<PriceHistory>(`px:${sym}:${exchange}`, SOURCE_TTL, () => fetchPriceHistory(sym, exchange, f));
    const web = webFor(sc.name);
    const [pe, peers, px] = await Promise.all([
      sc.company_id ? cache(`pe:${sc.company_id}:${sc.consolidated ? 'c' : 's'}`, SOURCE_TTL, () => fetchPeHistory(sc.company_id!, sc.consolidated, f)) : null,
      sc.industry.path ? cache(`peers:${sc.industry.path}`, 24 * HOUR, () => fetchIndustryPeers(sc.industry.path!, f)) : null,
      sc.nse_symbol ? yahoo(sc.nse_symbol) : sc.bse_symbol ? yahoo(sc.bse_symbol, 'BSE') : /^\d+$/.test(sc.symbol) ? null : yahoo(sc.symbol),
    ]);
    const peerPx: Record<string, PriceHistory | null> = {};
    if (peers && lagDays > 0) {
      await Promise.all(peersOf(sc, peers.peers).filter((p) => p.symbol && !/^\d+$/.test(p.symbol)).map(async (p) => {
        peerPx[p.symbol!] = await timed(yahoo(p.symbol!), 2000, null);
      }));
    }
    return { a: analyzeStock({ query, sc, pe, peers, peerPx, px, web: [], today: day, lagDays }), web };
  }
  if (r.kind === 'fund') {
    const mf = (code: string) => cache<FundHistory>(`mf:${code}`, SOURCE_TTL, () => fetchFundHistory(code, f));
    const fund = await mf(r.code);
    if (!fund) throw new NotFound(`No mutual fund with scheme code ${r.code}`);
    const info = classifyFund(String(fund.meta.scheme_name ?? ''), String(fund.meta.scheme_category ?? ''));
    const b = benchmarkFor(info);
    const bench = b && b.code !== r.code ? await mf(b.code) : null;
    const web = webFor(String(fund.meta.scheme_name ?? '').replace(/ - .*$/, ''));
    return { a: analyzeFund({ query, fund, bench, benchIndex: b?.index ?? null, web: [], today: day, lagDays }), web };
  }
  const web = webFor(`${r.name} IPO`);
  return { a: analyzeIpo({ query, ipo: r.ipo, web: await timed(web, 6000, []), today: day }), web };
}

// ---------------------------------------------------------------- assembling
const first = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const FLAG_WORDS = /surveillance|look-alike|not the same|different company|loss|debt|promoter|regular plan|sme|red flag|unlisted/i;

function templateSummary(a: Pick<Analysis, 'instrument' | 'bull' | 'bear' | 'red_flags' | 'kind' | 'limited'>) {
  const top = [...a.red_flags].sort((x, y) => rank(x.severity) - rank(y.severity))[0];
  const flag = top && top.severity !== 'info' ? `Red flag: ${top.text} ` : '';
  if (a.kind === 'ipo' && a.limited) return `${flag}${a.instrument.name}: there isn't enough sourced data on this issue yet to build a full thesis, so start with the offer document.`;
  const pro = a.bull[0] ? ` For it: ${first(a.bull[0].text)}` : '';
  const con = a.bear[0] ? ` Against it: ${first(a.bear[0].text)}` : '';
  return `${flag}${a.instrument.name}${a.instrument.category ? ` (${a.instrument.category})` : ''}.${pro}${con}`.trim();
}
const rank = (s: string) => (s === 'high' ? 0 : s === 'medium' ? 1 : 2);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Written figures as a voice says them: "P/E 15.2x" → "15.2 times earnings", "2026-11-01" → "November 2026", "₹70 Cr" → "70 crore rupees". */
export const speakable = (s: string) => s
  .replace(/\([^)]*\)/g, '')
  .replace(/\bP\/E (?:of )?(\d+(?:\.\d+)?)x/g, '$1 times earnings')
  .replace(/(\d+(?:\.\d+)?)x\b/g, '$1 times')
  .replace(/\b(\d{4})-(\d{2})-\d{2}\b/g, (_m, y, mo) => `${MONTHS[Number(mo) - 1]} ${y}`)
  .replace(/-?₹([\d,]+(?:\.\d+)?) Cr\b/g, '$1 crore rupees')
  .replace(/\s+([.,])/g, '$1').replace(/\s+/g, ' ').trim();

function spokenTemplate(a: Pick<Analysis, 'instrument' | 'red_flags'>, summaryBull?: Point, summaryBear?: Point) {
  const top = [...a.red_flags].sort((x, y) => rank(x.severity) - rank(y.severity))[0];
  const strip = speakable;
  const parts = [`Here's the research on ${a.instrument.name.replace(/ - (Direct|Regular) Plan.*$/i, '')}.`];
  if (top && top.severity !== 'info') parts.push(`Red flag: ${strip(top.text)}`);
  else {
    if (summaryBull) parts.push(`For it: ${first(strip(summaryBull.text))}`);
    if (summaryBear) parts.push(`Against it: ${first(strip(summaryBear.text))}`);
  }
  parts.push('The full thesis is on your Thesis screen.');
  let out = parts.join(' ');
  while (words(out) > 45 && parts.length > 2) { parts.splice(parts.length - 2, 1); out = parts.join(' '); }
  return out;
}

function dataOnly(a: Analysis, now: string): InstrumentThesis {
  return {
    key: a.key, kind: a.kind, instrument: a.instrument, title: `${a.instrument.name}: research thesis`,
    summary: templateSummary(a), spoken_summary: spokenTemplate(a, a.bull[0], a.bear[0]),
    fundamentals: a.fundamentals, bull_case: a.bull, bear_case: a.bear, risks: a.risks, red_flags: a.red_flags, catalysts: a.catalysts,
    scenarios: a.scenarios, facts: a.book.facts,
    verification: { checked: 0, removed: 0, model: null, critic: null, llm: false },
    price_data_as_of: a.price_data_as_of, disclaimer: THESIS_DISCLAIMER, legal_note: LEGAL_NOTE,
    created_at: now, updated_at: now, stage: 'data', volatility_pct: a.volatility_pct, limited: a.limited,
  };
}

/** Merge a model's thesis into the data-only one: only verified sentences get in; data-only points fill any gap. */
export function mergeLlm(base: InstrumentThesis, out: LlmThesis, meta: { model: string; critic: string | null; stage: 'draft' | 'final' }): InstrumentThesis {
  const facts = base.facts;
  let checked = 0, removed = 0;
  const dropped: { text: string; reason: string }[] = [];
  const lists = {} as Record<'bull_case' | 'bear_case' | 'risks' | 'catalysts', Point[]>;
  for (const k of ['bull_case', 'bear_case', 'risks', 'catalysts'] as const) {
    const v = verifyPoints(out[k], facts);
    checked += v.kept.length + v.removed.length; removed += v.removed.length; dropped.push(...v.removed);
    // Top up from the data-only points the model didn't cover (by the facts they cite), so a strict review
    // never leaves a side thinner than the data supports.
    const cited = new Set(v.kept.flatMap((p) => p.facts));
    const extra = base[k].filter((p) => p.facts.length && !p.facts.some((id) => cited.has(id)));
    lists[k] = [...v.kept, ...extra].slice(0, Math.max(5, v.kept.length));
  }
  const s = verifyParagraph(String(out.summary ?? ''), facts);
  checked += 1; removed += s.removed.length; dropped.push(...s.removed.map((text) => ({ text, reason: 'summary sentence failed verification' })));
  let summary = s.text || base.summary;
  const high = base.red_flags.find((f) => f.severity === 'high');
  if (high && !FLAG_WORDS.test(summary)) summary = `Red flag: ${high.text} ${summary}`;
  const sp = verifyParagraph(String(out.spoken_summary ?? ''), facts);
  let spoken = sp.text && words(sp.text) <= 48 ? sp.text : base.spoken_summary;
  if (high && !FLAG_WORDS.test(spoken)) spoken = base.spoken_summary;
  return {
    ...base, ...lists, summary, spoken_summary: spoken, stage: meta.stage, updated_at: new Date().toISOString(),
    verification: {
      checked, removed, model: meta.model, critic: meta.critic, llm: true,
      ...(out.issues?.length ? { issues: out.issues.slice(0, 10) } : {}), ...(dropped.length ? { dropped: dropped.slice(0, 10) } : {}),
    },
  };
}

const llmInput = (t: InstrumentThesis, a: Analysis | null, web: WebItem[]): LlmInput => ({
  kind: t.kind, instrument: t.instrument, about: a?.about ?? null, price_data_as_of: t.price_data_as_of, facts: withWeb(t.facts, web),
  candidate: { bull: t.bull_case, bear: t.bear_case, risks: t.risks, catalysts: t.catalysts }, red_flags: t.red_flags,
});

/** News from web research joins the facts (so points may cite it), numbered after the data facts. */
function withWeb(facts: Fact[], web: WebItem[]): Fact[] {
  if (!web.length || facts.some((f) => f.label.startsWith('News: '))) return facts;
  const book = new FactBook('N');
  for (const w of web.slice(0, 6)) book.add(`News: ${w.title}`, w.title, w.snippet ? `${w.title}: ${w.snippet}` : w.title, { name: w.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: w.url }, w.published);
  return [...facts, ...book.facts];
}

// ---------------------------------------------------------------- per user
interface UserData { holdings: FitHolding[]; goals: FitGoal[]; risk: string | null }
export async function userData(env: Env, userId: string): Promise<UserData> {
  const [h, g, p] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, symbol, asset_type, quantity, avg_cost_paise, last_price_paise, fund_category FROM holdings WHERE user_id = ?').bind(userId),
    env.DB.prepare(`SELECT name, target_date, target_paise, current_paise FROM goals WHERE user_id = ? AND status = 'active'`).bind(userId),
    env.DB.prepare('SELECT risk_profile FROM financial_profiles WHERE user_id = ?').bind(userId),
  ]);
  return { holdings: h.results as unknown as FitHolding[], goals: g.results as unknown as FitGoal[], risk: (p.results[0] as { risk_profile?: string } | undefined)?.risk_profile ?? null };
}

function withFit(t: InstrumentThesis, u: UserData, id: string, cachedHit: boolean): Thesis {
  const book = new FactBook('P');
  const fit = portfolioFit({ kind: t.kind, instrument: t.instrument, volatility_pct: t.volatility_pct, fund: t.kind === 'fund' ? classifyFund(t.instrument.name, t.instrument.sector ?? null) : undefined, scenarios: null },
    book, u.holdings, u.goals, u.risk, today());
  // The fit's risk line may cite the instrument's volatility fact.
  const vol = t.facts.find((f) => f.label.startsWith('Volatility'));
  for (const p of fit.points) if (vol && /swung about/.test(p.text) && !p.facts.includes(vol.id)) p.facts.push(vol.id);
  const scenarios = t.scenarios ? {
    ...t.scenarios,
    items: t.scenarios.items.map((s) => (fit.scenarioValue ? { ...s, value_rupees: Math.round(fit.scenarioValue * (1 + s.return_pct / 100)) } : s)),
  } : null;
  const { key: _k, volatility_pct: _v, fund_name: _n, ...rest } = t;
  const { scenarioValue: _s, ...fitOut } = fit;
  return { ...rest, id, scenarios, fit: fitOut, facts: [...t.facts, ...book.facts], cached: cachedHit };
}

async function save(env: Env, userId: string, t: Thesis, key: string): Promise<string> {
  const row = await env.DB.prepare(
    `INSERT INTO theses (id, user_id, kind, instrument_key, title, payload) VALUES (?,?,?,?,?,?)
     ON CONFLICT(user_id, instrument_key) DO UPDATE SET title = excluded.title, payload = excluded.payload, updated_at = datetime('now')
     RETURNING id`,
  ).bind(t.id, userId, t.kind, key, t.title, JSON.stringify(t)).first<{ id: string }>();
  const id = row?.id ?? t.id;
  // The stored copy carries its own id (a re-asked thesis keeps the id the user first got).
  if (id !== t.id) await env.DB.prepare('UPDATE theses SET payload = json_set(payload, \'$.id\', ?) WHERE id = ?').bind(id, id).run();
  return id;
}

/** One round trip for a repeat question: the query's alias joined to the cached thesis it points at. */
async function cachedByQuery(env: Env, alias: string): Promise<InstrumentThesis | null> {
  const r = await env.DB.prepare(
    `SELECT t.value FROM research_cache a JOIN research_cache t ON t.key = json_extract(a.value, '$')
     WHERE a.key = ? AND a.expires_at > datetime('now') AND t.expires_at > datetime('now')`,
  ).bind(alias).first<{ value: string }>().catch(() => null);
  if (!r) return null;
  const t = JSON.parse(r.value) as InstrumentThesis;
  return t.stage === 'final' ? t : null;
}

// ---------------------------------------------------------------- the pipeline
export interface BuildOpts {
  userId: string; query: string; kind?: Kind; refresh?: boolean;
  emit?: (e: ThesisEvent) => void;
  fetch?: typeof fetch;
  /** Stop waiting after this long and return the best verified thesis so far; the rest finishes in the background. */
  deadlineMs?: number;
  waitUntil?: (p: Promise<unknown>) => void;
  /** Skip the critique (still verified); for the fastest answer, e.g. on a call. */
  skipCritique?: boolean;
}

export async function buildThesis(env: Env, o: BuildOpts): Promise<Thesis> {
  const t0 = Date.now();
  const f = o.fetch ?? fetch;
  const emit = o.emit ?? (() => {});
  const timings: Record<string, number | null> = {};
  const mark = (k: string) => { if (timings[k] === undefined) timings[k] = Date.now() - t0; };
  const lagDays = Number(env.THESIS_PRICE_LAG_DAYS ?? 30);
  const alias = `q:${VERSION}:${o.kind ?? ''}:${o.query.trim().toLowerCase()}:lag${lagDays}`;
  const userP = userData(env, o.userId);
  const newIdFor = () => newId('ths');
  const fromCache = async (hit: InstrumentThesis) => {
    const t = withFit(hit, await userP, newIdFor(), true);
    t.id = await save(env, o.userId, t, hit.key);
    mark('first_words_ms'); mark('total_ms');
    t.timings = timings;
    emit({ type: 'thesis', thesis: t });
    return t;
  };
  if (!o.refresh) {
    const hit = await cachedByQuery(env, alias);
    mark('alias_ms');
    if (hit) return fromCache(hit);
  }
  emit({ type: 'status', stage: 'resolving' });
  // A ticker-like query: start on its price history while Screener resolves it.
  const memo = new Map<string, Promise<unknown>>();
  const c: Cache = (key, ttl, load) => {
    if (!memo.has(key)) memo.set(key, cached(env, key, ttl, load));
    return memo.get(key) as Promise<never>;
  };
  if (/^[A-Za-z][A-Za-z0-9&-]{1,19}$/.test(o.query.trim()) && o.kind !== 'fund' && o.kind !== 'ipo')
    void c(`px:${o.query.trim().toUpperCase()}:NSE`, SOURCE_TTL, () => fetchPriceHistory(o.query.trim(), 'NSE', f)).catch(() => null);
  const [r, user] = await Promise.all([resolve(env, o.query, o.kind, f, c), userP]);
  mark('resolved_ms');
  const keyOf = (x: Resolved) => (x.kind === 'stock' ? `stock:${x.symbol.toUpperCase()}` : x.kind === 'fund' ? `fund:${x.code}` : `ipo:${x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`);
  const cacheKey = `thesis:${VERSION}:${keyOf(r)}:lag${lagDays}`;
  await put(env, alias, cacheKey, THESIS_TTL);

  if (!o.refresh) {
    const hit = await cached<InstrumentThesis>(env, cacheKey, THESIS_TTL, async () => null);
    if (hit && hit.stage === 'final') return fromCache(hit);
  }

  emit({ type: 'status', stage: 'sources' });
  const { a, web } = await analyse(env, r, o.query, f, lagDays, c);
  mark('sources_ms');
  const base = dataOnly(a, new Date().toISOString());
  let best = withFit(base, user, newIdFor(), false);
  best.id = await save(env, o.userId, best, base.key);
  const id = best.id;
  mark('first_words_ms');
  best.timings = { ...timings };
  emit({ type: 'draft', thesis: best });

  const finish = async (inst: InstrumentThesis) => {
    const t = withFit(inst, user, id, false);
    if (inst.stage === 'final') await put(env, cacheKey, inst, THESIS_TTL);
    await save(env, o.userId, t, inst.key);
    return t;
  };

  if (!llmOn(env)) {
    const t = await finish({ ...base, stage: 'final' });
    mark('total_ms'); t.timings = timings;
    emit({ type: 'thesis', thesis: t });
    return t;
  }

  const pipeline = (async () => {
    emit({ type: 'status', stage: 'writing' });
    const webItems = await timed(web, 3000, []);
    const input = llmInput(base, a, webItems);
    const inputBase: InstrumentThesis = { ...base, facts: input.facts };
    let draftOut: LlmThesis | null = null, draftModel = '';
    const notes: string[] = [];
    try {
      const d = await draftThesis(env, input, {
        fetch: f,
        onSentence: (s) => {
          if (!checkText(s, input.facts).ok) return;
          mark('llm_first_sentence_ms');
          emit({ type: 'summary', text: s });
        },
      });
      draftOut = d.out; draftModel = d.model; timings.llm_first_token_ms = d.first_token_ms; timings.draft_ms = d.ms;
      if (!d.out) notes.push(`draft unparsed: ${d.note}`);
    } catch (e) { console.error('thesis draft failed', e); notes.push(`draft failed: ${String((e as Error).message).slice(0, 200)}`); }
    let current: InstrumentThesis = draftOut ? mergeLlm(inputBase, draftOut, { model: draftModel, critic: null, stage: 'draft' }) : { ...inputBase };
    best = withFit(current, user, id, false); best.timings = { ...timings };
    if (draftOut && !o.skipCritique) {
      emit({ type: 'status', stage: 'reviewing' });
      try {
        const c = await critiqueThesis(env, input, draftOut, { fetch: f });
        timings.critique_ms = c.ms;
        if (c.out) current = mergeLlm(inputBase, c.out, { model: draftModel, critic: c.model, stage: 'final' });
        else notes.push(`critique unparsed: ${c.note}`);
      } catch (e) { console.error('thesis critique failed', e); notes.push(`critique failed: ${String((e as Error).message).slice(0, 200)}`); }
    }
    current = { ...current, stage: 'final', ...(notes.length ? { verification: { ...current.verification, notes } } : {}) };
    const t = await finish(current);
    mark('total_ms'); t.timings = { ...timings };
    emit({ type: 'thesis', thesis: t });
    return t;
  })();

  if (!o.deadlineMs) return pipeline;
  const left = Math.max(0, o.deadlineMs - (Date.now() - t0));
  const out = await Promise.race([pipeline, new Promise<null>((res) => setTimeout(() => res(null), left))]);
  if (out) return out;
  o.waitUntil?.(pipeline.catch((e) => console.error('thesis background', e)));
  return { ...best, timings: { ...timings, deadline_hit_ms: Date.now() - t0 } };
}

// ---------------------------------------------------------------- pre-warming
/** Fetches (and caches) every source for an instrument, with no model call: the next thesis on it starts warm. */
export async function warmSources(env: Env, query: string, kind?: Kind, f: typeof fetch = fetch) {
  const lagDays = Number(env.THESIS_PRICE_LAG_DAYS ?? 30);
  const cache: Cache = (k, t, l) => cached(env, k, t, l);
  const r = await resolve(env, query, kind, f, cache);
  const { web } = await analyse(env, r, query, f, lagDays, cache);
  await timed(web, 10_000, []);
  return r.kind === 'stock' ? r.symbol : r.kind === 'fund' ? r.code : r.name;
}

// ---------------------------------------------------------------- reading saved theses
export async function listTheses(env: Env, userId: string) {
  const { results } = await env.DB.prepare('SELECT id, kind, title, payload, updated_at FROM theses WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50')
    .bind(userId).all<{ id: string; kind: Kind; title: string; payload: string; updated_at: string }>();
  return results.map((r) => {
    const t = JSON.parse(r.payload) as Thesis;
    return { id: r.id, kind: r.kind, instrument: t.instrument, title: r.title, summary: t.summary, updated_at: r.updated_at, red_flags: t.red_flags.length, holds_already: t.fit.holds_already, stage: t.stage };
  });
}

export async function getThesis(env: Env, userId: string, id: string): Promise<Thesis | null> {
  const r = await env.DB.prepare('SELECT payload FROM theses WHERE id = ? AND user_id = ?').bind(id, userId).first<{ payload: string }>();
  return r ? (JSON.parse(r.payload) as Thesis) : null;
}

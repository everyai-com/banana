/**
 * Portfolio-level thesis: why the user holds each holding (in their own words), whether anything has drifted since
 * they wrote it, and when it's due for a review. Drift compares today with a snapshot taken when the reason was written:
 * the holding's price and weight (the user's own money, at today's prices) and, for stocks with research on file,
 * return on equity and profit growth. Nothing here says what to do about drift; it says what changed.
 */
import type { Env } from '../types';
import { FLAGGED } from '../agent/policy';
import { peek } from './cache';
import { FactBook, inr, pct, pp, round, type Fact, type Point } from './facts';
import { lookalikeOf } from './analyze';
import type { ScreenerData } from './sources';
import { THESIS_DISCLAIMER } from './engine';

export const DEFAULT_REVIEW_DAYS: Record<string, number> = { equity: 90, mutual_fund: 180, etf: 180 };
const reviewDays = (assetType: string) => DEFAULT_REVIEW_DAYS[assetType] ?? 365;
const PORTFOLIO = { name: 'Your portfolio in Banana', url: '/#/portfolio' };
const YOUR_NOTE = { name: 'Your reason for holding, saved in Banana', url: '/#/thesis' };

interface Row {
  id: string; name: string; symbol: string | null; asset_type: string; quantity: number; avg_cost_paise: number; last_price_paise: number | null;
  reason: string | null; review_every_days: number | null; snapshot: string | null; written_at: string | null; reviewed_at: string | null; next_review_at: string | null;
}
interface Snapshot { price_paise?: number | null; weight_pct?: number; roe?: number | null; profit_growth_3y?: number | null; date?: string }

export interface HoldingThesis {
  holding_id: string; name: string; symbol: string | null; asset_type: string; weight_pct: number;
  reason: string | null; written_at: string | null; reviewed_at: string | null; review_every_days: number; next_review_at: string | null; review_due: boolean;
  drift: { status: 'no_thesis' | 'on_track' | 'drifting' | 'review_due'; signals: Point[] };
}

const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 86400_000).toISOString().slice(0, 10);
const valueOf = (r: Pick<Row, 'quantity' | 'last_price_paise' | 'avg_cost_paise'>) => r.quantity * (r.last_price_paise ?? r.avg_cost_paise);

async function rows(env: Env, userId: string): Promise<Row[]> {
  const { results } = await env.DB.prepare(
    `SELECT h.id, h.name, h.symbol, h.asset_type, h.quantity, h.avg_cost_paise, h.last_price_paise,
            t.reason, t.review_every_days, t.snapshot, t.written_at, t.reviewed_at, t.next_review_at
     FROM holdings h LEFT JOIN holding_theses t ON t.holding_id = h.id WHERE h.user_id = ? ORDER BY h.name`,
  ).bind(userId).all<Row>();
  return results;
}

async function research(env: Env, symbol: string | null): Promise<ScreenerData | null> {
  if (!symbol || /^\d{5,7}$/.test(symbol)) return null;
  return (await peek<ScreenerData>(env, `scr:${symbol.toUpperCase()}`))?.value ?? null;
}

export async function portfolioThesis(env: Env, userId: string) {
  const list = await rows(env, userId);
  const total = list.reduce((t, r) => t + valueOf(r), 0);
  const book = new FactBook('H');
  const today = istToday();
  const holdings: HoldingThesis[] = [];
  for (const r of list) {
    const weight = total ? round((valueOf(r) / total) * 100, 1) : 0;
    const signals: Point[] = [];
    const sym = (r.symbol ?? '').toUpperCase();
    if (FLAGGED.has(sym)) {
      const f = book.add(`${r.name}: exchange surveillance or SEBI order`, 'flagged', 'Under surveillance', { name: 'Banana surveillance list (NSE/BSE GSM/ASM, SEBI orders)', url: 'https://www.nseindia.com/reports/asm' });
      signals.push({ text: `${r.name} is now under exchange surveillance or a SEBI order: a red flag.`, facts: [f] });
    }
    const look = r.asset_type === 'equity' ? lookalikeOf('', r.name, r.symbol) : undefined;
    if (look) signals.push({ text: `Look-alike name: ${look.note}`, facts: [book.add(`${r.name}: look-alike name`, look.note, look.note, { name: 'Banana look-alike list', url: 'https://www.bseindia.com/corporates/List_Scrips.html' })] });
    if (!r.reason) {
      holdings.push({
        holding_id: r.id, name: r.name, symbol: r.symbol, asset_type: r.asset_type, weight_pct: weight, reason: null, written_at: null, reviewed_at: null,
        review_every_days: reviewDays(r.asset_type), next_review_at: null, review_due: false,
        drift: { status: 'no_thesis', signals: [{ text: 'No reason written yet. A sentence on why you hold it makes it easy to tell later whether that still holds.', facts: [] }, ...signals] },
      });
      continue;
    }
    const snap = JSON.parse(r.snapshot || '{}') as Snapshot;
    const since = r.reviewed_at ?? r.written_at ?? today;
    const fWrote = book.add(`${r.name}: reason written or last reviewed`, since.slice(0, 10), since.slice(0, 10), YOUR_NOTE, since.slice(0, 10));
    let drifting = signals.length > 0;
    if (snap.price_paise && r.last_price_paise) {
      const chg = (r.last_price_paise / snap.price_paise - 1) * 100;
      if (chg >= 25 || chg <= -20) {
        drifting = true;
        const f0 = book.add(`${r.name}: price when you wrote your reason`, snap.price_paise / 100, inr(snap.price_paise / 100, 2), YOUR_NOTE, snap.date ?? since.slice(0, 10));
        const f1 = book.add(`${r.name}: price now`, r.last_price_paise / 100, inr(r.last_price_paise / 100, 2), PORTFOLIO, today);
        const fc = book.add(`${r.name}: price change since then`, round(chg, 0), pct(chg, 0), PORTFOLIO, today);
        signals.push({ text: `${r.name} is ${chg > 0 ? 'up' : 'down'} ${pct(Math.abs(chg), 0)} since ${since.slice(0, 10)}. Does your reason still hold at this price?`, facts: [fWrote, f0, f1, fc] });
      }
    }
    if (snap.weight_pct !== undefined && Math.abs(weight - snap.weight_pct) >= 5) {
      drifting = true;
      const f0 = book.add(`${r.name}: share of portfolio then`, snap.weight_pct, pct(snap.weight_pct), YOUR_NOTE, snap.date ?? since.slice(0, 10));
      const f1 = book.add(`${r.name}: share of portfolio now`, weight, pct(weight), PORTFOLIO, today);
      signals.push({ text: `It has gone from ${pct(snap.weight_pct)} to ${pct(weight)} of your portfolio (${pp(weight - snap.weight_pct)}).`, facts: [f0, f1] });
    }
    const sc = r.asset_type === 'equity' ? await research(env, r.symbol) : null;
    if (sc) {
      const roe = sc.ratios['ROE']?.[0] ?? null;
      if (snap.roe != null && roe != null && snap.roe - roe >= 5) {
        drifting = true;
        const src = { name: `Screener.in: ${sc.name}`, url: sc.url };
        signals.push({ text: `Return on equity has slipped from ${pct(snap.roe)} to ${pct(roe)} since you wrote your reason.`, facts: [book.add(`${r.name}: ROE then`, snap.roe, pct(snap.roe), YOUR_NOTE, snap.date ?? null), book.add(`${r.name}: ROE now`, roe, pct(roe), src, today)] });
      }
      const g3 = sc.ranges['Compounded Profit Growth']?.['3 Years'] ?? null;
      if (snap.profit_growth_3y != null && g3 != null && snap.profit_growth_3y - g3 >= 8) {
        drifting = true;
        const src = { name: `Screener.in: ${sc.name}`, url: sc.url };
        signals.push({ text: `3-year profit growth has slowed from ${pct(snap.profit_growth_3y, 0)} to ${pct(g3, 0)}.`, facts: [book.add(`${r.name}: 3-year profit growth then`, snap.profit_growth_3y, pct(snap.profit_growth_3y, 0), YOUR_NOTE, snap.date ?? null), book.add(`${r.name}: 3-year profit growth now`, g3, pct(g3, 0), src, today)] });
      }
    }
    const due = !!r.next_review_at && r.next_review_at <= today;
    if (due) signals.push({ text: `Review due: you planned to look at this again by ${r.next_review_at}.`, facts: [book.add(`${r.name}: next review date`, r.next_review_at!, r.next_review_at!, YOUR_NOTE, null)] });
    holdings.push({
      holding_id: r.id, name: r.name, symbol: r.symbol, asset_type: r.asset_type, weight_pct: weight, reason: r.reason,
      written_at: r.written_at, reviewed_at: r.reviewed_at, review_every_days: r.review_every_days ?? reviewDays(r.asset_type), next_review_at: r.next_review_at, review_due: due,
      drift: { status: drifting ? 'drifting' : due ? 'review_due' : 'on_track', signals },
    });
  }
  const order = { drifting: 0, review_due: 1, no_thesis: 2, on_track: 3 } as const;
  holdings.sort((a, b) => order[a.drift.status] - order[b.drift.status] || b.weight_pct - a.weight_pct);
  return {
    holdings,
    summary: {
      total: holdings.length, with_thesis: holdings.filter((h) => h.reason).length,
      drifting: holdings.filter((h) => h.drift.status === 'drifting').length, review_due: holdings.filter((h) => h.review_due).length,
    },
    facts: book.facts as Fact[],
    disclaimer: THESIS_DISCLAIMER,
  };
}

/** Saves (or replaces) why the user holds something, with a snapshot of today's numbers for later drift checks. */
export async function writeHoldingThesis(env: Env, userId: string, holdingId: string, reason: string, days?: number) {
  const list = await rows(env, userId);
  const h = list.find((r) => r.id === holdingId);
  if (!h) return null;
  const total = list.reduce((t, r) => t + valueOf(r), 0);
  const sc = h.asset_type === 'equity' ? await research(env, h.symbol) : null;
  const today = istToday();
  const snapshot: Snapshot = {
    price_paise: h.last_price_paise, weight_pct: total ? round((valueOf(h) / total) * 100, 1) : 0, date: today,
    roe: sc?.ratios['ROE']?.[0] ?? null, profit_growth_3y: sc?.ranges['Compounded Profit Growth']?.['3 Years'] ?? null,
  };
  const every = days ?? h.review_every_days ?? reviewDays(h.asset_type);
  await env.DB.prepare(
    `INSERT INTO holding_theses (holding_id, user_id, reason, review_every_days, snapshot, written_at, reviewed_at, next_review_at)
     VALUES (?,?,?,?,?, datetime('now'), NULL, ?)
     ON CONFLICT(holding_id) DO UPDATE SET reason = excluded.reason, review_every_days = excluded.review_every_days, snapshot = excluded.snapshot,
       written_at = excluded.written_at, reviewed_at = NULL, next_review_at = excluded.next_review_at`,
  ).bind(holdingId, userId, reason, every, JSON.stringify(snapshot), addDays(today, every)).run();
  return (await portfolioThesis(env, userId)).holdings.find((x) => x.holding_id === holdingId)!;
}

/** "Reviewed, still holds": a fresh snapshot and the next review date. */
export async function markReviewed(env: Env, userId: string, holdingId: string) {
  const r = await env.DB.prepare('SELECT reason, review_every_days FROM holding_theses WHERE holding_id = ? AND user_id = ?').bind(holdingId, userId)
    .first<{ reason: string; review_every_days: number }>();
  if (!r) return null;
  await writeHoldingThesis(env, userId, holdingId, r.reason, r.review_every_days);
  await env.DB.prepare(`UPDATE holding_theses SET reviewed_at = datetime('now') WHERE holding_id = ?`).bind(holdingId).run();
  return (await portfolioThesis(env, userId)).holdings.find((x) => x.holding_id === holdingId)!;
}

export async function deleteHoldingThesis(env: Env, userId: string, holdingId: string) {
  const r = await env.DB.prepare('DELETE FROM holding_theses WHERE holding_id = ? AND user_id = ?').bind(holdingId, userId).run();
  return (r.meta as { changes?: number }).changes ?? 0;
}

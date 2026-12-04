/**
 * Moments worth a nudge, from one user's data. Pure functions: the engine gathers the snapshot, this decides.
 * Every figure a nudge may quote goes into `facts`, in rupees and rounded, so the writer never does arithmetic
 * and the check can match each number in the text against them.
 */
import { evaluate, istDate, ruleSchema } from '../alerts/rules';
import { projectGoal, type GoalRow } from '../insights/goals';
import type { TaxView } from '../insights/tax';

export const KINDS = ['market_fall', 'holding_move', 'goal_off_track', 'sip_day', 'salary_day', 'tax_harvest', 'ipo_open'] as const;
export type Kind = (typeof KINDS)[number];

/**
 * morning (8:00 IST): calendar moments (SIP, salary), so a reminder lands before the money moves.
 * market (every 15 minutes, 9:45 to 15:30 IST): a dip or a big move, while it's happening.
 * close (15:45 IST, weekdays): the same with closing prices, then slower ones (goal, tax window, IPO).
 */
export type Phase = 'morning' | 'market' | 'close';
export const PHASE_KINDS: Record<Phase, Kind[]> = {
  morning: ['sip_day', 'salary_day'],
  market: ['market_fall', 'holding_move'],
  close: ['market_fall', 'holding_move', 'goal_off_track', 'tax_harvest', 'ipo_open'],
};
/** Highest first: when several moments land the same day, only the top one is sent. */
export const PRIORITY: Kind[] = ['market_fall', 'holding_move', 'sip_day', 'salary_day', 'goal_off_track', 'tax_harvest', 'ipo_open'];
/** Days before the same thing (kind + ref) may be nudged again. */
export const COOLDOWN_DAYS: Record<Kind, number> = {
  market_fall: 1, holding_move: 3, sip_day: 20, salary_day: 20, goal_off_track: 30, tax_harvest: 30, ipo_open: 365,
};

export interface Moment { kind: Kind; ref: string; facts: Record<string, unknown> }

export interface SnapHolding {
  name: string; asset_type: string; symbol: string | null; quantity: number; avg_cost_paise: number;
  last_price_paise: number | null; prev_price_paise: number | null; price_date: string | null;
}
export interface IndexQuote { symbol: string; price_paise: number; prev_close_paise: number | null }
export interface Ipo { name: string; symbol: string; series?: string; open: string; close: string; price_band?: string; status?: string }
export interface Snapshot {
  holdings: SnapHolding[];
  goals: GoalRow[];
  /** alerts.rule JSON of the user's active alerts (SIP and salary days come from these). */
  rules: string[];
  indices: IndexQuote[];
  tax?: TaxView | null;
  ipos?: Ipo[];
}

/** Thresholds, in one place so tests and evals can read them. */
export const T = {
  marketFallPct: 1.5,      // Nifty 50 (or Sensex) down at least this much
  portfolioFallPct: 0.5,   // and their stocks down at least this much
  holdingMovePct: 5,       // a stock/ETF they hold moves this much either way
  holdingMinRupees: 2000,  // and the position is worth at least this
  goalGapPct: 5,           // projected shortfall at least this share of the target
  goalMinMonths: 6,
  taxGainRoomRupees: 10_000,
  taxLossEffectRupees: 1_000,
};

const r0 = (paise: number) => Math.round(paise / 100);
const pct1 = (a: number, b: number) => Math.round(((a - b) / b) * 1000) / 10;
const INDEX_NAME: Record<string, string> = { NIFTY50: 'Nifty 50', SENSEX: 'Sensex' };

/** Stocks/ETFs priced today (IST) with a previous close: the only moves that are "today". */
function todaysMovers(holdings: SnapHolding[], today: string) {
  return holdings
    .filter((h) => (h.asset_type === 'equity' || h.asset_type === 'etf') && h.price_date === today && h.last_price_paise && h.prev_price_paise)
    .map((h) => ({
      name: h.name, symbol: h.symbol,
      change_rupees: r0(h.quantity * (h.last_price_paise! - h.prev_price_paise!)),
      change_pct: pct1(h.last_price_paise!, h.prev_price_paise!),
      value_rupees: r0(h.quantity * h.last_price_paise!),
      prev_value_rupees: r0(h.quantity * h.prev_price_paise!),
    }));
}

export function detect(s: Snapshot, now: Date, phase: Phase): Moment[] {
  const t = istDate(now);
  const today = t.iso;
  const want = new Set(PHASE_KINDS[phase]);
  const out: Moment[] = [];
  const movers = todaysMovers(s.holdings, today);

  if (want.has('market_fall')) {
    const idx = ['NIFTY50', 'SENSEX'].map((sym) => s.indices.find((i) => i.symbol === sym)).find((i) => i?.prev_close_paise);
    const idxPct = idx ? pct1(idx.price_paise, idx.prev_close_paise!) : 0;
    const change = movers.reduce((a, m) => a + m.change_rupees, 0);
    const prev = movers.reduce((a, m) => a + m.prev_value_rupees, 0);
    const pfPct = prev ? Math.round((change / prev) * 1000) / 10 : 0;
    if (idx && idxPct <= -T.marketFallPct && change < 0 && pfPct <= -T.portfolioFallPct) {
      const worst = [...movers].sort((a, b) => a.change_rupees - b.change_rupees)[0];
      out.push({ kind: 'market_fall', ref: today, facts: {
        index: INDEX_NAME[idx.symbol] ?? idx.symbol, index_change_pct: idxPct,
        stocks_change_rupees: change, stocks_change_pct: pfPct, stocks_value_rupees: movers.reduce((a, m) => a + m.value_rupees, 0),
        biggest_faller: worst && { name: worst.name, symbol: worst.symbol, change_rupees: worst.change_rupees, change_pct: worst.change_pct },
      } });
    }
  }

  if (want.has('holding_move')) {
    const big = movers.filter((m) => Math.abs(m.change_pct) >= T.holdingMovePct && m.value_rupees >= T.holdingMinRupees)
      .sort((a, b) => Math.abs(b.change_rupees) - Math.abs(a.change_rupees))[0];
    if (big) out.push({ kind: 'holding_move', ref: big.symbol ?? big.name, facts: {
      name: big.name, symbol: big.symbol, direction: big.change_pct > 0 ? 'up' : 'down',
      change_pct: big.change_pct, change_rupees: big.change_rupees, value_rupees: big.value_rupees,
    } });
  }

  // SIP and salary days come from the user's own alert rules (the only place we know the day).
  for (const raw of s.rules) {
    let rule;
    try { rule = ruleSchema.safeParse(JSON.parse(raw)); } catch { continue; }
    if (!rule.success) continue;
    const r = rule.data;
    const sip = (s.goals.reduce((a, g) => a + (g.status === 'active' || !g.status ? g.monthly_sip_paise : 0), 0));
    if (r.type === 'sip' && want.has('sip_day') && evaluate(r, now)) {
      out.push({ kind: 'sip_day', ref: `${t.y}-${t.m + 1}`, facts: { sip_day_of_month: r.day, days_away: r.days_before, monthly_sip_rupees: r0(sip) || null } });
    }
    if (r.type === 'salary_day' && want.has('salary_day') && evaluate(r, now))
      out.push({ kind: 'salary_day', ref: `${t.y}-${t.m + 1}`, facts: { monthly_sip_rupees: r0(sip) || null, goals: s.goals.length } });
  }

  if (want.has('goal_off_track')) {
    const off = s.goals.filter((g) => !g.status || g.status === 'active').map((g) => projectGoal(g, { now }))
      .filter((p): p is Extract<typeof p, { on_track: boolean }> => 'on_track' in p)
      .filter((p) => !p.on_track && p.months_left >= T.goalMinMonths && p.target_rupees > 0 && (p.gap_rupees / p.target_rupees) * 100 >= T.goalGapPct)
      .sort((a, b) => b.gap_rupees / b.target_rupees - a.gap_rupees / a.target_rupees)[0];
    if (off) out.push({ kind: 'goal_off_track', ref: off.id ?? off.name, facts: {
      goal: off.name, target_rupees: off.target_rupees, target_date: off.target_date, projected_rupees: off.projected_rupees,
      gap_rupees: off.gap_rupees, monthly_sip_rupees: off.monthly_sip_rupees, required_sip_rupees: off.required_sip_rupees,
      assumed_return_pct: off.assumed_return_pct, step_up_pct: off.step_up_pct,
    } });
  }

  // Tax-harvest window: January to March, the last quarter of the financial year.
  if (want.has('tax_harvest') && s.tax && t.m <= 2) {
    const g = s.tax.harvesting.gains, l = s.tax.harvesting.losses;
    const fyEnd = Date.UTC(t.y, 2, 31), daysLeft = Math.round((fyEnd - Date.UTC(t.y, t.m, t.day)) / 864e5);
    if (g.room_rupees >= T.taxGainRoomRupees || l.could_reduce_tax_so_far_by_rupees >= T.taxLossEffectRupees)
      out.push({ kind: 'tax_harvest', ref: s.tax.financial_year, facts: {
        financial_year: s.tax.financial_year, fy_ends: `${t.y}-03-31`, days_to_fy_end: daysLeft,
        exemption_left_rupees: s.tax.ltcg_exemption.remaining_rupees, long_term_gain_room_rupees: g.room_rupees,
        loss_offset_could_save_rupees: l.could_reduce_tax_so_far_by_rupees,
      } });
  }

  // A mainboard IPO opening today, for people who already hold stocks. Education only: how IPOs work, never "apply".
  if (want.has('ipo_open') && s.holdings.some((h) => h.asset_type === 'equity')) {
    const ipo = (s.ipos ?? []).find((i) => (!i.series || i.series === 'EQ') && ipoDate(i.open) === today);
    if (ipo) out.push({ kind: 'ipo_open', ref: ipo.symbol, facts: { name: ipo.name, symbol: ipo.symbol, opens: ipoDate(ipo.open), closes: ipoDate(ipo.close), price_band: ipo.price_band ?? null } });
  }

  return out.sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind));
}

const MON: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
/** NSE writes "05-Dec-2026"; accept ISO too. */
export function ipoDate(s: string | undefined): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s.trim());
  return m && MON[m[2].toLowerCase()] ? `${m[3]}-${MON[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}` : null;
}

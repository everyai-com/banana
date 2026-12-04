/**
 * Capital-gains view: realised gains this financial year (FIFO over recorded transactions), unrealised short/long-term
 * gains on what's still held, and harvesting room. Rules as in force for transfers from 23 July 2024 (Finance Act 2024):
 * listed equity and equity funds are long-term after 12 months, LTCG 12.5% above ₹1.25 lakh a year, STCG 20%;
 * debt funds bought from 1 April 2023 are taxed at slab whatever the holding period. An estimate for education.
 */
import { classifyFund } from './funds';

export const LTCG_EXEMPTION = 125000;
export const STCG_RATE = 20;
export const LTCG_RATE = 12.5;

export interface TxnRow { asset_type: string; symbol: string | null; txn_date: string; kind: 'buy' | 'sell'; units: number; price_paise: number }
export interface TaxHolding {
  asset_type: string; symbol: string | null; name: string; quantity: number; avg_cost_paise: number; last_price_paise: number | null;
  fund_category?: string | null; acquired_at?: string | null; created_at?: string | null;
}

type TaxClass = 'equity' | 'debt' | 'other';
/** Interest-bearing or exempt products: FD interest is income at slab, PPF/EPF are exempt, NPS has its own rules. Not capital gains. */
export const NOT_CAPITAL_GAINS = new Set(['fd', 'ppf', 'epf', 'nps', 'cash']);
export function taxClass(h: { asset_type: string; name: string; fund_category?: string | null }): TaxClass {
  if (h.asset_type === 'equity') return 'equity';
  if (h.asset_type === 'mutual_fund' || h.asset_type === 'etf') {
    const k = classifyFund(h.name, h.fund_category, h.asset_type).kind;
    if (['debt', 'liquid', 'conservative_hybrid'].includes(k)) return 'debt';
    if (['gold', 'international'].includes(k)) return 'other';
    return 'equity';
  }
  return 'other';
}

/** Financial year label for a date, e.g. 2026-12-05 → "2026-27". */
export function financialYear(date: string) {
  const [y, m] = date.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return { label: `${start}-${String((start + 1) % 100).padStart(2, '0')}`, start: `${start}-04-01`, end: `${start + 1}-03-31` };
}

const addMonths = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
/** Months held before a gain counts as long-term, or null when it is always taxed at slab. */
function longTermAfter(cls: TaxClass, assetType: string, acquired: string): number | null {
  if (cls === 'equity') return 12;
  if (cls === 'debt') return acquired >= '2023-04-01' ? null : 24;
  return assetType === 'etf' ? 12 : 24;
}
const isLong = (cls: TaxClass, assetType: string, acquired: string, on: string) => {
  const m = longTermAfter(cls, assetType, acquired);
  return m != null && addMonths(acquired, m) < on;
};

interface Lot { acquired: string; units: number; cost: number; estimated: boolean }
const rupees = (paise: number) => Math.round(paise / 100);

export function taxView(holdings: TaxHolding[], txns: TxnRow[], today: string) {
  const fy = financialYear(today);
  const key = (a: string, s: string | null) => `${a}|${s ?? ''}`;
  const byKey = new Map<string, TxnRow[]>();
  for (const t of txns) { const k = key(t.asset_type, t.symbol); byKey.set(k, [...(byKey.get(k) ?? []), t]); }
  const names = new Map(holdings.map((h) => [key(h.asset_type, h.symbol), h]));

  const realised: { name: string; class: TaxClass; term: 'short' | 'long' | 'slab'; sold_on: string; gain_rupees: number }[] = [];
  const lotsByKey = new Map<string, Lot[]>();
  for (const [k, list] of byKey) {
    const h = names.get(k);
    const meta = { asset_type: list[0].asset_type, name: h?.name ?? list[0].symbol ?? 'Unknown', fund_category: h?.fund_category };
    const cls = taxClass(meta);
    const lots: Lot[] = [];
    for (const t of [...list].sort((a, b) => a.txn_date.localeCompare(b.txn_date) || (a.kind === 'buy' ? -1 : 1))) {
      if (t.kind === 'buy') { lots.push({ acquired: t.txn_date, units: t.units, cost: t.price_paise, estimated: false }); continue; }
      let left = t.units;
      while (left > 1e-9 && lots.length) {
        const lot = lots[0], u = Math.min(left, lot.units);
        if (t.txn_date >= fy.start && t.txn_date <= fy.end) {
          const term = longTermAfter(cls, meta.asset_type, lot.acquired) == null ? 'slab' : isLong(cls, meta.asset_type, lot.acquired, t.txn_date) ? 'long' : 'short';
          realised.push({ name: meta.name, class: cls, term, sold_on: t.txn_date, gain_rupees: rupees(u * (t.price_paise - lot.cost)) });
        }
        lot.units -= u; left -= u;
        if (lot.units <= 1e-9) lots.shift();
      }
    }
    lotsByKey.set(k, lots);
  }

  const unrealised = holdings.filter((h) => h.quantity > 0 && !NOT_CAPITAL_GAINS.has(h.asset_type)).map((h) => {
    const k = key(h.asset_type, h.symbol);
    const cls = taxClass(h);
    const lots = (lotsByKey.get(k) ?? []).map((l) => ({ ...l }));
    let held = lots.reduce((a, l) => a + l.units, 0);
    // Units with no transaction history: one lot at the average cost, dated when we first saw the holding.
    if (h.quantity - held > 1e-6) {
      const acquired = (h.acquired_at ?? h.created_at ?? today).slice(0, 10);
      lots.unshift({ acquired, units: h.quantity - held, cost: h.avg_cost_paise, estimated: !h.acquired_at });
      held = h.quantity;
    }
    // More history than holding: the oldest units were sold outside what we recorded.
    while (held - h.quantity > 1e-6 && lots.length) {
      const cut = Math.min(lots[0].units, held - h.quantity);
      lots[0].units -= cut; held -= cut;
      if (lots[0].units <= 1e-9) lots.shift();
    }
    const price = h.last_price_paise ?? h.avg_cost_paise;
    let st = 0, lt = 0;
    const soon: { units: number; on: string; gain_rupees: number }[] = [];
    for (const l of lots) {
      const g = l.units * (price - l.cost);
      if (isLong(cls, h.asset_type, l.acquired, today)) lt += g; else st += g;
      const m = longTermAfter(cls, h.asset_type, l.acquired);
      if (m != null && !isLong(cls, h.asset_type, l.acquired, today) && g > 0) {
        const on = addMonths(l.acquired, m);
        if (on <= addMonths(today, 2)) soon.push({ units: Math.round(l.units * 1000) / 1000, on, gain_rupees: rupees(g) });
      }
    }
    const slab = cls === 'debt' && lots.every((l) => longTermAfter(cls, h.asset_type, l.acquired) == null);
    return {
      name: h.name, class: cls, short_term_gain_rupees: rupees(st), long_term_gain_rupees: rupees(lt), taxed_at_slab: slab,
      dates_estimated: lots.some((l) => l.estimated), turning_long_term_soon: soon,
    };
  });

  const sum = (xs: { gain_rupees: number }[]) => xs.reduce((a, x) => a + x.gain_rupees, 0);
  const rEq = realised.filter((r) => r.class === 'equity');
  const eqST = sum(rEq.filter((r) => r.term === 'short')), eqLT = sum(rEq.filter((r) => r.term === 'long'));
  const otherLT = sum(realised.filter((r) => r.class !== 'equity' && r.term === 'long'));
  const slabGains = sum(realised.filter((r) => r.class !== 'equity' && r.term !== 'long'));
  const exemptionUsed = Math.max(0, Math.min(LTCG_EXEMPTION, eqLT));
  const exemptionLeft = LTCG_EXEMPTION - exemptionUsed;
  const taxSoFar = Math.round(Math.max(0, eqST) * STCG_RATE / 100 + Math.max(0, eqLT - LTCG_EXEMPTION) * LTCG_RATE / 100 + Math.max(0, otherLT) * LTCG_RATE / 100);

  const eqUnrealised = unrealised.filter((u) => u.class === 'equity');
  const ltGains = eqUnrealised.filter((u) => u.long_term_gain_rupees > 0);
  const ltGainTotal = ltGains.reduce((a, u) => a + u.long_term_gain_rupees, 0);
  const gainRoom = Math.min(exemptionLeft, ltGainTotal);
  const losses = unrealised.flatMap((u) => [
    ...(u.short_term_gain_rupees < 0 ? [{ name: u.name, term: 'short' as const, loss_rupees: -u.short_term_gain_rupees }] : []),
    ...(u.long_term_gain_rupees < 0 ? [{ name: u.name, term: 'long' as const, loss_rupees: -u.long_term_gain_rupees }] : []),
  ]).sort((a, b) => b.loss_rupees - a.loss_rupees);
  const stLoss = losses.filter((l) => l.term === 'short').reduce((a, l) => a + l.loss_rupees, 0);
  const ltLoss = losses.filter((l) => l.term === 'long').reduce((a, l) => a + l.loss_rupees, 0);
  // Short-term losses offset any gain; long-term losses only long-term gains. Effect on equity tax so far:
  const stUsedOnSt = Math.min(stLoss, Math.max(0, eqST));
  const taxableLt = Math.max(0, eqLT - LTCG_EXEMPTION);
  const ltOffset = Math.min(ltLoss + (stLoss - stUsedOnSt), taxableLt);
  const lossEffect = Math.round(stUsedOnSt * STCG_RATE / 100 + ltOffset * LTCG_RATE / 100);

  return {
    financial_year: fy.label, as_of: today,
    realised: {
      equity_short_term_rupees: eqST, equity_long_term_rupees: eqLT, other_long_term_rupees: otherLT, slab_rate_gains_rupees: slabGains,
      estimated_tax_rupees: taxSoFar, sales: realised.length,
    },
    unrealised: {
      equity_short_term_rupees: eqUnrealised.reduce((a, u) => a + u.short_term_gain_rupees, 0),
      equity_long_term_rupees: eqUnrealised.reduce((a, u) => a + u.long_term_gain_rupees, 0),
      other_rupees: unrealised.filter((u) => u.class !== 'equity').reduce((a, u) => a + u.short_term_gain_rupees + u.long_term_gain_rupees, 0),
      by_holding: unrealised,
    },
    ltcg_exemption: { limit_rupees: LTCG_EXEMPTION, used_rupees: exemptionUsed, remaining_rupees: exemptionLeft },
    harvesting: {
      gains: {
        room_rupees: gainRoom, tax_free_at_12_5_pct_rupees: Math.round(gainRoom * LTCG_RATE / 100),
        holdings: ltGains.map((u) => ({ name: u.name, long_term_gain_rupees: u.long_term_gain_rupees })),
        explainer: 'Tax-gain harvesting: long-term equity gains up to the yearly ₹1.25 lakh exemption are tax-free. Some investors sell and buy back within the exemption to raise their cost price, which lowers future tax. Exit loads and the bid-ask spread still apply.',
      },
      losses: {
        unrealised_losses_rupees: stLoss + ltLoss, holdings: losses,
        could_reduce_tax_so_far_by_rupees: lossEffect,
        explainer: 'Tax-loss harvesting: booked capital losses can be set off against gains (short-term losses against any gain, long-term losses only against long-term gains) and carried forward for 8 years if the return is filed on time.',
      },
    },
    notes: [
      `Rates used: equity STCG ${STCG_RATE}%, LTCG ${LTCG_RATE}% above ₹1.25 lakh a year; debt funds bought from April 2023 at your slab rate. Cess and surcharge are not included.`,
      ...(unrealised.some((u) => u.dates_estimated) ? ['Some purchase dates are unknown, so we used the date the holding was added. Import a CAS statement for exact dates.'] : []),
      'FDs, PPF, EPF, NPS and cash are left out: their growth is interest or exempt, not a capital gain.',
      'Pre-2018 grandfathering, STT and exit loads are not modelled. A chartered accountant can confirm your actual tax.',
    ],
  };
}

export type TaxView = ReturnType<typeof taxView>;

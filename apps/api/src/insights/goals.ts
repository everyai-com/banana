/**
 * Goal projections with a yearly SIP step-up. Monthly compounding; the SIP is invested at the start of each month
 * and rises by `stepUpPct` every 12 months. Returns are assumptions the caller states, never forecasts.
 */

export interface ProjectionInput {
  currentRupees: number;
  monthlySipRupees: number;
  months: number;
  annualReturnPct: number;
  stepUpPct: number;
}

/** Corpus after `months`, plus the value at the end of each year (for a chart). */
export function project({ currentRupees, monthlySipRupees, months, annualReturnPct, stepUpPct }: ProjectionInput) {
  const r = (1 + annualReturnPct / 100) ** (1 / 12) - 1;
  let corpus = currentRupees, sip = monthlySipRupees, invested = currentRupees;
  const path: { year: number; value_rupees: number; invested_rupees: number }[] = [];
  for (let m = 1; m <= months; m++) {
    corpus = (corpus + sip) * (1 + r);
    invested += sip;
    if (m % 12 === 0 || m === months) path.push({ year: Math.ceil(m / 12), value_rupees: Math.round(corpus), invested_rupees: Math.round(invested) });
    if (m % 12 === 0) sip *= 1 + stepUpPct / 100;
  }
  return { value_rupees: Math.round(corpus), invested_rupees: Math.round(invested), path };
}

/** Smallest starting monthly SIP (with the same step-up) that reaches `targetRupees`, to the rupee. */
export function requiredSip(targetRupees: number, input: Omit<ProjectionInput, 'monthlySipRupees'>): number {
  if (input.months <= 0) return 0;
  if (project({ ...input, monthlySipRupees: 0 }).value_rupees >= targetRupees) return 0;
  let lo = 0, hi = Math.max(1, targetRupees);
  for (let i = 0; i < 60 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (project({ ...input, monthlySipRupees: mid }).value_rupees >= targetRupees) hi = mid; else lo = mid;
  }
  return Math.ceil(hi);
}

/** Return assumed by horizon when the caller gives none: shorter goals sit in safer, lower-return assets. */
export function assumedReturn(months: number) {
  return months <= 36 ? 7 : months <= 84 ? 9 : 11;
}

export function monthsUntil(date: string | null | undefined, now = new Date()) {
  if (!date) return null;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, (d.getUTCFullYear() - now.getUTCFullYear()) * 12 + (d.getUTCMonth() - now.getUTCMonth()) - (d.getUTCDate() < now.getUTCDate() ? 1 : 0));
}

export interface GoalRow {
  id?: string; name: string; category?: string; target_paise: number; current_paise: number; monthly_sip_paise: number;
  target_date: string | null; status?: string;
}

export function projectGoal(g: GoalRow, opts: { stepUpPct?: number; annualReturnPct?: number; now?: Date } = {}) {
  const months = monthsUntil(g.target_date, opts.now);
  const target = Math.round(g.target_paise / 100), current = Math.round(g.current_paise / 100), sip = Math.round(g.monthly_sip_paise / 100);
  const base = { id: g.id, name: g.name, category: g.category, target_rupees: target, current_rupees: current, monthly_sip_rupees: sip, target_date: g.target_date };
  if (months == null) return { ...base, months_left: null, note: 'Add a target date to see a projection.' };
  const ret = opts.annualReturnPct ?? assumedReturn(months);
  const stepUp = opts.stepUpPct ?? 10;
  const input = { currentRupees: current, months, annualReturnPct: ret, stepUpPct: stepUp };
  const p = project({ ...input, monthlySipRupees: sip });
  const flat = project({ ...input, monthlySipRupees: sip, stepUpPct: 0 });
  const low = project({ ...input, monthlySipRupees: sip, annualReturnPct: Math.max(0, ret - 3) });
  const high = project({ ...input, monthlySipRupees: sip, annualReturnPct: ret + 2 });
  return {
    ...base,
    months_left: months, assumed_return_pct: ret, step_up_pct: stepUp,
    projected_rupees: p.value_rupees, invested_rupees: p.invested_rupees,
    projected_without_step_up_rupees: flat.value_rupees,
    range_rupees: { lower_return: low.value_rupees, higher_return: high.value_rupees, lower_return_pct: Math.max(0, ret - 3), higher_return_pct: ret + 2 },
    gap_rupees: target - p.value_rupees,
    on_track: p.value_rupees >= target,
    progress_pct: target ? Math.round((current / target) * 1000) / 10 : 0,
    required_sip_rupees: requiredSip(target, input),
    required_sip_without_step_up_rupees: requiredSip(target, { ...input, stepUpPct: 0 }),
    path: p.path,
  };
}

export const GOAL_ASSUMPTIONS = 'Projections assume a steady yearly return (7% up to 3 years, 9% up to 7 years, 11% beyond, unless set) and a yearly SIP step-up. Real returns vary year to year and are not guaranteed; amounts are not adjusted for inflation.';

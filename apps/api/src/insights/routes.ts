/**
 * /v1/insights: portfolio X-ray, goal projections, tax view and daily briefing. Read-only, education only:
 * every response carries assumptions and a disclaimer, and nothing here tells anyone to buy or sell.
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { audit } from '../lib/audit';
import { body } from '../lib/http';
import { xray, type HoldingRow } from './xray';
import { GOAL_ASSUMPTIONS, assumedReturn, monthsUntil, project, projectGoal, requiredSip, type GoalRow } from './goals';
import { taxView, type TaxHolding, type TxnRow } from './tax';
import { briefing, type BriefingHolding, type IndexMove } from './briefing';
import { refreshHoldingPrices } from './prices';

export const EDUCATION_ONLY = 'Educational estimates, not investment, tax or legal advice. Banana does not recommend buying, selling or switching any security.';

/** IST calendar date, YYYY-MM-DD. */
export const istToday = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

const holdingsOf = (c: Context<AppEnv>) =>
  c.env.DB.prepare('SELECT * FROM holdings WHERE user_id = ? ORDER BY name').bind(c.get('auth').userId).all<HoldingRow & TaxHolding & BriefingHolding>()
    .then((r) => r.results);

/** Agent reads are audited like /v1/context; the user's own dashboard reads are not. */
const auditAgent = (c: Context<AppEnv>, what: string) => (c.get('auth').actor === 'user' ? Promise.resolve() : audit(c, 'insights.read', undefined, { view: what }));

const pctParam = (v: string | undefined, min: number, max: number) => {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};

const whatIf = z.object({
  target_rupees: z.number().positive().max(1e11),
  years: z.number().positive().max(60).optional(),
  target_date: z.string().date().optional(),
  current_rupees: z.number().nonnegative().max(1e11).default(0),
  monthly_sip_rupees: z.number().nonnegative().max(1e9).default(0),
  step_up_pct: z.number().min(0).max(50).default(10),
  annual_return_pct: z.number().min(0).max(20).optional(),
}).refine((b) => b.years || b.target_date, { message: 'years or target_date is required' });

export const insights = new Hono<AppEnv>()
  .get('/xray', async (c) => {
    const out = xray(await holdingsOf(c));
    await auditAgent(c, 'xray');
    return c.json({ ...out, disclaimer: EDUCATION_ONLY });
  })
  .get('/goals', async (c) => {
    const stepUpPct = pctParam(c.req.query('step_up_pct'), 0, 50);
    const annualReturnPct = pctParam(c.req.query('return_pct'), 0, 20);
    const { results } = await c.env.DB.prepare(`SELECT * FROM goals WHERE user_id = ? AND status = 'active' ORDER BY priority, target_date`)
      .bind(c.get('auth').userId).all<GoalRow>();
    await auditAgent(c, 'goals');
    return c.json({ goals: results.map((g) => projectGoal(g, { stepUpPct, annualReturnPct })), assumptions: GOAL_ASSUMPTIONS, disclaimer: EDUCATION_ONLY });
  })
  /** What-if calculator: no saved goal needed, nothing stored. */
  .post('/project', async (c) => {
    const b = await body(c, whatIf);
    const months = b.target_date ? monthsUntil(b.target_date) ?? 0 : Math.round((b.years ?? 0) * 12);
    const ret = b.annual_return_pct ?? assumedReturn(months);
    const input = { currentRupees: b.current_rupees, months, annualReturnPct: ret, stepUpPct: b.step_up_pct };
    const p = project({ ...input, monthlySipRupees: b.monthly_sip_rupees });
    return c.json({
      months, assumed_return_pct: ret, step_up_pct: b.step_up_pct, target_rupees: Math.round(b.target_rupees),
      projected_rupees: p.value_rupees, invested_rupees: p.invested_rupees, gap_rupees: Math.round(b.target_rupees) - p.value_rupees,
      on_track: p.value_rupees >= b.target_rupees,
      required_sip_rupees: requiredSip(b.target_rupees, input), required_sip_without_step_up_rupees: requiredSip(b.target_rupees, { ...input, stepUpPct: 0 }),
      path: p.path, assumptions: GOAL_ASSUMPTIONS, disclaimer: EDUCATION_ONLY,
    });
  })
  .get('/tax', async (c) => {
    const { userId } = c.get('auth');
    const [holdings, txns] = await Promise.all([
      holdingsOf(c),
      c.env.DB.prepare('SELECT asset_type, symbol, txn_date, kind, units, price_paise FROM investment_transactions WHERE user_id = ? ORDER BY txn_date')
        .bind(userId).all<TxnRow>().then((r) => r.results),
    ]);
    await auditAgent(c, 'tax');
    return c.json({ ...taxView(holdings, txns, istToday()), disclaimer: EDUCATION_ONLY });
  })
  /** Refreshes stale prices first (older than 2 hours), unless refresh=0. */
  .get('/briefing', async (c) => {
    const { userId } = c.get('auth');
    let refreshed: Awaited<ReturnType<typeof refreshHoldingPrices>> | null = null;
    if (c.req.query('refresh') !== '0') {
      const stale = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM holdings WHERE user_id = ? AND symbol IS NOT NULL AND asset_type IN ('mutual_fund','equity','etf')
         AND (price_updated_at IS NULL OR price_updated_at < datetime('now', '-2 hours'))`,
      ).bind(userId).first<{ n: number }>();
      if (stale?.n) refreshed = await refreshHoldingPrices(c.env, { userId, limit: 60 }).catch(() => null);
    }
    const [holdings, indices] = await Promise.all([
      holdingsOf(c),
      c.env.DB.prepare(`SELECT symbol, price_paise, prev_close_paise FROM market_quotes WHERE symbol IN ('NIFTY50','NIFTY','SENSEX','BANKNIFTY')`)
        .all<IndexMove>().then((r) => r.results),
    ]);
    await auditAgent(c, 'briefing');
    return c.json({ date: istToday(), ...briefing(holdings, indices), refreshed, disclaimer: EDUCATION_ONLY });
  })
  .post('/prices/refresh', async (c) => {
    const out = await refreshHoldingPrices(c.env, { userId: c.get('auth').userId, limit: 60 });
    await audit(c, 'prices.refresh', undefined, out);
    return c.json(out);
  });

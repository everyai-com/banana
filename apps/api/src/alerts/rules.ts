import { z } from 'zod';

/** JSON stored in alerts.rule. */
export const ruleSchema = z.discriminatedUnion('type', [
  // Index or stock falls at least pct% versus previous close (e.g. NIFTY50 down 2%).
  z.object({ type: z.literal('market_fall'), symbol: z.string(), pct: z.number().positive() }),
  // Mutual fund NAV moves at least pct% either way versus previous NAV.
  z.object({ type: z.literal('nav_move'), symbol: z.string(), pct: z.number().positive() }),
  // Day of month salary lands; nudge to invest before it is spent.
  z.object({ type: z.literal('salary_day'), day: z.number().int().min(1).max(31) }),
  // SIP debit day; nudge days_before days ahead (default 1).
  z.object({ type: z.literal('sip'), day: z.number().int().min(1).max(31), days_before: z.number().int().min(0).max(7).default(1) }),
]);
export type Rule = z.infer<typeof ruleSchema>;

export interface Quote { price_paise: number; prev_close_paise: number | null }

/** IST calendar date parts (cron runs in UTC). */
export function istDate(now: Date) {
  const d = new Date(now.getTime() + 330 * 60_000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { iso: d.toISOString().slice(0, 10), day, lastDay, y, m };
}

/** Day d in a month that may be shorter (31 → 30/28). */
const clampDay = (d: number, lastDay: number) => Math.min(d, lastDay);

export const pctChange = (q: Quote) => (q.prev_close_paise ? ((q.price_paise - q.prev_close_paise) / q.prev_close_paise) * 100 : 0);

/** Returns the message to send if the rule fires now, else null. */
export function evaluate(rule: Rule, now: Date, quote?: Quote): string | null {
  const t = istDate(now);
  switch (rule.type) {
    case 'market_fall': {
      if (!quote) return null;
      const ch = pctChange(quote);
      return ch <= -rule.pct ? `${rule.symbol} is down ${Math.abs(ch).toFixed(1)}% today. Stay calm — falls are normal; your plan is long-term.` : null;
    }
    case 'nav_move': {
      if (!quote) return null;
      const ch = pctChange(quote);
      return Math.abs(ch) >= rule.pct ? `NAV of ${rule.symbol} moved ${ch > 0 ? '+' : ''}${ch.toFixed(1)}% to ₹${(quote.price_paise / 100).toFixed(2)}.` : null;
    }
    case 'salary_day':
      return t.day === clampDay(rule.day, t.lastDay) ? 'Salary day 💰 Move your planned investments first, then spend the rest.' : null;
    case 'sip': {
      const sip = new Date(Date.UTC(t.y, t.m, clampDay(rule.day, t.lastDay)));
      let next = sip;
      const today = Date.UTC(t.y, t.m, t.day);
      if (sip.getTime() < today) {
        const nl = new Date(Date.UTC(t.y, t.m + 2, 0)).getUTCDate();
        next = new Date(Date.UTC(t.y, t.m + 1, clampDay(rule.day, nl)));
      }
      const daysAway = Math.round((next.getTime() - today) / 864e5);
      return daysAway === rule.days_before
        ? daysAway === 0 ? 'Your SIP goes out today. Keep enough balance in the account.' : `Your SIP goes out in ${daysAway} day${daysAway > 1 ? 's' : ''}. Keep enough balance in the account.`
        : null;
    }
  }
}

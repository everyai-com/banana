import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { istDate } from '../alerts/rules';

const DAY = 864e5;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Streak maths over a set of IST days: the run ending today (or yesterday, so it isn't lost before you open the app), the best run, the last 7 days. */
export function streakOf(days: string[], today: string) {
  const set = new Set(days);
  let run = 0;
  for (let d = set.has(today) ? today : shift(today, -1); set.has(d); d = shift(d, -1)) run++;
  let best = 0, cur = 0, prev = '';
  for (const d of [...set].sort()) { cur = prev && shift(prev, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  const week = Array.from({ length: 7 }, (_, i) => { const date = shift(today, i - 6); return { date, on: set.has(date) }; });
  return { today, run, best, total_days: set.size, checked_in_today: set.has(today), week };
}

async function read(db: D1Database, userId: string, today: string) {
  // A year back is plenty for the best run and keeps the read small.
  const { results } = await db.prepare('SELECT day FROM checkins WHERE user_id = ? AND day >= ? ORDER BY day').bind(userId, shift(today, -366)).all<{ day: string }>();
  return streakOf(results.map((r) => r.day), today);
}

/**
 * GET /v1/streak — the Home streak, from the account (so it follows you across devices).
 * POST /v1/streak/checkin — records today (IST) when the person opens the app. Agents never check in for them.
 */
export const streak = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await read(c.env.DB, c.get('auth').userId, istDate(new Date()).iso)))
  .post('/checkin', async (c) => {
    const { userId, actor } = c.get('auth');
    const today = istDate(new Date()).iso;
    if (actor === 'user') await c.env.DB.prepare('INSERT OR IGNORE INTO checkins (user_id, day) VALUES (?, ?)').bind(userId, today).run();
    return c.json(await read(c.env.DB, userId, today));
  });

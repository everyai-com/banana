import { describe, expect, it } from 'vitest';
import { harness } from './helpers/app';
import { streakOf } from '../src/routes/streak';

describe('streakOf', () => {
  it('counts the run ending today, or yesterday if today is not in yet', () => {
    expect(streakOf(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-03')).toMatchObject({ run: 3, best: 3, checked_in_today: true });
    expect(streakOf(['2026-12-01', '2026-12-02'], '2026-12-03')).toMatchObject({ run: 2, checked_in_today: false });
    expect(streakOf(['2026-12-01'], '2026-12-03').run).toBe(0);
  });
  it('finds the best run across gaps and month ends, and the last 7 days', () => {
    const s = streakOf(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-03'], '2026-12-03');
    expect(s).toMatchObject({ run: 1, best: 4, total_days: 5 });
    expect(s.week.map((d) => d.on)).toEqual([false, true, true, true, true, false, true]);
    expect(s.week[6]).toEqual({ date: '2026-12-03', on: true });
  });
});

describe('/v1/streak', () => {
  it('a check-in counts once a day and only for the person, not an agent', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    expect((await h.call('GET', '/v1/streak', { token })).json).toMatchObject({ run: 0, checked_in_today: false });
    const a = await h.call('POST', '/v1/streak/checkin', { token });
    expect(a.json).toMatchObject({ run: 1, best: 1, checked_in_today: true });
    await h.call('POST', '/v1/streak/checkin', { token });
    expect(h.rows('SELECT * FROM checkins WHERE user_id = ?', userId)).toHaveLength(1);
    const other = await h.signup('ravi@example.com');
    await h.call('POST', '/v1/streak/checkin', { headers: h.agent(other.userId) });
    expect(h.rows('SELECT * FROM checkins WHERE user_id = ?', other.userId)).toHaveLength(0);
  });
});

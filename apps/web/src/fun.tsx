import { useEffect, useMemo, useState } from 'react';
import { Api } from './api';
import { cx } from './ui';

/* ---------- Streak: consecutive days you opened Banana ---------- */

const DAYS_KEY = 'banana.days';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Checks in for today on the account (POST /v1/streak/checkin) and returns the run of days in a row and the best run.
 * Shows this device's count until the API answers, and keeps it if the API can't be reached.
 */
export function useStreak() {
  const local = useLocalStreak();
  const [server, setServer] = useState<typeof local | null>(null);
  useEffect(() => {
    let live = true;
    Api.checkin().then((r) => live && setServer({
      run: r.run, best: r.best,
      week: r.week.map((d) => ({ day: new Date(`${d.date}T00:00`).toLocaleDateString('en-IN', { weekday: 'narrow' }), on: d.on })),
    })).catch(() => {});
    return () => { live = false; };
  }, []);
  return server ?? local;
}

function useLocalStreak() {
  return useMemo(() => {
    let days: string[] = [];
    try { days = JSON.parse(localStorage.getItem(DAYS_KEY) ?? '[]'); } catch { /* corrupt: start over */ }
    const today = iso(new Date());
    if (!days.includes(today)) { days = [...days, today].slice(-120); try { localStorage.setItem(DAYS_KEY, JSON.stringify(days)); } catch { /* private mode */ } }
    const set = new Set(days);
    let run = 0; const d = new Date();
    while (set.has(iso(d))) { run++; d.setDate(d.getDate() - 1); }
    // Best run over the kept history.
    let best = 0, cur = 0, prev: Date | null = null;
    for (const s of [...set].sort()) { const x = new Date(s + 'T00:00'); cur = prev && (x.getTime() - prev.getTime()) / 864e5 === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = x; }
    const week = Array.from({ length: 7 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - (6 - i)); return { day: x.toLocaleDateString('en-IN', { weekday: 'narrow' }), on: set.has(iso(x)) }; });
    return { run, best, week };
  }, []);
}

export function StreakChip({ run, className = '' }: { run: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 h-8 pl-2.5 pr-3 rounded-full bg-banana-soft text-banana-deep text-[13px] font-bold whitespace-nowrap', className)} title="Days in a row you've checked in">
      <Flame className="h-3.5 w-3.5" />{run}-day streak
    </span>
  );
}

export const Flame = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5 .2 1.8 1 2.8 2 3.2C11 8.5 11 5 12 2z" /></svg>
);

/* ---------- Confetti: a one-shot burst for small wins ---------- */

const COLORS = ['#FFD43B', '#3DDC84', '#B69CFF', '#FF6B5E', '#4C8DF0', '#F6F4EE'];
export function Confetti({ count = 26 }: { count?: number }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const id = setTimeout(() => setOn(false), 1600); return () => clearTimeout(id); }, []);
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4, r = 110 + Math.random() * 120;
    return { dx: Math.cos(a) * r, dy: Math.sin(a) * r - 40, rot: Math.random() * 720 - 360, c: COLORS[i % COLORS.length], w: 6 + Math.random() * 5, delay: Math.random() * 120 };
  }), [count]);
  if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-10">
      {bits.map((b, i) => (
        <span key={i} className="absolute block rounded-[2px]" style={{
          width: b.w, height: b.w * 0.45, background: b.c, animation: `confetti 1100ms cubic-bezier(.2,.7,.3,1) ${b.delay}ms both`,
          ['--dx' as string]: `${b.dx}px`, ['--dy' as string]: `${b.dy}px`, ['--r' as string]: `${b.rot}deg`,
        }} />
      ))}
    </span>
  );
}

/* ---------- Small wins: badges earned from what's really in the account ---------- */

export type Badge = { id: string; emoji: string; title: string; how: string; earned: boolean };

export function badges(x: { calls: number; chats: number; goals: number; holdings: number; directOnly: boolean | null; diversified: boolean | null; streak: number; assetTypes: number }): Badge[] {
  return [
    { id: 'first-call', emoji: '📞', title: 'First call', how: 'Talk to Banana once', earned: x.calls > 0 },
    { id: 'goal-setter', emoji: '🎯', title: 'Goal setter', how: 'Set a savings goal', earned: x.goals > 0 },
    { id: 'all-in', emoji: '🧺', title: 'All in one place', how: 'Add 5+ holdings', earned: x.holdings >= 5 },
    { id: 'direct', emoji: '✂️', title: 'Fee cutter', how: 'Only direct-plan funds', earned: x.directOnly === true },
    { id: 'spread', emoji: '🌈', title: 'Spread out', how: 'Hold 4+ asset types', earned: x.assetTypes >= 4 },
    { id: 'streak', emoji: '🔥', title: '3-day streak', how: 'Check in 3 days running', earned: x.streak >= 3 },
    { id: 'curious', emoji: '💬', title: 'Curious cat', how: 'Ask 3 questions in chat', earned: x.chats >= 3 },
  ];
}

export function BadgeRow({ list }: { list: Badge[] }) {
  const got = list.filter((b) => b.earned).length;
  return (
    <div>
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="display text-xl">Small wins</h2>
        <span className="text-xs text-ink-3 num">{got}/{list.length} unlocked</span>
      </div>
      <ul className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap snap-x">
        {list.map((b) => (
          <li key={b.id} title={b.earned ? b.title : `Locked: ${b.how}`} className={cx('snap-start shrink-0 w-[104px] rounded-2xl border p-3 text-center transition', b.earned ? 'bg-card border-line' : 'bg-sunken/60 border-transparent')}>
            <span className={cx('block text-[28px] leading-none', !b.earned && 'grayscale opacity-40')}>{b.emoji}</span>
            <span className={cx('block text-xs font-bold mt-2 leading-tight', !b.earned && 'text-ink-3')}>{b.title}</span>
            <span className="block text-[10px] text-ink-3 mt-1 leading-tight">{b.earned ? 'Unlocked' : b.how}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

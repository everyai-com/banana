import { useEffect, useState, type ReactNode } from 'react';

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    fn().then((d) => live && setData(d)).catch((e) => live && setError((e as Error).message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, reload: () => setN((x) => x + 1) };
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Card({ children, className = '', pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={cx('bg-card rounded-[var(--radius-card)] border border-line shadow-[0_1px_2px_rgba(28,26,20,0.04)]', pad && 'p-5 sm:p-6', className)}>{children}</section>;
}

export function CardHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4">
      <div><h2 className="font-semibold text-[15px]">{title}</h2>{sub && <p className="text-ink-3 text-[13px] mt-0.5">{sub}</p>}</div>
      {action}
    </div>
  );
}

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div><h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>{sub && <p className="text-ink-2 text-sm mt-1">{sub}</p>}</div>
      {action}
    </header>
  );
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'gain' | 'loss' | 'banana' | 'ink' }) {
  const t = { neutral: 'bg-paper text-ink-2 border-line', gain: 'bg-gain-soft text-gain border-transparent', loss: 'bg-loss-soft text-loss border-transparent',
    banana: 'bg-banana-soft text-banana-deep border-transparent', ink: 'bg-ink text-white border-transparent' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize whitespace-nowrap', t)}>{children}</span>;
}

export function Button({ children, variant = 'primary', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'outline' | 'danger' }) {
  const v = { primary: 'bg-ink text-white hover:bg-ink/85', ghost: 'text-ink-2 hover:bg-paper', outline: 'border border-line bg-card hover:bg-paper',
    danger: 'text-loss hover:bg-loss-soft' }[variant];
  return <button {...p} className={cx('inline-flex items-center justify-center gap-2 rounded-xl px-4 h-10 text-sm font-medium transition disabled:opacity-50', v, className)}>{children}</button>;
}

export function Field({ label, hint, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-ink-2">{label}</span>
      <input {...p} className="mt-1.5 w-full h-11 rounded-xl border border-line bg-card px-3.5 text-[15px] outline-none focus:border-ink focus:ring-4 focus:ring-banana/40" />
      {hint && <span className="text-xs text-ink-3 mt-1 block">{hint}</span>}
    </label>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-ink' : 'bg-line')}>
      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Progress({ value, tone = 'banana' }: { value: number; tone?: 'banana' | 'gain' }) {
  return (
    <div className="h-2 rounded-full bg-paper overflow-hidden">
      <div className={cx('h-full rounded-full', tone === 'gain' ? 'bg-gain' : 'bg-banana')} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Empty({ icon = '🍌', title, sub }: { icon?: string; title: string; sub?: string }) {
  return <div className="text-center py-10"><div className="text-3xl mb-2 grayscale-[30%]">{icon}</div><p className="font-medium">{title}</p>{sub && <p className="text-sm text-ink-3 mt-1">{sub}</p>}</div>;
}

export function Skeleton({ className = 'h-24' }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-[var(--radius-card)] bg-line/60', className)} />;
}

export function ErrorNote({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-loss bg-loss-soft rounded-xl px-3 py-2">{msg}</p> : null;
}

/** Donut chart: segments by weight, with a hole for a label. */
export function Donut({ parts, size = 168, label, sub }: { parts: { value: number; color: string }[]; size?: number; label?: string; sub?: string }) {
  const r = 15.9155, total = parts.reduce((a, p) => a + p.value, 0) || 1;
  let off = 25;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 42 42" className="w-full h-full -rotate-0">
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--color-paper)" strokeWidth="5" />
        {parts.map((p, i) => {
          const len = (p.value / total) * 100, gap = parts.length > 1 ? 0.6 : 0;
          const el = <circle key={i} cx="21" cy="21" r={r} fill="none" stroke={p.color} strokeWidth="5" strokeDasharray={`${Math.max(0, len - gap)} ${100 - len + gap}`} strokeDashoffset={off} />;
          off -= len; return el;
        })}
      </svg>
      {label && <div className="absolute inset-0 grid place-items-center text-center"><div><div className="num font-semibold text-lg">{label}</div>{sub && <div className="text-[11px] text-ink-3">{sub}</div>}</div></div>}
    </div>
  );
}

export const ASSET_LABEL: Record<string, string> = {
  equity: 'Stocks', mutual_fund: 'Mutual funds', etf: 'ETFs', bond: 'Bonds', fd: 'Fixed deposits', gold: 'Gold', ppf: 'PPF', epf: 'EPF', nps: 'NPS', crypto: 'Crypto', cash: 'Cash', other: 'Other',
};
export const PALETTE = ['var(--color-c1)', 'var(--color-c2)', 'var(--color-c3)', 'var(--color-c4)', 'var(--color-c5)', 'var(--color-c6)'];
export const CHANNEL_ICON: Record<string, string> = { voice: '📞', chat: '💬', whatsapp: '🟢', web: '🖥️' };

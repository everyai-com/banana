import { useEffect, useRef, useState, type ReactNode } from 'react';
import { haptic } from './haptics';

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

/* ---------- Surfaces ---------- */

export function Card({ children, className = '', pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={cx('bg-card rounded-[var(--radius-card)] border border-line shadow-[var(--shadow-card)]', pad && 'p-5 sm:p-6', className)}>{children}</section>;
}

export function CardHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4 min-w-0">
      <div className="min-w-0"><h2 className="display text-lg">{title}</h2>{sub && <p className="text-ink-3 text-sm mt-0.5">{sub}</p>}</div>
      {action}
    </div>
  );
}

export function PageHead({ title, sub, action, eyebrow }: { title: string; sub?: string; action?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6 sm:mb-8 animate-rise">
      <div className="min-w-0">
        {eyebrow && <p className="text-ink-2 text-sm mb-1">{eyebrow}</p>}
        <h1 className="text-[30px] leading-[1.02] sm:text-4xl display">{title}</h1>
        {sub && <p className="text-ink-2 text-sm sm:text-base mt-1.5 max-w-[60ch]">{sub}</p>}
      </div>
      {action}
    </header>
  );
}

/** Small uppercase section label. */
export const Eyebrow = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <p className={cx('text-2xs font-semibold uppercase tracking-[0.08em] text-ink-3', className)}>{children}</p>;

/* ---------- Controls ---------- */

export function Pill({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'gain' | 'loss' | 'banana' | 'ink'; className?: string }) {
  const t = { neutral: 'bg-sunken text-ink-2', gain: 'bg-gain-soft text-gain', loss: 'bg-loss-soft text-loss',
    banana: 'bg-banana-soft text-banana-deep', ink: 'bg-ink text-paper' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 h-[22px] text-2xs font-semibold capitalize whitespace-nowrap', t, className)}>{children}</span>;
}

type BtnVariant = 'primary' | 'banana' | 'ghost' | 'outline' | 'danger';
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-ink text-paper hover:opacity-90 shadow-[0_1px_0_rgba(255,255,255,.08)_inset]',
  banana: 'bg-banana text-on-banana hover:brightness-105 shadow-[0_1px_0_rgba(255,255,255,.5)_inset,0_8px_24px_-10px_rgba(255,212,59,.7)]',
  ghost: 'text-ink-2 hover:bg-sunken hover:text-ink',
  outline: 'border border-line-strong bg-card hover:bg-sunken',
  danger: 'text-loss hover:bg-loss-soft',
};
export function Button({ children, variant = 'primary', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return <button {...p} className={cx('press inline-flex items-center justify-center gap-2 rounded-full px-4 h-10 text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed', BTN[variant], className)}>{children}</button>;
}

/** Same look as Button, for links. */
export function LinkButton({ children, variant = 'primary', className = '', ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: BtnVariant }) {
  return <a {...p} className={cx('press inline-flex items-center justify-center gap-2 rounded-full px-4 h-10 text-sm font-bold', BTN[variant], className)}>{children}</a>;
}

/** Pill-shaped segmented control. */
export function Segmented<T extends string>({ value, onChange, options, className = '', size = 'md' }:
  { value: T; onChange: (v: T) => void; options: readonly (readonly [T, ReactNode])[]; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className={cx('inline-flex max-w-full overflow-x-auto no-scrollbar rounded-full bg-sunken p-0.5', className)}>
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} onClick={() => { haptic.tap(); onChange(v); }}
          className={cx('press shrink-0 rounded-full font-medium whitespace-nowrap', size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-sm',
            value === v ? 'bg-card text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)] dark:bg-line-strong' : 'text-ink-3 hover:text-ink')}>{label}</button>
      ))}
    </div>
  );
}

export function Field({ label, hint, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink-2">{label}</span>
      <input {...p} className="mt-1.5 w-full h-12 rounded-2xl border border-line-strong bg-card px-4 text-base outline-none transition placeholder:text-ink-3/70 hover:border-ink-3 focus:border-ink focus:ring-4 focus:ring-banana/35" />
      {hint && <span className="text-xs text-ink-3 mt-1.5 block">{hint}</span>}
    </label>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => { haptic.tap(); onChange(!on); }}
      className={cx('relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50', on ? 'bg-gain' : 'bg-line-strong')}>
      <span className={cx('absolute top-[3px] h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-all duration-300 ease-[var(--ease-spring)]', on ? 'left-[21px]' : 'left-[3px]')} />
    </button>
  );
}

/* ---------- Data display ---------- */

export function Progress({ value, tone = 'banana', className = '' }: { value: number; tone?: 'banana' | 'gain'; className?: string }) {
  const [w, setW] = useState(0);
  useEffect(() => { const r = requestAnimationFrame(() => setW(Math.max(2, Math.min(100, value)))); return () => cancelAnimationFrame(r); }, [value]);
  return (
    <div className={cx('h-2 rounded-full bg-sunken overflow-hidden', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out)]', tone === 'gain' ? 'bg-gain' : 'bg-banana')} style={{ width: `${w}%` }} />
    </div>
  );
}

/** Circular progress with a label in the middle. */
export function Ring({ value, size = 56, stroke = 6, tone = 'banana', children }: { value: number; size?: number; stroke?: number; tone?: 'banana' | 'gain'; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const [v, setV] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setV(Math.max(0, Math.min(100, value)))); return () => cancelAnimationFrame(id); }, [value]);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-sunken)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone === 'gain' ? 'var(--color-gain)' : 'var(--color-banana)'} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset 900ms var(--ease-out)' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** Tweens a number from its last value, for headline figures. */
export function useCountUp(target: number | undefined, ms = 900) {
  const [v, setV] = useState(target ?? 0);
  const from = useRef(0);
  useEffect(() => {
    if (target == null) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(target); from.current = target; return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 4);
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function Empty({ icon = '🍌', title, sub, action }: { icon?: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="text-center py-10 px-4 animate-fade">
      <div className="mx-auto mb-4 grid place-items-center h-16 w-16 rounded-[22px] bg-sunken text-2xl text-ink-3 [&>svg]:h-6 [&>svg]:w-6">{icon}</div>
      <p className="display text-lg">{title}</p>
      {sub && <p className="text-sm text-ink-3 mt-1 max-w-[36ch] mx-auto">{sub}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = 'h-24' }: { className?: string }) {
  return <div aria-hidden className={cx('skeleton rounded-[var(--radius-card)]', className)} />;
}

/** A line of skeleton text. */
export const SkLine = ({ w = '100%', className = 'h-3' }: { w?: string; className?: string }) =>
  <div aria-hidden className={cx('skeleton rounded-full', className)} style={{ width: w }} />;

export function ErrorNote({ msg }: { msg?: string }) {
  return msg ? <p role="alert" className="text-sm text-loss bg-loss-soft rounded-xl px-3.5 py-2.5 animate-fade">{msg}</p> : null;
}

/** Donut chart: segments by weight, with a hole for a label. */
export function Donut({ parts, size = 168, label, sub, active, onHover, className = '' }: {
  parts: { value: number; color: string; key?: string }[]; size?: number; className?: string; label?: ReactNode; sub?: ReactNode;
  active?: string | null; onHover?: (key: string | null) => void;
}) {
  const r = 15.9155, total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(id); }, []);
  let off = 25;
  return (
    <div className={cx('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 42 42" className="w-full h-full" onMouseLeave={() => onHover?.(null)}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="4.2" />
        {parts.map((p, i) => {
          const len = (p.value / total) * 100, gap = parts.length > 1 ? 0.8 : 0, seg = Math.max(0, len - gap);
          const dim = active != null && p.key !== active;
          const el = <circle key={p.key ?? i} cx="21" cy="21" r={r} fill="none" stroke={p.color} strokeWidth={active === p.key ? 5.2 : 4.2}
            strokeDasharray={`${drawn ? seg : 0} ${drawn ? 100 - seg : 100}`} strokeDashoffset={off}
            onMouseEnter={() => onHover?.(p.key ?? null)}
            style={{ transition: 'stroke-dasharray 900ms var(--ease-out), opacity 200ms, stroke-width 200ms', opacity: dim ? 0.3 : 1, cursor: onHover ? 'pointer' : undefined }} />;
          off -= len; return el;
        })}
      </svg>
      {label != null && <div className="absolute inset-0 grid place-items-center text-center pointer-events-none"><div>{label}{sub && <div className="text-2xs text-ink-3 mt-0.5">{sub}</div>}</div></div>}
    </div>
  );
}

export const ASSET_LABEL: Record<string, string> = {
  equity: 'Stocks', mutual_fund: 'Mutual funds', etf: 'ETFs', bond: 'Bonds', fd: 'Fixed deposits', gold: 'Gold', ppf: 'PPF', epf: 'EPF', nps: 'NPS', crypto: 'Crypto', cash: 'Cash', other: 'Other',
};
export const PALETTE = ['var(--color-c1)', 'var(--color-c2)', 'var(--color-c3)', 'var(--color-c4)', 'var(--color-c5)', 'var(--color-c6)'];
/** Asset types in the order they claim chart colours. Colour follows the asset type, never its rank. */
const ASSET_ORDER = ['mutual_fund', 'equity', 'fd', 'ppf', 'etf', 'gold', 'epf', 'nps', 'bond', 'crypto', 'cash', 'other'];
/** Colour for each asset type present: the first six (in ASSET_ORDER) get the six slots, the rest share "other" grey. */
export function assetColors(types: string[]) {
  const present = ASSET_ORDER.filter((t) => types.includes(t)).concat(types.filter((t) => !ASSET_ORDER.includes(t)));
  return Object.fromEntries(present.map((t, i) => [t, i < PALETTE.length ? PALETTE[i] : 'var(--color-c-other)'])) as Record<string, string>;
}
export const CHANNEL_ICON: Record<string, string> = { voice: '📞', chat: '💬', whatsapp: '🟢', web: '🖥️' };

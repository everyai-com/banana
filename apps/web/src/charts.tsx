import { useState } from 'react';
import { inr, pct } from './api';
import { cx } from './ui';

export interface PnlRow { id: string; name: string; sub?: string; invested: number; value: number }

/**
 * Returns by holding: a diverging bar per holding from a shared zero line, gains right in green, losses left in red.
 * Bars are sorted by the chosen measure; hover or tap a row for invested → value.
 */
export function PnlBars({ rows, mode }: { rows: PnlRow[]; mode: 'abs' | 'pct' }) {
  const [hover, setHover] = useState<string | null>(null);
  const m = (r: PnlRow) => (mode === 'abs' ? r.value - r.invested : r.invested ? ((r.value - r.invested) / r.invested) * 100 : 0);
  const sorted = [...rows].sort((a, b) => m(b) - m(a));
  const max = Math.max(...sorted.map((r) => Math.abs(m(r))), 1e-9);
  const hasLoss = sorted.some((r) => m(r) < 0);
  // Zero line sits at the left edge when nothing is negative, otherwise in proportion to the largest loss.
  const minV = Math.min(0, ...sorted.map(m)), maxV = Math.max(0, ...sorted.map(m));
  const span = maxV - minV || 1, zero = hasLoss ? (-minV / span) * 100 : 0;
  const fmt = (v: number) => (mode === 'abs' ? `${v >= 0 ? '+' : '−'}${inr(Math.abs(v))}` : pct(v));
  return (
    <div role="table" aria-label="Returns by holding" className="space-y-1">
      {sorted.map((r, i) => {
        const v = m(r), w = (Math.abs(v) / (hasLoss ? span : max)) * 100, on = hover === r.id;
        return (
          <div role="row" key={r.id} onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)} onClick={() => setHover(on ? null : r.id)}
            className={cx('relative grid grid-cols-[minmax(0,9.5rem)_1fr_auto] sm:grid-cols-[minmax(0,14rem)_1fr_6.5rem] items-center gap-3 rounded-xl px-2 -mx-2 h-10 cursor-default transition-colors', on && 'bg-sunken')}>
            <span role="cell" className="text-sm truncate text-ink-2" title={r.name}>{r.name}</span>
            <span role="cell" className="relative h-full" aria-hidden>
              {hasLoss && <span className="absolute inset-y-1 w-px bg-line-strong" style={{ left: `${zero}%` }} />}
              <span className={cx('absolute top-1/2 -translate-y-1/2 h-3.5 transition-[width,opacity] duration-700 ease-[var(--ease-out)]', v >= 0 ? 'bg-gain rounded-r-[4px]' : 'bg-loss rounded-l-[4px]', hover && !on && 'opacity-40')}
                style={{ width: `${Math.max(w, 0.6)}%`, left: v >= 0 ? `${zero}%` : `${zero - w}%`, transitionDelay: `${i * 30}ms`, minWidth: 2 }} />
            </span>
            <span role="cell" className={cx('num text-sm font-semibold text-right', v >= 0 ? 'text-gain' : 'text-loss')}>{fmt(v)}</span>
            {on && (
              <span className="pointer-events-none absolute z-10 right-0 sm:right-28 -top-[58px] rounded-xl bg-ink text-paper px-3 py-2 text-xs shadow-[var(--shadow-pop)] animate-pop whitespace-nowrap">
                <span className="block font-semibold mb-0.5 max-w-[16rem] truncate">{r.name}</span>
                <span className="num opacity-80">{inr(r.invested)} → {inr(r.value)}</span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Stacked 100% bar of invested vs gain, for the hero card. */
export function SplitBar({ invested, value }: { invested: number; value: number }) {
  const gain = value - invested, total = Math.max(value, invested) || 1;
  return (
    <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
      <span className="bg-white/35 rounded-l-full" style={{ width: `${(Math.min(invested, value) / total) * 100}%` }} />
      <span className={cx(gain >= 0 ? 'bg-[#4ADE80]' : 'bg-[#FF6E62]', 'rounded-r-full')} style={{ width: `${(Math.abs(gain) / total) * 100}%` }} />
    </div>
  );
}

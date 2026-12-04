import type { ReactNode } from 'react';
import { cx } from '../ui';

/** A labelled figure inside a card. */
export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'gain' | 'loss' }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ink-3 truncate">{label}</p>
      <p className={cx('num font-semibold text-lg leading-tight mt-0.5', tone === 'gain' && 'text-gain', tone === 'loss' && 'text-loss')}>{value}</p>
      {sub && <p className="text-2xs text-ink-3 mt-0.5">{sub}</p>}
    </div>
  );
}

/** Signed rupees with a real minus sign: +₹1,234 / −₹1,234. */
export const signed = (n: number, fmt: (n: number) => string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

export function CardError({ msg }: { msg: string }) {
  return <p className="text-sm text-ink-3">Couldn't load this right now. <span className="text-2xs">({msg})</span></p>;
}

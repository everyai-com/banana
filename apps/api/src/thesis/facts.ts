/** Every number in a thesis is a Fact: a label, the value as shown, where it came from and when. Points cite fact ids. */
import type { Source } from './sources';

export interface Fact {
  id: string; label: string; value: number | string; display: string; source: Source; as_of: string | null;
  /** Today's price or NAV, shown as a plain quote: no point may cite it (SEBI price-data norms for education). */
  quote_only?: boolean;
}
export interface Point { text: string; facts: string[] }
export type Severity = 'high' | 'medium' | 'info';
export interface RedFlag { code: string; severity: Severity; text: string; facts: string[] }

export class FactBook {
  facts: Fact[] = [];
  private seq = 0;
  constructor(private prefix = 'F') {}
  add(label: string, value: number | string, display: string, source: Source, as_of: string | null = null, quoteOnly = false): string {
    const same = this.facts.find((f) => f.label === label && f.source.url === source.url);
    if (same) return same.id;
    const id = `${this.prefix}${++this.seq}`;
    this.facts.push({ id, label, value, display, source, as_of, ...(quoteOnly ? { quote_only: true } : {}) });
    return id;
  }
  get(id: string) { return this.facts.find((f) => f.id === id); }
}

// ---- Formatting: Indian grouping, the way the facts are shown and may be quoted.
export const inr = (n: number, digits = 0) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })}`;
export const crore = (n: number) => `${n < 0 ? '-' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')} Cr`;
export const pct = (n: number, digits = 1) => `${Number(n.toFixed(digits))}%`;
export const times = (n: number) => `${Number(n.toFixed(1))}x`;
/** Size of a change in percentage points, unsigned: "8.99 pts". */
export const pts = (n: number) => `${Number(Math.abs(n).toFixed(2))} pts`;
export const pp = (n: number) => `${n > 0 ? '+' : ''}${Number(n.toFixed(2))} pts`;
export const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function median(xs: number[]): number | null {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function percentile(xs: number[], p: number): number | null {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

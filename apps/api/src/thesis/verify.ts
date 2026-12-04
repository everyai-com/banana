/**
 * Verification for everything a model writes into a thesis. A sentence survives only if:
 * - every number in it matches a fact (to the precision it is written in; "₹18.2 lakh crore" matches 18,16,681 Cr),
 * - it cites at least one real fact (numbers it quotes add their facts automatically),
 * - and Banana's output review finds no buy/sell call, guarantee, price target or prediction in it.
 * Failing sentences are dropped, never repaired by guesswork.
 */
import { review, type Violation } from '../agent/policy';
import type { Fact, Point } from './facts';

const NUMBER = /(?<![\p{L}\d_.])-?\d[\d,]*(?:\.\d+)?(?![\p{L}\d_])/gu;
const num = (s: string) => Number(s.replace(/,/g, ''));
/** In a thesis any forecast is out, not just price targets: "will double", "should rebound", "is going to outperform". */
const FORECAST = /\b(?:will|is going to|are going to|should|could easily|is likely to|are likely to)\s+(?:\w+\s+)?(?:double|triple|multiply|rally|soar|surge|crash|skyrocket|outperform|underperform|beat the market|go up|go down|rise|fall|recover|rebound|re-?rate)\b/i;
const BLOCKING: Violation[] = ['guarantee', 'personal_advice', 'price_prediction', 'forbidden_identifier', 'prompt_leak'];

export function factNumbers(facts: Fact[]): { n: number; id: string }[] {
  const out: { n: number; id: string }[] = [];
  for (const f of facts) {
    if (f.quote_only) continue;
    if (typeof f.value === 'number') out.push({ n: f.value, id: f.id });
    for (const s of [f.display, f.label, typeof f.value === 'string' ? f.value : '']) for (const m of s.matchAll(NUMBER)) out.push({ n: num(m[0]), id: f.id });
  }
  return out;
}

/** A number written in text, matched against known ones: same value to its precision, or a crore figure in lakh crore. */
function matches(written: string, k: number): boolean {
  const n = num(written);
  const decimals = (written.split('.')[1] ?? '').length;
  const tol = 0.5 * 10 ** -decimals + 1e-9;
  return [k, Math.abs(k), k / 1e5, k / 1e3, k / 100].some((c) => Math.abs(c - Math.abs(n)) <= tol);
}

/** Years, small counts ("5 years", "3 quarters", "2 peers") and ordinals are not claims. */
function exempt(text: string, m: RegExpMatchArray): boolean {
  // (text here has dates blanked out already)
  const n = num(m[0]);
  if (Number.isInteger(n) && n >= 1990 && n <= 2040) return true;
  const after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 14).toLowerCase();
  if (Number.isInteger(n) && n <= 12 && /^\s*-?\s*(?:years?|yrs?|quarters?|months?|weeks?|days?|peers?|companies|funds?|in\s+\d+|out of)/.test(after)) return true;
  if (Number.isInteger(n) && n <= 10 && /^\s*(?:in|out of)\s+\d/.test(after)) return true; // "9 in 10"
  return false;
}

export interface Checked { ok: boolean; reason?: string; facts: string[] }

/** Dates are not figures: "2026-10-30", "5 November 2026", "Nov 5", "Sep 2026" ("2026" alone is a year, exempt below). */
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATES = new RegExp(`\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b|\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?!\\d)|\\bQ[1-4]\\s?FY\\d{2,4}\\b|\\bFY\\s?\\d{2,4}\\b`, 'gi');

export function checkText(text: string, facts: Fact[], cited: string[] = [], known = factNumbers(facts)): Checked {
  const ids = new Set(cited.filter((id) => facts.some((f) => f.id === id && !f.quote_only)));
  for (const m of text.replace(DATES, ' ').matchAll(NUMBER)) {
    if (exempt(text.replace(DATES, ' '), m)) continue;
    const hit = known.find((k) => matches(m[0], k.n));
    if (!hit) return { ok: false, reason: `unsourced number ${m[0]}`, facts: [] };
    ids.add(hit.id);
  }
  const v = review({ reply: text, userText: '', sources: [facts], toolCalls: [] }).filter((x) => BLOCKING.includes(x));
  if (v.length) return { ok: false, reason: v.join(','), facts: [] };
  if (FORECAST.test(text)) return { ok: false, reason: 'forecast', facts: [] };
  return { ok: true, facts: [...ids] };
}

export function verifyPoints(points: unknown, facts: Fact[], opts: { requireCitation?: boolean } = {}) {
  const known = factNumbers(facts);
  const kept: Point[] = [], removed: { text: string; reason: string }[] = [];
  for (const p of Array.isArray(points) ? points : []) {
    const text = String((p as Point)?.text ?? '').trim();
    if (!text) continue;
    const c = checkText(text, facts, Array.isArray((p as Point)?.facts) ? (p as Point).facts.map(String) : [], known);
    if (!c.ok) { removed.push({ text, reason: c.reason! }); continue; }
    if ((opts.requireCitation ?? true) && !c.facts.length) { removed.push({ text, reason: 'cites no fact' }); continue; }
    if (kept.some((k) => k.text.toLowerCase() === text.toLowerCase())) continue;
    kept.push({ text, facts: c.facts });
  }
  return { kept, removed };
}

/** Sentences of a paragraph that pass, in order; the rest are dropped. */
export function verifyParagraph(text: string, facts: Fact[]) {
  const known = factNumbers(facts);
  const sentences = text.match(/[\s\S]*?[.!?।]+(?=\s|$)|[\s\S]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  const kept: string[] = [], removed: string[] = [];
  for (const s of sentences) (checkText(s.trim(), facts, [], known).ok ? kept : removed).push(s.trim());
  return { text: kept.join(' ').trim(), removed };
}

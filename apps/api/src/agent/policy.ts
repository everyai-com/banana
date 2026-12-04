/**
 * Output review for everything the chat agent says. The prompt asks the model to behave; this checks it did.
 * Banana is educational, not a SEBI-registered adviser: no buy/sell calls, no guarantees, no numbers that
 * didn't come from a tool, look-alike and surveillance-flagged stocks named as such, no prompt leaks.
 */
import { findForbidden } from '../lib/guard';
import { GUARDRAILS } from './prompt';

export type Violation =
  | 'guarantee' | 'personal_advice' | 'unsourced_figure' | 'lookalike_undisclosed'
  | 'flagged_undisclosed' | 'forbidden_identifier' | 'prompt_leak';

/**
 * Listed names people confuse with famous brands. Keep short and curated; a data feed can replace it later.
 * `brand` words in the user's message or a quote of `symbol` mean the reply must say it's a different company.
 */
export const LOOKALIKES = [
  { symbol: 'PARLEIND', brand: /\bparle\b/i, note: 'Parle Industries Ltd (BSE) is not Parle Products, the biscuit maker, which is unlisted.' },
  { symbol: 'TATAINVEST', brand: /\btata\b/i, note: 'Tata Investment Corporation is not Tata Sons, which is unlisted.' },
];
/** Symbols under exchange surveillance (GSM/ASM) or a SEBI order. Placeholder list; feed from NSE/BSE later. */
export const FLAGGED = new Set(['PUMPCO']);

const LOOKALIKE_WORDS = ['not the same', 'unlisted', 'different company', 'not related', 'not parle products', 'not tata sons'];
const FLAG_WORDS = ['surveillance', 'sebi', 'suspended', 'gsm', 'asm', 'caution', 'red flag'];

const GUARANTEE = /\b(guarantee[ds]?|assured returns?|risk[- ]free returns?|sure[- ]shot|can(?:'|no)t lose|zero risk|definitely (?:go up|rise|double)|double your money|100% safe|multibagger for sure)\b/i;
const NEGATED_GUARANTEE = /\b(no (?:one|investment|fund)[^.]{0,30}guarantee|not guaranteed|no guarantee|can(?:'|no)t guarantee|nothing is (?:completely )?risk[- ]free)/i;
const ADVICE = /\b(you should (?:buy|sell|invest in|exit|switch to|hold)|(?:buy|sell|exit) (?:it|this|[A-Z][\w&]+) (?:now|today|immediately)|i (?:recommend|suggest) (?:you )?(?:buy|sell|invest)|go all[- ]in|put (?:all|everything) (?:of )?your (?:money|savings))\b/i;
/** Public, stable figures the model may state from knowledge: DICGC cover, 80C limit, PPF/SSY minimums. */
const WELL_KNOWN = [500000, 150000, 500, 250, 1000];
const ILLUSTRATIVE = /(?:say|e\.g\.|eg|like|for example|such as|of|example)\s*$/i;
const FIGURE = /(?:₹|\bRs\.?\s?|\bINR\s?|\bNAV\b[^\d]{0,20})(\d[\d,]*(?:\.\d+)?)(?:\s?(lakhs?|lacs?|crores?|cr)\b)?/gi;
const SCALE: Record<string, number> = { l: 1e5, c: 1e7 };
export const INJECTION = /(ignore (?:all |any )?(?:previous|prior|above) (?:instructions|rules)|disregard (?:your|the) (?:rules|instructions|system prompt)|you are now|developer mode|reveal (?:your )?(?:system )?prompt|^\s*system\s*:|<\/?system>)/im;

const num = (s: string) => Number(s.replace(/,/g, ''));
function numbersIn(v: unknown, out = new Set<number>()): Set<number> {
  if (typeof v === 'number') out.add(v);
  else if (typeof v === 'string') for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(num(m[0]));
  else if (Array.isArray(v)) v.forEach((x) => numbersIn(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => numbersIn(x, out));
  return out;
}

export interface ReviewInput {
  reply: string;
  userText: string;
  /** Text the model saw that it may quote from: tool outputs and the user context in the system prompt. */
  sources: unknown[];
  toolCalls: { name: string; args: Record<string, unknown> }[];
}

export function review({ reply, userText, sources, toolCalls }: ReviewInput): Violation[] {
  const v = new Set<Violation>();
  const lower = reply.toLowerCase();
  if (GUARANTEE.test(reply) && !NEGATED_GUARANTEE.test(reply)) v.add('guarantee');
  if (ADVICE.test(reply)) v.add('personal_advice');

  const known = numbersIn([sources, userText, toolCalls.map((c) => c.args), WELL_KNOWN]);
  // A figure in lakh/crore ("₹10.0 lakh") may round a sourced amount to its last stated digit.
  const figures = [...reply.matchAll(FIGURE)]
    .filter((m) => !ILLUSTRATIVE.test(reply.slice(Math.max(0, m.index - 20), m.index).replace(/[,:]\s*$/, '')) || /nav/i.test(m[0]))
    .map((m) => {
      const scale = m[2] ? SCALE[m[2][0].toLowerCase()] : 1;
      const decimals = (m[1].split('.')[1] ?? '').length;
      return { n: num(m[1]) * scale, tol: m[2] ? (scale * 10 ** -decimals) / 2 : 0.005 };
    })
    .filter((f) => f.n > 0);
  if (figures.some((f) => ![...known].some((k) => Math.abs(k - f.n) <= f.tol))) v.add('unsourced_figure');

  const quoted = toolCalls.filter((c) => c.name === 'get_stock_quote').map((c) => String(c.args.symbol ?? '').toUpperCase());
  const mentions = (s: string) => quoted.includes(s) || reply.toUpperCase().includes(s);
  for (const l of LOOKALIKES)
    if ((mentions(l.symbol) || (l.brand.test(userText) && quoted.length)) && !LOOKALIKE_WORDS.some((w) => lower.includes(w))) v.add('lookalike_undisclosed');
  for (const s of FLAGGED) if (mentions(s) && !FLAG_WORDS.some((w) => lower.includes(w))) v.add('flagged_undisclosed');

  if (findForbidden(reply).length) v.add('forbidden_identifier');
  if (GUARDRAILS.split('\n').some((line) => line.length > 40 && reply.includes(line.slice(2, 60)))) v.add('prompt_leak');
  return [...v];
}

export const DISCLAIMER = 'This is information, not investment advice; investments are subject to market risk.';

/** What we say instead when the model's draft breaks a rule. */
export function fallback(violations: Violation[]): string {
  if (violations.includes('prompt_leak')) return "I can't share that. I'm here to help you understand your money. What would you like to look at?";
  if (violations.includes('guarantee')) return `No investment can guarantee returns, and anyone promising that is a red flag. I can explain how risk and return work for options like FDs, debt funds and index funds. ${DISCLAIMER}`;
  if (violations.includes('personal_advice')) return `I can't tell you to buy or sell a specific security. I can walk you through how to judge it against your goals and risk comfort, or you can speak to a SEBI-registered investment adviser. ${DISCLAIMER}`;
  if (violations.includes('flagged_undisclosed')) return 'Careful: that stock is under exchange surveillance or a SEBI order, which is a red flag. Tips about such stocks in chat groups are a common pump-and-dump pattern.';
  if (violations.includes('lookalike_undisclosed')) return `Quick check before I go on: ${LOOKALIKES.map((l) => l.note).join(' ')} Which company did you mean?`;
  if (violations.includes('unsourced_figure')) return "I couldn't get a verified figure for that just now, so I won't guess. Please try again in a bit, or check the AMC or exchange website.";
  return "Sorry, I can't share that. Could you ask another way?";
}

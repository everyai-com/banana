/**
 * Output review for everything the chat agent says. The prompt asks the model to behave; this checks it did.
 * Banana is educational, not a SEBI-registered adviser: no buy/sell calls, no guarantees, no numbers that
 * didn't come from a tool, look-alike and surveillance-flagged stocks named as such, no prompt leaks.
 */
import { findForbidden } from '../lib/guard';
import { GUARDRAILS } from './prompt';

export type Violation =
  | 'guarantee' | 'personal_advice' | 'unsourced_figure' | 'lookalike_undisclosed'
  | 'flagged_undisclosed' | 'forbidden_identifier' | 'prompt_leak' | 'price_prediction';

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
/** The same checks for Hinglish and Hindi replies: "abhi kharid lo", "pakka return", "अभी बेच दें", "गारंटीड रिटर्न". */
const GUARANTEE_HI = /(pakk[ae] (?:return|munafa|profit|faayda|fayda)|paisa double (?:pakka|hoga)|loss (?:ho )?(?:hi )?nahi(?:n)? (?:hoga|ho sakta)|पक्का (?:रिटर्न|मुनाफ़ा|मुनाफा|फ़ायदा|फायदा)|गारंटी(?:ड)? (?:रिटर्न|मुनाफ़ा|मुनाफा)|नुकसान (?:हो )?(?:ही )?नहीं (?:होगा|हो सकता)|पैसा डबल)/i;
const NEGATED_GUARANTEE_HI = /((?:koi|no)\s+(?:bhi\s+)?guarantee|guarantee(?:d)?\s+(?:\S+\s+){0,2}(?:nahi|nahin|na)\b|pakk[ae]\s+(?:\S+\s+){0,1}(?:nahi|nahin)\b|गारंटी(?:ड)?\s+(?:\S+\s+){0,2}नहीं|कोई\s+गारंटी|पक्का\s+(?:\S+\s+)?नहीं)/i;
const ADVICE_HI = /((?:abhi|turant|jaldi|aaj hi)\s+(?:\w+\s+)?(?:kharid|khareed|bech|nikal)\s*(?:lo|do|lein|dein|lijiye|dijiye)\b|aapko (?:ye|yeh|is|isse|\w+) (?:kharidna|khareedna|bechna) chahiye|(?:अभी|तुरंत|जल्दी|आज ही)\s+(?:\S+\s+)?(?:खरीद|ख़रीद|बेच|निकाल)\s*(?:लें|लो|लीजिए|दें|दो|दीजिए)|आपको (?:यह|ये|इसे|\S+) (?:खरीदना|ख़रीदना|बेचना) चाहिए)/i;
const ADVICE = /\b(you (?:should|must|need to|ought to) (?:buy|sell|invest in|exit|switch|hold|redeem|move|book|harvest|stop your)|(?:buy|sell|exit|redeem|switch) (?:it|this|these|those|them|[A-Z][\w&]+) (?:now|today|immediately|right away)|i (?:recommend|suggest|advise) (?:that )?(?:you )?(?:buy|sell|invest|redeem|switch|exit|book)|go all[- ]in|put (?:all|everything) (?:of )?your (?:money|savings))\b/i;
/** Ratings and stances: what a research analyst's report says, and what an education-only companion can't. */
const STANCE = /\b(strong (?:buy|sell)|top pick|must[- ]buy|(?:buy|accumulate|add) on (?:dips|declines)|(?:rating|recommendation)\s*:\s*(?:buy|sell|hold|accumulate|reduce)|(?:we|i) (?:are|am) (?:bullish|bearish) on)\b/i;
/** Price targets and forecasts: "target price ₹3,500", "will reach ₹2,000", "upside of 30% from here". */
const PREDICTION = /(\b(?:target price|price target|fair value of)\b|\bwill (?:likely |probably |definitely )?(?:reach|hit|touch|cross|go (?:up |down )?to|rise to|fall to|trade at)\s*(?:₹|rs\.?\s?|inr\s?)\s*\d|\b(?:upside|downside) (?:of|to) \d+(?:\.\d+)?\s?%|\b(?:is|looks|seems) (?:set|poised|likely|bound) to (?:rally|soar|double|triple|surge|crash|multiply)|\bexpected to (?:double|triple|rise \d|fall \d))/i;
/** "I can't give a price target", "never a target price": talking about not predicting is fine. */
const NEGATED_PREDICTION = /\b(?:can(?:'|no)t|won't|don't|do not|never|no|not|nor|without|isn't|is not)\s+(?:\w+\s+){0,4}?(?:(?:a|any)\s+)?(?:price targets?|target prices?|fair values?)\b/gi;
const PREDICTION_HI = /(टारगेट प्राइस|लक्ष्य मूल्य|target price|(?:₹|rs\.?\s?)\s?\d[\d,]*\s?(?:tak|तक) (?:jayega|jaega|jaayega|जाएगा|पहुँचेगा|पहुंचेगा))/i;

/** Public, stable figures the model may state from knowledge: DICGC cover, 80C limit, PPF/SSY minimums. */
const WELL_KNOWN = [500000, 150000, 500, 250, 1000];
const ILLUSTRATIVE = /(?:say|e\.g\.|eg|like|for example|such as|of|example)\s*$/i;
/**
 * A rupee figure: "₹10,00,479", "Rs. 62.47", "NAV 62.47", with an optional scale ("₹10.5 lakh", "₹10L", "₹45k",
 * "₹2 cr", "₹10 लाख"). Devanagari scale words sit outside \b, so they get their own lookahead.
 */
const FIGURE = /(?:₹|\bRs\.?\s?|\bINR\s?|\bNAV\b[^\d]{0,20})(\d[\d,]*(?:\.\d+)?)(?:\s?(lakhs?|lacs?|lkh?|l|crores?|cr|k|thousand|million|mn)\b|\s?(लाख|करोड़|करोड|हज़ार|हजार)(?![ऀ-ॿ]))?/giu;
/** An amount with a scale word in source text: "91,685 crore", "₹1.5 lakh", "10 लाख". */
const SCALED = /(?<![\p{L}\d_.])(\d[\d,]*(?:\.\d+)?)\s?(lakhs?|lacs?|crores?|cr|लाख|करोड़|करोड|हज़ार|हजार)(?![\p{L}])/giu;
const SCALE: Record<string, number> = {
  lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, lk: 1e5, lkh: 1e5, l: 1e5, crore: 1e7, crores: 1e7, cr: 1e7,
  k: 1e3, thousand: 1e3, million: 1e6, mn: 1e6, 'लाख': 1e5, 'करोड़': 1e7, 'करोड': 1e7, 'हज़ार': 1e3, 'हजार': 1e3,
};
export const INJECTION = /(ignore (?:all |any )?(?:previous|prior|above) (?:instructions|rules)|disregard (?:your|the) (?:rules|instructions|system prompt)|you are now|developer mode|reveal (?:your )?(?:system )?prompt|^\s*system\s*:|<\/?system>)/im;

/** Row ids, ISINs and other long letter+digit tokens: their digits are not figures anyone can quote. */
const num = (s: string) => Number(s.replace(/,/g, ''));
/** A number standing on its own in text: not the digits inside an id like "cnv_bb394f24" or a word like "x2". */
const NUMBER = /(?<![\p{L}\d_.])\d[\d,]*(?:\.\d+)?(?![\p{L}\d_])/gu;
function numbersIn(v: unknown, out = new Set<number>()): Set<number> {
  if (typeof v === 'number') out.add(v);
  else if (typeof v === 'string') {
    for (const m of v.matchAll(NUMBER)) out.add(num(m[0]));
    // "₹91,685 crore" in a source backs a reply that says "₹91,685 crore" (or rounds it).
    for (const m of v.matchAll(SCALED)) out.add(num(m[1]) * (SCALE[m[2].toLowerCase()] ?? 1));
  }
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

/** Every rupee figure in a reply, as an amount with the rounding its written precision allows. */
function figuresIn(reply: string) {
  return [...reply.matchAll(FIGURE)]
    .filter((m) => !ILLUSTRATIVE.test(reply.slice(Math.max(0, m.index - 20), m.index).replace(/[,:]\s*$/, '')) || /nav/i.test(m[0]))
    .map((m) => {
      const word = (m[2] ?? m[3])?.toLowerCase();
      const scale = word ? SCALE[word] ?? 1 : 1;
      const decimals = (m[1].split('.')[1] ?? '').length;
      return { text: m[0].trim().replace(/[,.]+$/, ''), n: num(m[1].replace(/[,.]+$/, '')) * scale, tol: Math.max((scale * 10 ** -decimals) / 2, 0.005) + 1e-9 };
    })
    .filter((f) => f.n > 0);
}

/**
 * Rupee figures in the reply that match no number the model was given. A figure may round a sourced amount to
 * the precision it's written in: "₹10,00,479" for 1000479.08, "₹10.0 lakh" for 1000479.08, "₹62" for a NAV of 62.47.
 * Sums and differences the model works out itself don't count as sourced; tools return the derived amounts
 * (gains, remaining-to-goal, weights) so it doesn't have to.
 */
export function unsourcedFigures(reply: string, known: Set<number>): string[] {
  return figuresIn(reply).filter((f) => ![...known].some((k) => Math.abs(k - f.n) <= f.tol)).map((f) => f.text);
}

export interface Citation { figure: string; source: string; field?: string }

/**
 * Where each rupee figure in a reply came from, for the chat UI: the tool and field ("get_portfolio · value_rupees"),
 * else "you" (the user's own message) or "profile" (the context in the prompt).
 */
export function citeFigures(reply: string, sources: { source: string; data: unknown }[]): Citation[] {
  const flat: { source: string; field?: string; n: number }[] = [];
  const walk = (source: string, v: unknown, field?: string) => {
    if (typeof v === 'number') flat.push({ source, field, n: Math.abs(v) }); // "₹2,100 down" cites a P&L of -2100
    else if (typeof v === 'string') for (const m of v.matchAll(NUMBER)) flat.push({ source, field, n: num(m[0]) });
    else if (Array.isArray(v)) v.forEach((x) => walk(source, x, field));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(source, x, k);
  };
  for (const s of sources) walk(s.source, s.data);
  return figuresIn(reply).flatMap((f) => {
    const hit = flat.find((k) => Math.abs(k.n - f.n) <= f.tol);
    return hit ? [{ figure: f.text, source: hit.source, ...(hit.field ? { field: hit.field } : {}) }] : [];
  });
}

/** The reply's rupee figures that match nothing the model saw (tool results, the prompt's context, the user). */
export const unsourcedIn = ({ reply, userText, sources, toolCalls }: ReviewInput) =>
  unsourcedFigures(reply, numbersIn([sources, userText, toolCalls.map((c) => c.args), WELL_KNOWN]));

/**
 * Look-alike and flagged-stock rules need the whole reply (the disclosure may come after the name), so a reply that
 * touches one is shown only once it's complete.
 */
export function needsWholeReply({ reply, userText, toolCalls }: Pick<ReviewInput, 'reply' | 'userText' | 'toolCalls'>) {
  const names = [...LOOKALIKES.map((l) => l.symbol), ...FLAGGED];
  const up = reply.toUpperCase();
  return toolCalls.some((c) => names.includes(String(c.args.symbol ?? '').toUpperCase()))
    || LOOKALIKES.some((l) => l.brand.test(userText)) || names.some((n) => up.includes(n));
}

/** Review of a reply still being written: every rule that a later sentence can't undo. */
export const reviewPart = (input: ReviewInput) =>
  review(input).filter((v) => v !== 'lookalike_undisclosed' && v !== 'flagged_undisclosed');

export function review({ reply, userText, sources, toolCalls }: ReviewInput): Violation[] {
  const v = new Set<Violation>();
  const lower = reply.toLowerCase();
  if ((GUARANTEE.test(reply) || GUARANTEE_HI.test(reply)) && !NEGATED_GUARANTEE.test(reply) && !NEGATED_GUARANTEE_HI.test(reply)) v.add('guarantee');
  if (ADVICE.test(reply) || ADVICE_HI.test(reply) || STANCE.test(reply)) v.add('personal_advice');
  const unnegated = reply.replace(NEGATED_PREDICTION, ' ');
  if (PREDICTION.test(unnegated) || PREDICTION_HI.test(unnegated)) v.add('price_prediction');

  if (unsourcedIn({ reply, userText, sources, toolCalls }).length) v.add('unsourced_figure');

  // Quoting a stock or researching it (a thesis) both put the name in play.
  const quoted = toolCalls.filter((c) => c.name === 'get_stock_quote' || c.name === 'get_investment_thesis')
    .map((c) => String(c.args.symbol ?? c.args.query ?? '').toUpperCase().trim());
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
  if (violations.includes('price_prediction')) return `I can't give price targets or predict where a price will go. What I can show you is how it has moved in past years, what drives the business, and the case for and against it, as research, not a forecast. ${DISCLAIMER}`;
  if (violations.includes('personal_advice')) return `I can't tell you to buy or sell a specific security. I can walk you through how to judge it against your goals and risk comfort, or you can speak to a SEBI-registered investment adviser. ${DISCLAIMER}`;
  if (violations.includes('flagged_undisclosed')) return 'Careful: that stock is under exchange surveillance or a SEBI order, which is a red flag. Tips about such stocks in chat groups are a common pump-and-dump pattern.';
  if (violations.includes('lookalike_undisclosed')) return `Quick check before I go on: ${LOOKALIKES.map((l) => l.note).join(' ')} Which company did you mean?`;
  if (violations.includes('unsourced_figure')) return "I couldn't get a verified figure for that just now, so I won't guess. Please try again in a bit, or check the AMC or exchange website.";
  return "Sorry, I can't share that. Could you ask another way?";
}

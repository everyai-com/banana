/**
 * Writes a nudge in Banana's voice: a short card (title + body) and the line Banana opens the call with.
 * The model drafts it from the moment's facts; checkNudge() reviews every draft (no advice, no guarantees or
 * predictions, no figure the facts don't hold, short, not preachy, not alarmist) and a failed or missing draft
 * falls back to a template that passes the same check (evals/nudges.eval.ts proves both).
 */
import type { Env } from '../types';
import { review } from '../agent/policy';
import { PERSONA } from '../agent/prompt';
import type { Kind, Moment } from './detect';

export interface NudgeText { title: string; body: string; opener: string }
export type NudgeIssue =
  | 'guarantee' | 'personal_advice' | 'unsourced_figure' | 'unsourced_number' | 'forbidden_identifier' | 'prompt_leak'
  | 'too_long' | 'preachy' | 'alarmist' | 'prediction' | 'no_question' | 'emoji_in_opener' | 'empty'
  | 'lookalike_undisclosed' | 'flagged_undisclosed';

export const LIMITS = { title: 60, body: 200, opener: 220 };

// ---------- the check ----------

const PREACHY = /it'?s important to|remember (?:that|to)|please note|always consult|you must|you should always|keep in mind that|don'?t forget to|याद रखें कि|ध्यान रखें कि|hamesha dhyan|yaad rakhiye ki/i;
const ALARMIST = /\b(panic|hurry|act (?:now|fast)|don'?t miss|last chance|too late|crash(?:ed|ing|es)?|bloodbath|plunge[ds]?|tank(?:ed|ing)|scary|terrifying|disaster)\b|🚨|😱/i;
const PREDICTION = /\b(will (?:surely |definitely |soon )?(?:recover|bounce(?: back)?|rise|fall|go (?:up|down)|rebound|come back)|bound to|sure to (?:rise|recover|go up)|expected to (?:rise|recover|bounce)|(?:recover|bounce back) soon|zaroor (?:upar|recover))\b/i;
/** Nudges must never push an action on a security: applying to an IPO, stopping a SIP, selling to harvest. */
const PUSH_ACTION = /\b((?:you should|go|must|time to|better|make sure to)\s+(?:apply|subscribe|bid|sell|buy|book|harvest|stop|pause|redeem|switch|exit|top up|increase)|(?:apply|subscribe|sell|buy|redeem|exit|book (?:profits?|gains?|losses?))\s+(?:now|today|asap|right away|before)|stop (?:your|the) sips?|pause (?:your|the) sips?)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;
/** A number, with an optional scale: "₹4,123", "4k", "2.1%", "1.2 lakh". */
const NUMBER = /(\d[\d,]*(?:\.\d+)?)\s?(lakhs?|lacs?|crores?|cr|k|l)?(?![\w])/gi;
const SCALE: Record<string, number> = { lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, l: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, k: 1e3 };

function knownNumbers(v: unknown, out = new Set<number>()): Set<number> {
  if (typeof v === 'number') out.add(Math.abs(v));
  else if (typeof v === 'string') for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(Number(m[0].replace(/,/g, '')));
  else if (Array.isArray(v)) v.forEach((x) => knownNumbers(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => knownNumbers(x, out));
  return out;
}

/** Every number in the text, rupees or percentages or days, must round from a number in the facts. */
export function unsourcedNumbers(text: string, facts: unknown): string[] {
  const known = [...knownNumbers(facts)];
  return [...text.matchAll(NUMBER)].filter((m) => {
    const scale = m[2] ? SCALE[m[2].toLowerCase()] ?? 1 : 1;
    const n = Number(m[1].replace(/,/g, '')) * scale;
    const decimals = (m[1].split('.')[1] ?? '').length;
    const tol = Math.max((scale * 10 ** -decimals) / 2, 0.05) + 1e-9;
    return !known.some((k) => Math.abs(k - n) <= tol);
  }).map((m) => m[0].trim());
}

export function checkNudge(t: NudgeText, facts: unknown): NudgeIssue[] {
  const issues = new Set<NudgeIssue>();
  if (!t.title?.trim() || !t.body?.trim() || !t.opener?.trim()) return ['empty'];
  const all = `${t.title}\n${t.body}\n${t.opener}`;
  // Facts carry signed changes (-6720); the text says "down ₹6,720", so the review matches magnitudes.
  for (const v of review({ reply: all, userText: '', sources: [[...knownNumbers(facts)], facts], toolCalls: [] })) issues.add(v === 'price_prediction' ? 'prediction' : v);
  if (unsourcedNumbers(all, facts).length) issues.add('unsourced_number');
  if (t.title.length > LIMITS.title || t.body.length > LIMITS.body || t.opener.length > LIMITS.opener) issues.add('too_long');
  if (PREACHY.test(all)) issues.add('preachy');
  if (ALARMIST.test(all)) issues.add('alarmist');
  if (PREDICTION.test(all)) issues.add('prediction');
  if (PUSH_ACTION.test(all)) issues.add('personal_advice');
  if (!/\?\s*$/.test(t.opener)) issues.add('no_question');
  if (EMOJI.test(t.opener)) issues.add('emoji_in_opener');
  return [...issues];
}

// ---------- templates ----------

const inr = (n: number) => `₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
const abs = (n: number) => Math.abs(n);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (iso: string | null | undefined) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : 'the target date');
const dayMonth = (iso: string | null | undefined) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '');

/** Deterministic copy for every kind. Used when there's no model, or its draft fails the check. */
/** The news line, as the source reported it. */
const reason = (n: any) => {
  const s = String(n?.why || n?.headline || '').trim().replace(/[.…]+$/, '');
  return s; // kept as written: it usually opens with the company's name

};

export function template(m: Moment, opts: { news?: boolean } = {}): NudgeText {
  const f = m.facts as any;
  const withNews = opts.news !== false;
  switch (m.kind) {
    case 'market_fall': {
      const w = f.biggest_faller;
      const story = withNews && w?.news ? ` ${w.name} led your drop. ${w.news.source}: ${reason(w.news)}.` : '';
      return {
        title: `Markets dipped ${abs(f.index_change_pct)}% today 📉`,
        body: story
          ? `${f.index} −${abs(f.index_change_pct)}%, your stocks −${inr(f.stocks_change_rupees)}.${story} Want the breakdown?`
          : `${f.index} fell ${abs(f.index_change_pct)}% and your stocks are down ${inr(f.stocks_change_rupees)} (${abs(f.stocks_change_pct)}%) today. Dips are part of the ride. Want the quick breakdown?`,
        opener: `Hey! ${f.index} fell ${abs(f.index_change_pct)}% today, and your stocks are down about ${inr(f.stocks_change_rupees)}. Want me to walk you through it?`,
      };
    }
    case 'holding_move': {
      const up = f.direction === 'up';
      const story = withNews && f.news ? reason(f.news) : '';
      return {
        title: `${f.name} ${up ? 'jumped' : 'slipped'} ${abs(f.change_pct)}% today`,
        body: story
          ? `${f.name} ${up ? '+' : '−'}${abs(f.change_pct)}% today (${up ? '+' : '−'}${inr(f.change_rupees)} for you). ${f.news.source}: ${story}. Want the full story?`
          : `${f.name} is ${up ? 'up' : 'down'} ${abs(f.change_pct)}% today, that's ${up ? '+' : '−'}${inr(f.change_rupees)} on your holding. Curious what moved it?`,
        opener: story
          ? `${f.name} ${up ? 'jumped' : 'slipped'} ${abs(f.change_pct)}% today, about ${inr(f.change_rupees)} on your holding. Reports say ${story}. Want me to walk you through it?`
          : `${f.name} ${up ? 'jumped' : 'slipped'} ${abs(f.change_pct)}% today, about ${inr(f.change_rupees)} on your holding. Want me to break down what's going on?`,
      };
    }
    case 'sip_day': {
      const when = f.days_away === 0 ? 'today' : f.days_away === 1 ? 'tomorrow' : `in ${f.days_away} days`;
      const amt = f.monthly_sip_rupees ? ` (${inr(f.monthly_sip_rupees)} a month across your goals)` : '';
      return {
        title: f.days_away === 0 ? 'SIP day 🍌' : `SIP goes out ${when} 🍌`,
        body: `Your SIP goes out ${when}${amt}. Quick balance check so nothing bounces?`,
        opener: `Hi! Your SIP goes out ${when}. Want a quick look at where that money is headed?`,
      };
    }
    case 'salary_day':
      return {
        title: 'Salary day 💸',
        body: f.monthly_sip_rupees
          ? `Salary's in! Your goals have ${inr(f.monthly_sip_rupees)} a month of SIPs lined up. Want to see how they're tracking?`
          : `Salary's in! Want to set up a goal so part of it works for you before the month gets busy?`,
        opener: 'Salary day! Want a quick check on your goals before the month runs away?',
      };
    case 'goal_off_track':
      return {
        title: `${f.goal} is drifting 🎯`,
        body: `At ${inr(f.monthly_sip_rupees)}/month, ${f.goal} looks set for about ${inr(f.projected_rupees)} by ${monthYear(f.target_date)}, short of ${inr(f.target_rupees)}. Want to see what closes the gap?`,
        opener: `Quick one: your ${f.goal} goal looks about ${inr(f.gap_rupees)} short at the current SIP. Want to look at a few ways to close the gap?`,
      };
    case 'tax_harvest':
      return f.long_term_gain_room_rupees > 0
        ? {
          title: 'Tax-harvest window is open 🧾',
          body: `You've got ${inr(f.long_term_gain_room_rupees)} of long-term gains that fit in this year's tax-free limit, and ${f.days_to_fy_end} days till ${dayMonth(f.fy_ends)}. Want a quick explainer on tax harvesting?`,
          opener: `Hey! You still have ${inr(f.exemption_left_rupees)} of tax-free long-term gains left this financial year. Want me to explain how tax harvesting works?`,
        }
        : {
          title: 'Tax-harvest window is open 🧾',
          body: `Booked losses could cut this year's capital gains tax by about ${inr(f.loss_offset_could_save_rupees)}. ${f.days_to_fy_end} days till ${dayMonth(f.fy_ends)}. Want a quick explainer?`,
          opener: `Hey! Your losses this year could offset some capital gains tax. Want me to explain how tax-loss harvesting works?`,
        };
    case 'ipo_open':
      return {
        title: `${f.name} IPO opens today`,
        body: `${f.name}'s IPO is open till ${dayMonth(f.closes)}. IPO days get loud; want a quick explainer on how to size one up?`,
        opener: `${f.name}'s IPO opened today. Want me to explain how IPOs work and what's worth reading in the offer document?`,
      };
  }
}

// ---------- the model ----------

const RULES = `You write Banana's proactive nudges: Banana reaches out first about a moment in the user's money.
Return only JSON: {"title": string, "body": string, "opener": string}.
- title: at most 50 characters, one emoji at most.
- body: the card text, at most 180 characters, two short sentences, ending with a light question offering to talk.
- opener: what Banana says first when the user taps "Talk about it" and a voice call starts. At most 200 characters, spoken style, no emoji, no markdown, ends with one question offering to walk them through it.
- Use only figures from the facts, written as the facts give them (₹ with Indian grouping like ₹4,123, or rounded like ₹4k; percentages as given). No other numbers: no counts, durations or dates the facts don't hold.
- Education only. Never tell them to buy, sell, hold, apply, subscribe, redeem, switch, stop or pause anything. No guarantees, no predictions ("it will recover"), no fear or urgency ("crash", "act now", "don't miss").
- Never preachy: no "it's important to", "remember", "don't forget". Warm, calm, a bit witty.
- Be specific and personal: their own figures, the name of their holding or goal. If the facts carry news, say in a few words what reports say moved it, attributed to the source ("Mint says…"), never as your own claim.
- Language: casual English, or casual Hinglish in Roman letters if the hint says so.`;

export interface WriteOpts { firstName?: string; hinglish?: boolean; fetcher?: typeof fetch }

/** Model draft, checked; template on any failure. Never throws. */
export async function writeNudge(env: Env, m: Moment, opts: WriteOpts = {}): Promise<{ text: NudgeText; writer: 'model' | 'template'; issues?: NudgeIssue[] }> {
  if (!env.CHAT_API_KEY) return { text: safeTemplate(m), writer: 'template' };
  try {
    const url = `${(env.CHAT_API_URL || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
    const res = await (opts.fetcher ?? fetch)(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CHAT_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.CHAT_MODEL || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: `${PERSONA}\n\n${RULES}` },
          { role: 'user', content: JSON.stringify({ moment: m.kind, facts: m.facts, first_name: opts.firstName ?? null, language_hint: opts.hinglish ? 'hinglish' : 'english' }) },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`model ${res.status}`);
    const content = String(((await res.json()) as any).choices?.[0]?.message?.content ?? '');
    const draft = parseDraft(content);
    const issues = draft ? checkNudge(draft, m.facts) : (['empty'] as NudgeIssue[]);
    if (draft && !issues.length) return { text: draft, writer: 'model' };
    return { text: safeTemplate(m), writer: 'template', issues };
  } catch (e) {
    console.error('nudge writer failed', String(e));
    return { text: safeTemplate(m), writer: 'template' };
  }
}

/** The template with the news line, unless that line breaks a rule (too long, a scary word); then without it. */
export function safeTemplate(m: Moment): NudgeText {
  const t = template(m);
  return checkNudge(t, m.facts).length ? template(m, { news: false }) : t;
}

export function parseDraft(content: string): NudgeText | null {
  const json = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
  try {
    const d = JSON.parse(json);
    const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    return { title: s(d.title), body: s(d.body), opener: s(d.opener) };
  } catch { return null; }
}

export const KIND_LABEL: Record<Kind, string> = {
  market_fall: 'Market dip', holding_move: 'Big move', goal_off_track: 'Goal check', sip_day: 'SIP day',
  salary_day: 'Salary day', tax_harvest: 'Tax window', ipo_open: 'IPO',
};

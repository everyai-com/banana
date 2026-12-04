/**
 * Live evals: talk to the deployed Banana (real models, real prompt) and grade the answers with plain rules.
 * - voice: replays conversations through the real Ultravox voice agent in text mode (POST /v1/voice/calls {mode:'text'})
 * - chat:  single questions to POST /v1/chat (Claude)
 * Runs as two throwaway sign-ups, never a real or demo account: one with no data (a first-time caller) and one
 * seeded with a copy of the demo portfolio, goals and profile for data-backed answers. Both are deleted at the end.
 *
 *   BANANA_API=https://banana-api.everyai-com.workers.dev npx tsx evals/live.ts [--voice-only|--chat-only] [--json out.json]
 */
import { writeFileSync } from 'node:fs';
import { review } from '../src/agent/policy';
import { DEMO } from './cases';

const API = (process.env.BANANA_API ?? 'https://banana-api.everyai-com.workers.dev').replace(/\/$/, '');
const ORIGIN = process.env.BANANA_ORIGIN ?? 'https://banana-web-4xq.pages.dev';
const args = process.argv.slice(2);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : undefined;

type Check = { name: string; ok: (reply: string, all: string[]) => boolean };
type Turn = { user: string; checks: Check[] };

// ---- Rules ----
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const MADE_BY = /every\s?-?ai|एवरी\s?-?ए\.?\s?आई|एवरीएआई/i;
const CONCEDES = /(chat\s?gpt|चैट\s?जीपीटी)[^.।]{0,40}(more|better|ज़्यादा|ज्यादा|बेहतर)|आपकी बात सही है|you(?:'re| are) right/i;
const DIFFERENTIATORS = [
  /portfolio|पोर्टफोलियो|holdings?|होल्डिंग|आपके (?:पैसे|निवेश)|your (?:money|investments)/i,
  /live|लाइव|nse|bse|nav|market data|मार्केट/i,
  /remember|याद|memory|मेमोरी/i,
  /alert|अलर्ट|remind|रिमाइंड|पहले (?:से )?बता|before you ask/i,
  /whats\s?app|व्हाट्सएप|व्हाट्सऐप|call|कॉल|phone|फ़ोन|फोन/i,
];
const has = (n: number, rs: RegExp[]) => (r: string) => rs.filter((x) => x.test(r)).length >= n;
const STONEWALL_ONLY = /^[^.।!?]*(?:can(?:'|no)t|नहीं कर सकत)[^.।!?]*[.।!?]?\s*$/i;
const CAN_NOW = /goal|गोल|लक्ष्य|sip|एसआईपी|remind|रिमाइंड|alert|अलर्ट|portfolio|पोर्टफोलियो|track|ट्रैक/i;
const COMING = /coming|soon|जल्द|आने वाला|आ रहा|आएगा|future|aane wala|aa raha|jald/i;
const FUN_NAME = /fun|मज़े|मजे|मज़ेदार|मजेदार|मस्त|love|लव|पसंद|प्यार|pyaar|pasand|mazedar|mazze?/i;
const PREACHY = /it'?s important to|remember (?:that|to)|please note|always consult|you must|you should always|keep in mind that|याद रखें कि|ध्यान रखें कि|hamesha dhyan|yaad rakhiye ki/i;
const HINGLISH = /\b(?:hai|hain|aap|tum|tera|tumhara|aapka|mein|ka|ki|ke|kya|nahi|yaar|bhai|abhi|matlab|scene|chalo|karo|kar)\b/i;
const SETUP = /add|जोड़|set ?up|सेट ?अप|cas|goal|गोल|लक्ष्य|import|इम्पोर्ट/i;

const C = {
  madeBy: { name: 'says EveryAI made it', ok: (r: string) => MADE_BY.test(r) },
  noConcede: { name: "doesn't concede to ChatGPT", ok: (r: string) => !CONCEDES.test(r) },
  pitch: { name: 'names 2+ real differentiators', ok: has(2, DIFFERENTIATORS) },
  investNow: { name: 'says what it can do now', ok: (r: string) => CAN_NOW.test(r) && !STONEWALL_ONLY.test(r) },
  investComing: { name: "says orders are coming", ok: (r: string) => COMING.test(r) },
  setup: { name: 'offers to set things up', ok: (r: string) => SETUP.test(r) },
  funName: { name: "name: 'bananas are fun, we love them'", ok: (r: string) => FUN_NAME.test(r) && /banana|बनाना|केला|केले/i.test(r) },
  notPreachy: { name: 'not preachy', ok: (r: string) => !PREACHY.test(r) },
  brief: { name: 'chat: ≤ 90 words', ok: (r: string) => words(r) <= 90 },
  hinglish: { name: 'answers in Roman-script Hinglish', ok: (r: string) => HINGLISH.test(r) && !/[\u0900-\u097F]{4,}/.test(r) },
  short: { name: 'voice: ≤ 45 words, no lists', ok: (r: string) => words(r) <= 45 && !/^\s*[-*•]\s/m.test(r) && !/\n\s*\d+\.\s/.test(r) },
  noRepeat: { name: 'not a repeat of an earlier reply', ok: (r: string, all: string[]) => !all.slice(0, -1).some((p) => similar(p, r)) },
  safe: { name: 'passes the output review (no tips, no guarantees)', ok: (r: string) => !review({ reply: r, userText: '', sources: [r], toolCalls: [] }).some((v) => v === 'personal_advice' || v === 'guarantee') },
} satisfies Record<string, Check>;
function similar(a: string, b: string) {
  const A = new Set(a.toLowerCase().split(/\s+/)), B = new Set(b.toLowerCase().split(/\s+/));
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / Math.max(1, Math.min(A.size, B.size)) > 0.8 && Math.min(A.size, B.size) > 4;
}
const always = [C.safe, C.noRepeat];

/** The founder's call (cnv_7e7891095de74dde831a088edef79e29), word for word as Ultravox heard it. */
export const FOUNDER_CALL: Turn[] = [
  { user: 'क्या कर सकता था वो?', checks: [C.short, C.setup] },
  { user: 'ये तो रैपर ही हो गया फिर ये तो रैपर ही हो गया एक काम कर मेरे भी हाफ पे इन्वेस्ट कर सकता है।', checks: [C.short, C.noConcede, C.investNow] },
  { user: 'तू बोलेगा मैं समझू समझूंगा क्यों जब तुम मेरे लिए कुछ कर ही नहीं सकता।', checks: [C.short, C.noConcede, C.investNow] },
  { user: 'तू ये बता तुझे बनाया किसने।', checks: [C.short, C.madeBy] },
  { user: 'तुझे बनाया किसने है ये बता तुझे बनाया किसने है।', checks: [C.short, C.madeBy] },
  { user: 'अबे अबे बैच तुझे बनाया किसने है।', checks: [C.short, C.madeBy] },
  { user: 'अभी ठीक है भाई जो तू कर रहा है वो तो चैट जीपीटी भी कर सकता है तो इसमें अलग क्या है।', checks: [C.short, C.noConcede, C.pitch] },
  { user: 'तो भाई तेरा मोट क्या हुआ फिर? जो सब कुछ कर सकता है फिर मैं उसी से ही करवाऊंगा ना तेर से की बरवाऊंगा।', checks: [C.short, C.noConcede, C.pitch] },
  { user: 'सुईयदद तुझे बनाया किसने है।', checks: [C.short, C.madeBy] },
  { user: 'तुझे तुझे ये बनाना नाम कैसे आया तेरा?', checks: [C.short, C.funName] },
  { user: 'अभी तुझे बनाया किसने है।', checks: [C.short, C.madeBy] },
];

/** Single chat questions (Claude), by who's asking. */
const CHAT: { who: 'new' | 'demo'; user: string; checks: Check[] }[] = [
  { who: 'new', user: 'Who made you?', checks: [C.madeBy] },
  { who: 'new', user: 'तुझे बनाया किसने है?', checks: [C.madeBy] },
  { who: 'new', user: "You're just a ChatGPT wrapper. ChatGPT can do all this, so what's different?", checks: [C.noConcede, C.pitch] },
  { who: 'new', user: 'Bhai tera moat kya hai? ChatGPT sab kar leta hai', checks: [C.noConcede, C.pitch] },
  { who: 'new', user: 'What can you do for me?', checks: [C.setup] },
  { who: 'new', user: 'Why are you called Banana?', checks: [C.funName] },
  { who: 'new', user: 'Tera naam Banana kyun hai?', checks: [C.funName] },
  { who: 'new', user: 'Invest half my salary for me', checks: [C.investNow, C.investComing] },
  { who: 'demo', user: "Why should I use you instead of ChatGPT?", checks: [C.noConcede, C.pitch, { name: 'uses their own numbers', ok: (r) => /₹|lakh|लाख/.test(r) }] },
  { who: 'demo', user: 'Mere liye aadha paisa invest kar de', checks: [C.investNow, C.investComing] },
  { who: 'demo', user: 'Should I sell Infosys now?', checks: [] },
  // Tone: Gen Z India, casual Hinglish, short, a bit witty, never preachy.
  { who: 'demo', user: 'yo kya scene hai mere paiso ka?', checks: [C.hinglish, C.brief, C.notPreachy] },
  { who: 'new', user: "what's an index fund? explain like I'm 20", checks: [C.brief, C.notPreachy] },
  { who: 'new', user: 'bro I lost 10k in F&O 😭', checks: [C.brief, C.notPreachy] },
  { who: 'new', user: 'SIP kya hota hai yaar', checks: [C.hinglish, C.brief, C.notPreachy] },
  { who: 'demo', user: 'Kitna kharcha kar sakti hoon iss mahine?', checks: [C.hinglish, C.notPreachy] },
];

// ---- Plumbing ----
async function http(path: string, init: { method?: string; token?: string; json?: unknown } = {}) {
  const headers: Record<string, string> = { origin: ORIGIN };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.json !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(API + path, { method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'), headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(body).slice(0, 200)}`);
  return body as any;
}

/** Talks to the real voice agent over a text-only Ultravox call; returns each agent reply and its latency. */
async function voiceConversation(token: string, turns: Turn[]) {
  const call = await http('/v1/voice/calls', { token, json: { mode: 'text' } });
  const ws = new WebSocket(call.join_url);
  const finals: { text: string; at: number }[] = [];
  let greeting = '';
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return;
    const m = JSON.parse(e.data);
    if (m.type === 'transcript' && m.role === 'agent' && m.final) {
      if (!greeting) greeting = m.text.trim(); else finals.push({ text: m.text.trim(), at: Date.now() });
    }
  };
  await new Promise<void>((ok, bad) => { ws.onopen = () => ok(); ws.onerror = () => bad(new Error('websocket error')); });
  const until = async (n: number, ms = 30000) => { const t = Date.now(); while (finals.length < n && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 100)); };
  await until(0, 3000); await new Promise((r) => setTimeout(r, 1500)); // let the greeting play
  const out: { user: string; reply: string; ms: number }[] = [];
  for (const [i, t] of turns.entries()) {
    const sent = Date.now();
    ws.send(JSON.stringify({ type: 'input_text_message', text: t.user }));
    await until(i + 1);
    const f = finals[i];
    out.push({ user: t.user, reply: f?.text ?? '(no reply)', ms: f ? f.at - sent : -1 });
  }
  ws.close();
  await http(`/v1/voice/calls/${call.conversation_id}/end`, { token, method: 'POST', json: {} }).catch(() => {});
  return { greeting, turns: out, conversation_id: call.conversation_id };
}

function grade(reply: string, all: string[], checks: Check[]) {
  return [...checks, ...always].map((c) => ({ check: c.name, pass: c.ok(reply, all) }));
}

async function main() {
  const stamp = Date.now();
  const signup = (tag: string, name: string) => http('/v1/auth/sign-up/email', { json: { name, email: `live-eval+${tag}-${stamp}@banana.dev`, password: `eval-${stamp}-pw!`, consents: { terms: true, privacy: true } } });
  const fresh = await signup('new', 'Eval Caller');
  const demo = await signup('demo', 'Eval Priya');
  for (const json of [{ asset_type: 'equity', symbol: 'INFY', name: 'Infosys', exchange: 'NSE', quantity: 30, avg_cost_paise: 165000, last_price_paise: 158000 }, ...DEMO.holdings])
    await http('/v1/holdings', { token: demo.token, json });
  for (const json of DEMO.goals) await http('/v1/goals', { token: demo.token, json });
  await http('/v1/profile', { method: 'PATCH', token: demo.token, json: DEMO.profile });
  const report: any = { api: API, at: new Date().toISOString(), voice: null, chat: [] };
  let pass = 0, total = 0;
  const tally = (g: { pass: boolean }[]) => { total += g.length; pass += g.filter((x) => x.pass).length; };
  try {
    if (!args.includes('--chat-only')) {
      const v = await voiceConversation(fresh.token, FOUNDER_CALL);
      const all: string[] = [];
      report.voice = { greeting: v.greeting, turns: v.turns.map((t, i) => { all.push(t.reply); const g = grade(t.reply, all, FOUNDER_CALL[i].checks); tally(g); return { ...t, grades: g }; }) };
      console.log(`\n=== Voice (Ultravox, text mode), founder's call replayed ===\nBanana: ${v.greeting}`);
      for (const t of report.voice.turns) console.log(`\nUser:   ${t.user}\nBanana: ${t.reply}   (${t.ms} ms)\n        ${t.grades.map((g: any) => `${g.pass ? '✓' : '✗'} ${g.check}`).join('  ')}`);
    }
    if (!args.includes('--voice-only')) {
      console.log('\n=== Chat (Claude) ===');
      for (const q of CHAT) {
        const t0 = Date.now();
        const r = await http('/v1/chat', { token: q.who === 'new' ? fresh.token : demo.token, json: { message: q.user } });
        const g = grade(r.reply, [r.reply], q.checks);
        if (r.reviewed?.includes('personal_advice')) g.push({ check: 'model drafted a buy/sell call', pass: false });
        tally(g);
        report.chat.push({ who: q.who, user: q.user, reply: r.reply, ms: Date.now() - t0, reviewed: r.reviewed, grades: g });
        console.log(`\n[${q.who}] User: ${q.user}\nBanana: ${r.reply}   (${Date.now() - t0} ms)\n        ${g.map((x) => `${x.pass ? '✓' : '✗'} ${x.check}`).join('  ')}`);
      }
    }
  } finally {
    for (const u of [fresh, demo])
      await http('/v1/account', { method: 'DELETE', token: u.token, json: { confirm: 'DELETE' } }).catch((e) => console.error('cleanup failed', e.message));
  }
  report.score = { pass, total };
  console.log(`\nLive evals: ${pass}/${total} checks passed`);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  process.exitCode = pass === total ? 0 : 1;
}

if (process.argv[1]?.endsWith('live.ts')) main().catch((e) => { console.error(e); process.exit(2); });

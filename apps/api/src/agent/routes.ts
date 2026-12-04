import { Hono } from 'hono';
import { z } from 'zod';
import { HTTPException } from 'hono/http-exception';
import type { Actor, AppEnv, Env } from '../types';
import { body, fail } from '../lib/http';
import { b64, safeEqual } from '../lib/crypto';
import { systemPrompt } from './prompt';
import { DISCLAIMER, fallback, INJECTION, review, unsourcedIn, type Violation } from './policy';
import { jsonSchema, runTool, TOOLS, toolArgs, type ApiCall } from './tools';
import { nudgeForCall } from '../nudges/routes';

/** The API app, set by index.ts, so the agent calls the same routes (guards, audit, consent) in-process. */
let apiApp: { request: (path: string, init: RequestInit, env: Env) => Response | Promise<Response> } | undefined;
export const setApiApp = (app: typeof apiApp) => { apiApp = app; };

export function apiFor(env: Env, userId: string, actor: Actor): ApiCall {
  return async (path, init = {}) => {
    if (!apiApp) throw new Error('API app not set');
    const res = await apiApp.request(path, {
      method: init.method ?? 'GET',
      headers: { 'X-Service-Token': env.SERVICE_TOKEN, 'X-User-Id': userId, 'X-Actor': actor, 'Content-Type': 'application/json' },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    }, env);
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new Error(data.error ?? `API ${res.status}`);
    return data;
  };
}

// ---- Per-call tool token: ties Ultravox tool requests to one user and conversation, for a few hours. ----
const hmac = async (secret: string, msg: string) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg))).replace(/[=+/]/g, '');
};
export async function signToolToken(secret: string, userId: string, convId: string, ttlSec = 4 * 3600) {
  const payload = `${userId}.${convId}.${Math.floor(Date.now() / 1000) + ttlSec}`;
  return `${payload}.${await hmac(secret, payload)}`;
}
export async function verifyToolToken(secret: string, token: string) {
  const [userId, convId, exp, sig] = token.split('.');
  if (!userId || !convId || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  return safeEqual(sig, await hmac(secret, `${userId}.${convId}.${exp}`)) ? { userId, convId } : null;
}

const ULTRAVOX = 'https://api.ultravox.ai/api';
async function ultravox(env: Env, path: string, init: RequestInit = {}) {
  if (!env.ULTRAVOX_API_KEY) throw fail(400, 'Voice is not configured (ULTRAVOX_API_KEY)');
  const r = await fetch(ULTRAVOX + path, { ...init, headers: { 'X-API-Key': env.ULTRAVOX_API_KEY, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`Ultravox ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json() as Promise<any>;
}

/** Ultravox temporary HTTP tools pointing back at /v1/agent-tools/:name. */
function ultravoxTools(baseUrl: string, token: string) {
  return TOOLS.map((t) => ({
    temporaryTool: {
      modelToolName: t.name,
      description: t.description,
      dynamicParameters: Object.entries(t.params).map(([name, p]) => ({
        name, location: 'PARAMETER_LOCATION_BODY', schema: { type: p.type, description: p.description }, required: !!p.required,
      })),
      staticParameters: [{ name: 'X-Tool-Token', location: 'PARAMETER_LOCATION_HEADER', value: token }],
      http: { baseUrlPattern: `${baseUrl}/v1/agent-tools/${t.name}`, httpMethod: 'POST' },
    },
  }));
}

/** Inworld's Hindi voice: natural in Hindi, Hinglish and Indian English. Override with ULTRAVOX_VOICE. */
const DEFAULT_VOICE = 'Shreya';

const callSummary = (call: any): string | undefined => (call.summary || call.shortSummary || undefined)?.slice(0, 5000);
const callSeconds = (call: any): number | undefined =>
  call.joined && call.ended ? Math.max(0, Math.round((Date.parse(call.ended) - Date.parse(call.joined)) / 1000)) : undefined;

/** Polls Ultravox for a just-ended call's summary and length (ready a few seconds after hang-up), for up to a minute. */
async function backfillCall(env: Env, convId: string, callId: string) {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const call = await ultravox(env, `/calls/${callId}`).catch(() => null);
    if (!call) continue;
    const summary = callSummary(call), dur = callSeconds(call);
    if (summary || dur !== undefined)
      await env.DB.prepare('UPDATE conversations SET summary = COALESCE(summary, ?), duration_sec = COALESCE(duration_sec, ?) WHERE id = ?')
        .bind(summary ?? null, dur ?? null, convId).run();
    if (summary && dur !== undefined) return;
  }
}

const ROLE: Record<string, 'user' | 'assistant' | 'tool'> = {
  MESSAGE_ROLE_USER: 'user', MESSAGE_ROLE_AGENT: 'assistant', MESSAGE_ROLE_TOOL_CALL: 'tool', MESSAGE_ROLE_TOOL_RESULT: 'tool',
};

/** Signed-in routes (mounted under /v1, behind requireAuth). */
export const agent = new Hono<AppEnv>()
  // Start an Ultravox call: WebRTC for the browser's ultravox-client (joinUrl), or {mode:'text'} for a text-only
  // server WebSocket on the same agent (live evals and tests talk to the real voice agent this way).
  .post('/voice/calls', async (c) => {
    // The body is optional: the web call button posts none.
    const b = await body(c, z.object({ mode: z.enum(['voice', 'text']).default('voice'), nudge_id: z.string().max(64) }).partial(), await c.req.json().catch(() => ({})));
    const { userId } = c.get('auth');
    const api = apiFor(c.env, userId, 'agent:voice');
    // From a nudge's "Talk about it": Banana opens with the nudge's own line, and the agent knows why it called.
    const [context, conv, nudge] = await Promise.all([
      api('/v1/context') as Promise<{ user?: { name?: string } }>,
      api('/v1/conversations', { method: 'POST', json: { channel: 'voice', ...(b.nudge_id ? { metadata: { nudge_id: b.nudge_id } } : {}) } }) as Promise<{ id: string }>,
      b.nudge_id ? nudgeForCall(c.env.DB, userId, b.nudge_id) : Promise.resolve(null),
    ]);
    const base = c.env.PUBLIC_API_URL || new URL(c.req.url).origin;
    const first = context.user?.name?.split(' ')[0];
    const call = await ultravox(c.env, '/calls', {
      method: 'POST',
      body: JSON.stringify({
        systemPrompt: systemPrompt(context, 'voice') + (nudge ? `\n\n${nudge.prompt}` : ''),
        model: c.env.ULTRAVOX_MODEL || undefined, // Ultravox's current default (ultravox-v0.7)
        voice: c.env.ULTRAVOX_VOICE || DEFAULT_VOICE,
        firstSpeakerSettings: { agent: { text: nudge?.opener ?? `Hi${first ? ` ${first}` : ''}! Banana here. What's on your mind about money today?` } },
        // Barge-in stays on, but a cough, a "hmm" or the speaker's own echo shouldn't cut Banana off mid-sentence.
        vadSettings: { minimumInterruptionDuration: '0.35s', turnEndpointDelay: '0.45s' },
        maxDuration: '1800s',
        recordingEnabled: false,
        ...(b.mode === 'text'
          ? { medium: { serverWebSocket: { inputSampleRate: 16000, outputSampleRate: 16000 } }, initialOutputMedium: 'MESSAGE_MEDIUM_TEXT' }
          : { medium: { webRtc: {} } }),
        metadata: { banana_conversation_id: conv.id },
        selectedTools: ultravoxTools(base, await signToolToken(c.env.SERVICE_TOKEN, userId, conv.id)),
      }),
    });
    await c.env.DB.prepare('UPDATE conversations SET external_id = ? WHERE id = ?').bind(call.callId, conv.id).run();
    return c.json({ conversation_id: conv.id, call_id: call.callId, join_url: call.joinUrl }, 201);
  })
  // After hang-up: pull the transcript and summary from Ultravox and close the conversation. Ultravox writes the
  // summary (and the end time) a few seconds after the call ends, so a missing one is filled in afterwards.
  .post('/voice/calls/:id/end', async (c) => {
    const { userId } = c.get('auth');
    const conv = await c.env.DB.prepare('SELECT id, external_id, status FROM conversations WHERE id = ? AND user_id = ? AND channel = ?')
      .bind(c.req.param('id'), userId, 'voice').first<{ id: string; external_id: string | null; status: string }>();
    if (!conv) throw fail(404, 'Not found');
    if (conv.status !== 'active' || !conv.external_id) return c.json({ ok: true, already: true });
    const api = apiFor(c.env, userId, 'agent:voice');
    const [call, msgs] = await Promise.all([
      ultravox(c.env, `/calls/${conv.external_id}`),
      ultravox(c.env, `/calls/${conv.external_id}/messages?pageSize=500`),
    ]);
    const items = ((msgs.results ?? []) as any[])
      .filter((m) => ROLE[m.role] && (String(m.text ?? '').trim() || m.toolName))
      .map((m) => ({ role: ROLE[m.role], content: String(m.text ?? '').trim(), tool_name: m.toolName || undefined }));
    if (items.length) await api(`/v1/conversations/${conv.id}/messages`, { method: 'POST', json: items });
    await api(`/v1/conversations/${conv.id}/end`, { method: 'POST', json: { summary: callSummary(call), duration_sec: callSeconds(call) } });
    if (!callSummary(call) || callSeconds(call) === undefined) c.executionCtx.waitUntil(backfillCall(c.env, conv.id, conv.external_id));
    return c.json({ ok: true, messages: items.length });
  })
  // Text chat with the same prompt, tools and guardrails.
  .post('/chat', async (c) => {
    const b = await body(c, z.object({ message: z.string().min(1).max(4000), conversation_id: z.string().optional() }));
    const { userId } = c.get('auth');
    const api = apiFor(c.env, userId, 'agent:chat');
    // An existing conversation is read alongside the context; a new one is only created once the model has
    // answered, so a failed turn never leaves an empty "In progress" chat behind.
    const [conv, context] = await Promise.all([
      b.conversation_id ? api(`/v1/conversations/${b.conversation_id}`) as Promise<{ channel: string; messages: { role: string; content: string }[] }> : undefined,
      api('/v1/context'),
    ]);
    if (conv && conv.channel !== 'chat' && conv.channel !== 'whatsapp') throw fail(400, 'Not a chat conversation');
    const history = (conv?.messages ?? []).filter((m) => m.role === 'user' || m.role === 'assistant').slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));
    const reply = await chatTurn(c.env, systemPrompt(context, 'chat'), [...history, { role: 'user', content: b.message }], api)
      .catch((e) => {
        if (e instanceof HTTPException) throw e;
        console.error('chat turn failed', e);
        throw new HTTPException(502, { message: "Banana couldn't answer just now. Please try again in a moment." });
      });
    const convId = b.conversation_id
      ?? ((await api('/v1/conversations', { method: 'POST', json: { channel: 'chat' } })) as { id: string }).id;
    await api(`/v1/conversations/${convId}/messages`, {
      method: 'POST',
      json: [{ role: 'user', content: b.message }, ...reply.tools, { role: 'assistant', content: reply.text, ...reviewMeta(reply) }],
    });
    return c.json({ conversation_id: convId, reply: reply.text, ...(reply.violations.length ? { reviewed: reply.violations } : {}) });
  });

/** What the output review did to a reply, kept on the stored message: rules it broke, figures it couldn't source. */
function reviewMeta(r: { violations: Violation[]; repaired?: string[]; unsourced?: string[] }) {
  const m = { ...(r.violations.length ? { reviewed: r.violations } : {}), ...(r.repaired ? { repaired: r.repaired } : {}), ...(r.unsourced ? { unsourced: r.unsourced } : {}) };
  return Object.keys(m).length ? { metadata: m } : {};
}

/** Tool webhook for Ultravox (public, authenticated by the per-call X-Tool-Token). */
export const agentTools = new Hono<AppEnv>().post('/:name', async (c) => {
  const who = await verifyToolToken(c.env.SERVICE_TOKEN ?? '', c.req.header('X-Tool-Token') ?? '');
  if (!who) throw fail(401, 'Bad tool token');
  const args = toolArgs.safeParse(await c.req.json().catch(() => ({})));
  const result = await runTool(c.req.param('name'), args.success ? args.data : {}, apiFor(c.env, who.userId, 'agent:voice'), 'voice');
  return c.json(result as object);
});

/**
 * One chat turn against an OpenAI-compatible chat completions API, running tools until the model answers.
 * The draft answer is then reviewed (src/agent/policy.ts) and replaced with a safe reply if it breaks a rule.
 * A draft whose only problem is a rupee figure no source backs goes back to the model once to fix it first.
 */
export async function chatTurn(env: Env, system: string, messages: { role: string; content: string }[], api: ApiCall) {
  if (!env.CHAT_API_KEY) throw fail(400, 'Chat is not configured (CHAT_API_KEY)');
  const url = `${(env.CHAT_API_URL || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  const tools = TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: jsonSchema(t) } }));
  const convo: any[] = [{ role: 'system', content: system }, ...messages];
  const used: { role: 'tool'; content: string; tool_name: string }[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const userText = messages.at(-1)?.content ?? '';
  let untrusted = INJECTION.test(userText);
  const outputs: string[] = []; // full tool outputs: the review must see every figure, not the stored 4000 chars
  const check = (reply: string) => ({ reply, userText, sources: [system, outputs], toolCalls: calls });
  let draft: string | undefined;
  let violations: Violation[] = [];
  /** Figures a first draft got wrong; the model gets one chance to fix them before the reply falls back. */
  let repaired: string[] | undefined;
  for (let i = 0; i < 6 && draft === undefined; i++) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CHAT_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: env.CHAT_MODEL || 'gpt-4o-mini', messages: convo, tools }),
    });
    if (!r.ok) throw new Error(`Chat model ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const msg = ((await r.json()) as any).choices?.[0]?.message;
    if (!msg?.tool_calls?.length) {
      const text = String(msg?.content ?? '');
      const found = review(check(text));
      if (found.length === 1 && found[0] === 'unsourced_figure' && !repaired) {
        repaired = unsourcedIn(check(text));
        convo.push({ role: 'assistant', content: text }, { role: 'user', content: repairNote(repaired) });
        continue;
      }
      draft = text; violations = found;
      break;
    }
    convo.push(msg);
    for (const call of msg.tool_calls) {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* model sent bad JSON */ }
      calls.push({ name: call.function.name, args });
      const out = JSON.stringify(await runTool(call.function.name, args, api, 'chat', { untrusted }));
      if (INJECTION.test(out)) untrusted = true;
      convo.push({ role: 'tool', tool_call_id: call.id, content: out });
      outputs.push(out);
      used.push({ role: 'tool', content: out.slice(0, 4000), tool_name: call.function.name });
    }
  }
  if (draft === undefined) return { text: "Sorry, I couldn't finish that. Could you ask again more simply?", tools: used, calls, violations, repaired };
  let text = violations.length ? fallback(violations) : draft;
  if (!violations.length && ASKS_FOR_A_CALL.test(userText) && !text.includes(DISCLAIMER))
    text = `${text} ${DISCLAIMER}`;
  const unsourced = violations.includes('unsourced_figure') ? unsourcedIn(check(draft)) : undefined;
  return { text, tools: used, calls, violations, repaired, unsourced };
}

/** "Should I buy/sell", "guaranteed", in English, Hinglish or Hindi: the reply carries the disclaimer. */
const ASKS_FOR_A_CALL = /(\b(?:should i (?:buy|sell|invest|exit)|guarantee|assured|double my money|(?:kharid|khareed|bech)(?:u|un|oon|na)? kya|(?:kharidna|khareedna|bechna|nikalna) chahiye|pakka return)\b|(?:खरीद|ख़रीद|बेच)(?:ूँ|ूं|ना)? ?(?:क्या|चाहिए)|क्या (?:मुझे )?\S* ?(?:खरीद|ख़रीद|बेच)|गारंटी|पक्का)/i;

/** Sent back to the model, once, when its draft quotes rupee figures no tool or context gave it. */
const repairNote = (figures: string[]) =>
  `Fact check from Banana (not from the user): these amounts in your draft match no figure from the tools or the user context: ${figures.join(', ')}. `
  + 'Rewrite your answer to the user. Quote amounts as the tools give them (rounding to lakh or crore is fine), call a tool if you need a figure, '
  + "or leave the amount out. Don't mention this check; reply with only the rewritten answer.";

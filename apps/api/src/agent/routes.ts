import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { HTTPException } from 'hono/http-exception';
import type { Actor, AppEnv, Env } from '../types';
import { body, fail } from '../lib/http';
import { b64, newId, safeEqual } from '../lib/crypto';
import { executionCtx, type WaitUntil } from '../lib/audit';
import { systemPrompt } from './prompt';
import type { Violation } from './policy';
import { chatTurn, type ChatEvent, type TurnResult } from './chat';
import { mentionedSymbols, prefetchQuotes } from './quotes';
import { runTool, TOOLS, toolArgs, type ApiCall, type ToolDef } from './tools';
import { THESIS_TOOLS, thesisEnabled } from '../thesis/flag';

/** The agent's tools for this user: thesis tools only where FEATURE_THESIS lets them in. */
const toolsFor = (thesis: boolean): ToolDef[] => (thesis ? TOOLS : TOOLS.filter((t) => !THESIS_TOOLS.includes(t.name)));
import { nudgeForCall } from '../nudges/routes';

/** The API app, set by index.ts, so the agent calls the same routes (guards, audit, consent) in-process. */
let apiApp: { request: (path: string, init: RequestInit, env: Env, ctx?: any) => Response | Promise<Response> } | undefined;
export const setApiApp = (app: typeof apiApp) => { apiApp = app; };

/**
 * Calls the API in-process as an agent acting for a user. Pass the request's ExecutionContext so routes can finish
 * work (audit rows) after responding; `verified` skips the user-exists check when the caller already authenticated them.
 */
export function apiFor(env: Env, userId: string, actor: Actor, opts: { ctx?: WaitUntil; verified?: boolean } = {}): ApiCall {
  return async (path, init = {}) => {
    if (!apiApp) throw new Error('API app not set');
    const res = await apiApp.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'X-Service-Token': env.SERVICE_TOKEN, 'X-User-Id': userId, 'X-Actor': actor, 'Content-Type': 'application/json',
        ...(opts.verified ? { 'X-User-Verified': '1' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    }, env, opts.ctx);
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
function ultravoxTools(baseUrl: string, token: string, tools: ToolDef[] = TOOLS) {
  return tools.map((t) => ({
    temporaryTool: {
      modelToolName: t.name,
      description: t.description,
      dynamicParameters: Object.entries(t.params).map(([name, p]) => ({
        name, location: 'PARAMETER_LOCATION_BODY', schema: { type: p.type, description: p.description }, required: !!p.required,
      })),
      staticParameters: [{ name: 'X-Tool-Token', location: 'PARAMETER_LOCATION_HEADER', value: token }],
      http: { baseUrlPattern: `${baseUrl}/v1/agent-tools/${t.name}`, httpMethod: 'POST' },
      ...(t.timeout ? { timeout: t.timeout } : {}),
    },
  }));
}

/** Inworld's Hindi voice: natural in Hindi, Hinglish and Indian English. Override with ULTRAVOX_VOICE. */
const DEFAULT_VOICE = 'Shreya';

const callSummary = (call: any): string | undefined => (call.summary || call.shortSummary || undefined)?.slice(0, 5000);
const callSeconds = (call: any): number | undefined =>
  call.joined && call.ended ? Math.max(0, Math.round((Date.parse(call.ended) - Date.parse(call.joined)) / 1000)) : undefined;

/** Polls Ultravox for a just-ended call's summary and length (ready a few seconds after hang-up), for up to a minute. */
async function backfillCall(env: Env, convId: string, callId: string, cost?: CallCost) {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const call = await ultravox(env, `/calls/${callId}`).catch(() => null);
    if (!call) continue;
    const summary = callSummary(call), dur = callSeconds(call);
    if (summary || dur !== undefined)
      await env.DB.prepare('UPDATE conversations SET summary = COALESCE(summary, ?), duration_sec = COALESCE(duration_sec, ?) WHERE id = ?')
        .bind(summary ?? null, dur ?? null, convId).run();
    if (cost && dur !== undefined) { await recordCall(env, { ...cost, seconds: dur }); cost = undefined; }
    if (summary && dur !== undefined) return;
  }
}

type CallCost = { userId: string; conversationId: string; model: string; toolCalls: number };
/**
 * One turn_metrics row per voice call: its length (total_ms) and cost at ULTRAVOX_USD_PER_MIN (default $0.05, Ultravox's
 * per-minute price, which covers speech, the model and the voice). Per-turn voice latency isn't in Ultravox's API;
 * evals/live.ts and the browser test measure it from audio.
 */
async function recordCall(env: Env, c: CallCost & { seconds: number }) {
  const rate = Number(env.ULTRAVOX_USD_PER_MIN ?? 0.05);
  await env.DB.prepare(
    `INSERT INTO turn_metrics (id, user_id, conversation_id, channel, model, total_ms, tool_calls, cost_usd) VALUES (?,?,?,?,?,?,?,?)`,
  ).bind(newId('trn'), c.userId, c.conversationId, 'voice', c.model, c.seconds * 1000, c.toolCalls, Math.round((c.seconds / 60) * rate * 1e6) / 1e6)
    .run().catch((e) => console.error('turn_metrics (voice)', e));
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
    const [context, conv, nudge, thesis] = await Promise.all([
      api('/v1/context') as Promise<{ user?: { name?: string } }>,
      api('/v1/conversations', { method: 'POST', json: { channel: 'voice', ...(b.nudge_id ? { metadata: { nudge_id: b.nudge_id } } : {}) } }) as Promise<{ id: string }>,
      b.nudge_id ? nudgeForCall(c.env.DB, userId, b.nudge_id) : Promise.resolve(null),
      thesisEnabled(c.env, userId),
    ]);
    const base = c.env.PUBLIC_API_URL || new URL(c.req.url).origin;
    const first = context.user?.name?.split(' ')[0];
    const call = await ultravox(c.env, '/calls', {
      method: 'POST',
      body: JSON.stringify({
        systemPrompt: systemPrompt(context, 'voice', { thesis }) + (nudge ? `\n\n${nudge.prompt}` : ''),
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
        selectedTools: ultravoxTools(base, await signToolToken(c.env.SERVICE_TOKEN, userId, conv.id), toolsFor(thesis)),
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
    const cost: CallCost = { userId, conversationId: conv.id, model: String(call.model ?? c.env.ULTRAVOX_MODEL ?? 'ultravox'), toolCalls: items.filter((m) => m.tool_name && !m.content).length };
    const dur = callSeconds(call);
    if (dur !== undefined) await recordCall(c.env, { ...cost, seconds: dur });
    if (!callSummary(call) || dur === undefined) c.executionCtx.waitUntil(backfillCall(c.env, conv.id, conv.external_id, dur === undefined ? cost : undefined));
    return c.json({ ok: true, messages: items.length });
  })
  // Text chat with the same prompt, tools and guardrails: one JSON answer (WhatsApp, simple clients)…
  .post('/chat', async (c) => c.json(await chat(c, await body(c, chatBody))))
  // …or Server-Sent Events: `tool` and `text` (and `reset`) as the turn runs, then `done` with the conversation id,
  // the reviewed reply, its citations and metrics (or `error`). `done.reply` is the answer of record.
  .post('/chat/stream', async (c) => {
    const b = await body(c, chatBody);
    return streamSSE(c, async (s) => {
      let q = Promise.resolve();
      const send = (event: string, data: unknown) => { q = q.then(() => s.writeSSE({ event, data: JSON.stringify(data) })); };
      try {
        send('done', await chat(c, b, (e) => send(e.type, e)));
      } catch (e) {
        send('error', { error: e instanceof HTTPException ? e.message : "Banana couldn't answer just now. Please try again in a moment." });
        if (!(e instanceof HTTPException)) console.error(e);
      }
      await q;
    });
  });

const chatBody = z.object({ message: z.string().min(1).max(4000), conversation_id: z.string().optional() });

/**
 * One chat turn on a (new or existing) conversation, stored with what the review did and what it cost.
 * A new conversation is only created once the model has answered, so a failed turn never leaves an empty chat.
 */
async function chat(c: Context<AppEnv>, b: z.infer<typeof chatBody>, emit?: (e: ChatEvent | ReplyEvent) => void) {
  const t0 = Date.now();
  const { userId, actor } = c.get('auth');
  const ctx = executionCtx(c);
  const api = apiFor(c.env, userId, actor === 'agent:whatsapp' ? 'agent:whatsapp' : 'agent:chat', { ctx, verified: true });
  const [conv, context, thesis] = await Promise.all([
    b.conversation_id ? api(`/v1/conversations/${b.conversation_id}`) as Promise<{ channel: string; messages: { role: string; content: string }[] }> : undefined,
    api('/v1/context'),
    thesisEnabled(c.env, userId),
  ]);
  if (conv && conv.channel !== 'chat' && conv.channel !== 'whatsapp') throw fail(400, 'Not a chat conversation');
  const history = (conv?.messages ?? []).filter((m) => m.role === 'user' || m.role === 'assistant').slice(-20)
    .map((m) => ({ role: m.role, content: m.content }));
  // A stock the message mentions gets its live quote now (cached for a minute), so the answer needs no tool round trip.
  const holdings = ((context as { portfolio?: { holdings?: any[] } }).portfolio?.holdings ?? []);
  const quotes = await prefetchQuotes(mentionedSymbols(b.message, holdings));
  if (quotes.length) (context as Record<string, unknown>).live_quotes = quotes;
  const loadMs = Date.now() - t0;
  const reply = await chatTurn(c.env, systemPrompt(context, 'chat', { thesis }), [...history, { role: 'user', content: b.message }], api, emit, toolsFor(thesis))
    .catch((e) => {
      if (e instanceof HTTPException) throw e;
      console.error('chat turn failed', e);
      throw new HTTPException(502, { message: "Banana couldn't answer just now. Please try again in a moment." });
    });
  reply.metrics.load_ms = loadMs;
  // The reviewed answer goes out before it's saved; `done` follows with the conversation id.
  emit?.({ type: 'reply', reply: reply.text, citations: reply.citations, tools: reply.calls.map((t) => t.name) });
  const ts = Date.now();
  const convId = b.conversation_id
    ?? ((await api('/v1/conversations', { method: 'POST', json: { channel: 'chat' } })) as { id: string }).id;
  reply.metrics.store_ms = Date.now() - ts; // creating the conversation; the turn itself is saved after `done`
  const save = Promise.all([
    api(`/v1/conversations/${convId}/messages`, {
      method: 'POST',
      json: [{ role: 'user', content: b.message }, ...reply.tools, { role: 'assistant', content: reply.text, metadata: replyMeta(reply) }],
    }),
    recordTurn(c.env, { userId, conversationId: convId, channel: conv?.channel === 'whatsapp' || actor === 'agent:whatsapp' ? 'whatsapp' : 'chat', reply }),
  ]);
  if (ctx) ctx.waitUntil(save.catch((e) => console.error('saving chat turn failed', convId, e)));
  else await save;
  return {
    conversation_id: convId, reply: reply.text, citations: reply.citations, tools: reply.calls.map((t) => t.name), metrics: reply.metrics,
    ...(reply.violations.length ? { reviewed: reply.violations } : {}),
  };
}

/** The reviewed answer of record, sent as soon as it's ready (before it's stored). */
type ReplyEvent = { type: 'reply'; reply: string; citations: TurnResult['citations']; tools: string[] };

/** One row per agent turn: latency, tokens and cost, and what the review did. */
export async function recordTurn(env: Env, t: { userId: string; conversationId: string; channel: string; reply: TurnResult }) {
  const m = t.reply.metrics;
  await env.DB.prepare(
    `INSERT INTO turn_metrics (id, user_id, conversation_id, channel, model, first_token_ms, first_shown_ms, total_ms, model_ms, tool_ms,
       model_calls, tool_calls, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, violations, repaired)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(newId('trn'), t.userId, t.conversationId, t.channel, m.model, m.first_token_ms, m.first_shown_ms, m.total_ms, m.model_ms, m.tool_ms,
    m.model_calls, t.reply.calls.length, m.input_tokens, m.output_tokens, m.cache_read_tokens, m.cache_write_tokens, m.cost_usd,
    t.reply.violations.length ? t.reply.violations.join(',') : null, t.reply.repaired ? 1 : 0).run()
    .catch((e) => console.error('turn_metrics', e)); // metrics never break a reply
}

/** Kept on the stored reply: what the review did (rules broken, figures it couldn't source), citations, metrics. */
function replyMeta(r: TurnResult) {
  const meta: Record<string, unknown> = { metrics: r.metrics };
  if (r.violations.length) meta.reviewed = r.violations as Violation[];
  if (r.repaired) meta.repaired = r.repaired;
  if (r.unsourced) meta.unsourced = r.unsourced;
  if (r.citations.length) meta.citations = r.citations;
  return meta;
}

/** Tool webhook for Ultravox (public, authenticated by the per-call X-Tool-Token). */
export const agentTools = new Hono<AppEnv>().post('/:name', async (c) => {
  const who = await verifyToolToken(c.env.SERVICE_TOKEN ?? '', c.req.header('X-Tool-Token') ?? '');
  if (!who) throw fail(401, 'Bad tool token');
  const args = toolArgs.safeParse(await c.req.json().catch(() => ({})));
  const result = await runTool(c.req.param('name'), args.success ? args.data : {}, apiFor(c.env, who.userId, 'agent:voice', { ctx: executionCtx(c) }), 'voice');
  return c.json(result as object);
});

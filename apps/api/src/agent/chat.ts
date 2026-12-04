/**
 * One text-chat turn on Claude (Anthropic Messages API, streamed), running tools until the model answers.
 * The answer is reviewed (./policy.ts) as it streams: text reaches the user a sentence at a time, and only once
 * everything up to that sentence passes the review. A draft whose only problem is an unsourced rupee figure goes
 * back to the model once; any other broken rule replaces the reply with a safe fallback.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Env } from '../types';
import { fail } from '../lib/http';
import { citeFigures, DISCLAIMER, fallback, INJECTION, needsWholeReply, review, reviewPart, unsourcedIn, type Citation, type Violation } from './policy';
import { jsonSchema, runTool, TOOLS, type ApiCall, type ToolDef } from './tools';

/** What the UI hears while a turn runs. */
export type ChatEvent =
  | { type: 'tool'; name: string; status: 'running' | 'done' | 'error' }
  | { type: 'text'; delta: string }
  /** Drop the text shown so far: the draft is being rewritten. */
  | { type: 'reset' };

export interface TurnMetrics {
  model: string;
  /** From the request to the model's first word, and to the first word the user saw (after review). */
  first_token_ms: number | null;
  first_shown_ms: number | null;
  total_ms: number;
  model_ms: number;
  tool_ms: number;
  model_calls: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost_usd: number;
  /** Loading the conversation and the user's context before the model runs, and saving the turn after. */
  load_ms?: number;
  store_ms?: number;
}

/** US$ per million tokens (Anthropic list prices). Cache reads cost 0.1x input, 5-minute cache writes 1.25x. */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
};
export function costUsd(model: string, u: Pick<TurnMetrics, 'input_tokens' | 'output_tokens' | 'cache_read_tokens' | 'cache_write_tokens'>) {
  const p = PRICES[model];
  if (!p) return 0;
  return (u.input_tokens * p.input + u.cache_read_tokens * p.input * 0.1 + u.cache_write_tokens * p.input * 1.25 + u.output_tokens * p.output) / 1e6;
}

const DEFAULT_MODEL = 'claude-haiku-5-5';
/** Where text may be cut for review: after a sentence's end and a space, or at a line break. */
const BOUNDARY = /(?:[.!?।:](?=\s)|\n)/g;

export interface TurnResult {
  text: string;
  tools: { role: 'tool'; content: string; tool_name: string }[];
  calls: { name: string; args: Record<string, unknown> }[];
  violations: Violation[];
  repaired?: string[];
  unsourced?: string[];
  citations: Citation[];
  metrics: TurnMetrics;
}

export async function chatTurn(
  env: Env, system: string, history: { role: string; content: string }[], api: ApiCall, emit?: (e: ChatEvent) => void,
  /** The tools this user has (feature flags can hide some). */
  available: ToolDef[] = TOOLS,
): Promise<TurnResult> {
  if (!env.CHAT_API_KEY) throw fail(400, 'Chat is not configured (CHAT_API_KEY)');
  const t0 = Date.now();
  const model = env.CHAT_MODEL || DEFAULT_MODEL;
  const client = new Anthropic({
    apiKey: env.CHAT_API_KEY,
    baseURL: (env.CHAT_API_URL || 'https://api.anthropic.com').replace(/\/v1\/?$/, ''),
    fetch: (input, init) => fetch(input, init), // the global at call time (Workers, and the eval mocks)
    maxRetries: 1,
  });
  const tools: Anthropic.Tool[] = available.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchema(t) as Anthropic.Tool.InputSchema }));
  const convo: Anthropic.MessageParam[] = history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  while (convo[0]?.role === 'assistant') convo.shift();

  const used: TurnResult['tools'] = [];
  const calls: TurnResult['calls'] = [];
  const outputs: { name: string; out: string }[] = []; // full tool outputs: the review must see every figure
  const userText = history.at(-1)?.content ?? '';
  let untrusted = INJECTION.test(userText);
  const m: TurnMetrics = {
    model, first_token_ms: null, first_shown_ms: null, total_ms: 0, model_ms: 0, tool_ms: 0, model_calls: 0,
    input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, cost_usd: 0,
  };
  const check = (reply: string) => ({ reply, userText, sources: [system, outputs.map((o) => o.out)], toolCalls: calls });

  // What the user has seen of the reply so far, and whether the review stopped showing more.
  let full = '';
  let shown = 0;
  let held = false;
  const show = (upTo: number) => {
    if (!emit || held || upTo <= shown) return;
    if (needsWholeReply({ reply: full, userText, toolCalls: calls })) return;
    if (reviewPart(check(full.slice(0, upTo))).length) { held = true; return; }
    emit({ type: 'text', delta: full.slice(shown, upTo) });
    m.first_shown_ms ??= Date.now() - t0;
    shown = upTo;
  };

  let draft: string | undefined;
  let violations: Violation[] = [];
  let repaired: string[] | undefined;
  for (let i = 0; i < 6 && draft === undefined; i++) {
    const tm = Date.now();
    const stream = client.messages.stream({
      model, max_tokens: 8000, system, tools, messages: convo,
      cache_control: { type: 'ephemeral' },
      output_config: { effort: (env.CHAT_EFFORT as Anthropic.OutputConfig['effort']) || 'low' },
      // CHAT_THINKING=off skips Haiku's thinking for a faster first word (allowed at effort high or below).
      ...(env.CHAT_THINKING === 'off' ? { thinking: { type: 'disabled' as const } } : {}),
    });
    let sep = full && !full.endsWith('\n') ? '\n\n' : '';
    for await (const ev of stream) {
      if (ev.type !== 'content_block_delta' || ev.delta.type !== 'text_delta') continue;
      m.first_token_ms ??= Date.now() - t0;
      full += sep + ev.delta.text; sep = '';
      const cut = [...full.matchAll(BOUNDARY)].at(-1);
      if (cut) show(cut.index + cut[0].length);
    }
    const msg = await stream.finalMessage();
    m.model_ms += Date.now() - tm; m.model_calls++;
    m.input_tokens += msg.usage.input_tokens; m.output_tokens += msg.usage.output_tokens;
    m.cache_read_tokens += msg.usage.cache_read_input_tokens ?? 0; m.cache_write_tokens += msg.usage.cache_creation_input_tokens ?? 0;

    const uses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (msg.stop_reason === 'refusal') {
      if (shown) emit?.({ type: 'reset' });
      draft = "Sorry, I can't help with that one. Is there something about your money I can explain instead?"; full = ''; shown = 0;
      break;
    }
    if (!uses.length || msg.stop_reason === 'max_tokens') {
      const found = review(check(full));
      if (found.length === 1 && found[0] === 'unsourced_figure' && !repaired) {
        repaired = unsourcedIn(check(full));
        convo.push({ role: 'assistant', content: msg.content }, { role: 'user', content: repairNote(repaired) });
        if (shown) emit?.({ type: 'reset' });
        full = ''; shown = 0; held = false;
        continue;
      }
      draft = full; violations = found;
      break;
    }
    convo.push({ role: 'assistant', content: msg.content });
    const tt = Date.now();
    // Lookups run in parallel; anything that changes data runs after them, one at a time, so injected-looking text
    // in a lookup's result still blocks it (as when the tools ran in order).
    const run = async (u: Anthropic.ToolUseBlock) => {
      const args = (u.input && typeof u.input === 'object' ? u.input : {}) as Record<string, unknown>;
      emit?.({ type: 'tool', name: u.name, status: 'running' });
      const result = await runTool(u.name, args, api, 'chat', { untrusted });
      const out = JSON.stringify(result);
      if (INJECTION.test(out)) untrusted = true;
      const failed = !!(result && typeof result === 'object' && ('error' in result || 'needs_confirmation' in result));
      emit?.({ type: 'tool', name: u.name, status: failed ? 'error' : 'done' });
      return { u, args, out, failed };
    };
    const isAction = (u: Anthropic.ToolUseBlock) => !!TOOLS.find((t) => t.name === u.name)?.action;
    const done = await Promise.all(uses.filter((u) => !isAction(u)).map(run));
    for (const u of uses.filter(isAction)) done.push(await run(u));
    const byId = new Map(done.map((d) => [d.u.id, d]));
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const u of uses) {
      const { args, out, failed } = byId.get(u.id)!;
      calls.push({ name: u.name, args });
      results.push({ type: 'tool_result', tool_use_id: u.id, content: out, ...(failed ? { is_error: true } : {}) });
      outputs.push({ name: u.name, out });
      used.push({ role: 'tool', content: out.slice(0, 4000), tool_name: u.name });
    }
    m.tool_ms += Date.now() - tt;
    convo.push({ role: 'user', content: results });
  }
  m.total_ms = Date.now() - t0;
  m.cost_usd = Math.round(costUsd(model, m) * 1e6) / 1e6;
  if (draft === undefined) {
    return { text: "Sorry, I couldn't finish that. Could you ask again more simply?", tools: used, calls, violations, repaired, citations: [], metrics: m };
  }
  let text = violations.length ? fallback(violations) : draft.trim();
  if (!violations.length && ASKS_FOR_A_CALL.test(userText) && !text.includes(DISCLAIMER)) text = `${text} ${DISCLAIMER}`;
  if (!violations.length) show(full.length); // the rest of a clean reply
  const unsourced = violations.includes('unsourced_figure') ? unsourcedIn(check(draft)) : undefined;
  const citations = violations.length ? [] : citeFigures(text, [
    ...outputs.map((o) => ({ source: o.name, data: safeJson(o.out) })), { source: 'you', data: userText }, { source: 'profile', data: system },
  ]);
  return { text, tools: used, calls, violations, repaired, unsourced, citations, metrics: m };
}

const safeJson = (s: string) => { try { return JSON.parse(s); } catch { return s; } };

/** "Should I buy/sell", "guaranteed", in English, Hinglish or Hindi: the reply carries the disclaimer. */
const ASKS_FOR_A_CALL = /(\b(?:should i (?:buy|sell|invest|exit)|guarantee|assured|double my money|(?:kharid|khareed|bech)(?:u|un|oon|na)? kya|(?:kharidna|khareedna|bechna|nikalna) chahiye|pakka return)\b|(?:खरीद|ख़रीद|बेच)(?:ूँ|ूं|ना)? ?(?:क्या|चाहिए)|क्या (?:मुझे )?\S* ?(?:खरीद|ख़रीद|बेच)|गारंटी|पक्का)/i;

/** Sent back to the model, once, when its draft quotes rupee figures no tool or context gave it. */
const repairNote = (figures: string[]) =>
  `Fact check from Banana (not from the user): these amounts in your draft match no figure from the tools or the user context: ${figures.join(', ')}. `
  + 'Rewrite your answer to the user. Quote amounts as the tools give them (rounding to lakh or crore is fine), call a tool if you need a figure, '
  + "or leave the amount out. Don't mention this check; reply with only the rewritten answer.";

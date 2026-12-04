import type { Env } from '../types';
import { apiFor } from '../agent/routes';

export interface ChatTurn { userId: string; text: string; conversationId: string; channel: 'whatsapp' }
export interface ChatAgent { reply(turn: ChatTurn): Promise<string> }

/**
 * Calls POST /v1/chat in-process (same prompt, tools, guardrails and audit as web chat), acting as agent:whatsapp.
 * /v1/chat stores the user and assistant messages on the conversation itself.
 */
export class InProcessChatAgent implements ChatAgent {
  constructor(private env: Env) {}
  async reply(turn: ChatTurn): Promise<string> {
    const api = apiFor(this.env, turn.userId, 'agent:whatsapp');
    const res = (await api('/v1/chat', { method: 'POST', json: { message: turn.text, conversation_id: turn.conversationId } })) as { reply: string };
    return res.reply;
  }
}

export const chatAgentFor = (env: Env): ChatAgent => new InProcessChatAgent(env);

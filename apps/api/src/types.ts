export interface Env {
  DB: D1Database;
  VAULT_KEY: string;
  SERVICE_TOKEN: string;
  ALLOWED_ORIGINS: string;
  ULTRAVOX_API_KEY?: string;
  ULTRAVOX_MODEL?: string;
  ULTRAVOX_VOICE?: string;
  PUBLIC_API_URL?: string; // public origin Ultravox calls tools on
  CHAT_API_KEY?: string;   // OpenAI-compatible chat completions, for /v1/chat
  CHAT_API_URL?: string;
  CHAT_MODEL?: string;
}

export type Actor = 'user' | 'agent:voice' | 'agent:chat' | 'agent:whatsapp' | 'system' | 'service';

export interface AuthContext {
  userId: string;
  actor: Actor;
}

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };

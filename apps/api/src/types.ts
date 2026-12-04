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
  /** WhatsApp Cloud API */
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  /** "true" to allow real order execution through a broker. Off by default. */
  FEATURE_ORDER_EXECUTION?: string;
  /** Better Auth signing secret (32+ random chars). */
  BETTER_AUTH_SECRET?: string;
  /** Public origin of this Worker, for Better Auth (defaults to the request origin). */
  BETTER_AUTH_URL?: string;
  /** "true" turns on phone sign-in by WhatsApp OTP (Better Auth phoneNumber plugin). Off by default. */
  FEATURE_PHONE_OTP?: string;
}

export type Actor = 'user' | 'agent:voice' | 'agent:chat' | 'agent:whatsapp' | 'system' | 'service';

export interface AuthContext {
  userId: string;
  actor: Actor;
}

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };

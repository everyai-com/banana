export interface Env {
  DB: D1Database;
  VAULT_KEY: string;
  SERVICE_TOKEN: string;
  ALLOWED_ORIGINS: string;
  ULTRAVOX_API_KEY?: string;
  ULTRAVOX_MODEL?: string;
  ULTRAVOX_VOICE?: string;
  PUBLIC_API_URL?: string; // public origin Ultravox calls tools on
  CHAT_API_KEY?: string;   // Anthropic API key, for /v1/chat
  /** Effort for chat turns: low (default) | medium | high. Lower is faster and cheaper. */
  CHAT_EFFORT?: string;
  CHAT_API_URL?: string;   // default https://api.anthropic.com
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
  /** APNs token auth for nudge pushes: the .p8 key (PEM), its key id, the Apple team id and the app's bundle id. */
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  APNS_BUNDLE_ID?: string;
  /** "true" sends nudges on WhatsApp too (needs the WhatsApp keys and the user's whatsapp_messages consent). */
  NUDGES_WHATSAPP?: string;
  /** Approved WhatsApp template for business-initiated nudges (one {{1}} body parameter). Without it, plain text is sent. */
  WHATSAPP_NUDGE_TEMPLATE?: string;
  /** Exa search, for the news behind a big move in a nudge. */
  EXA_API_KEY?: string;
}

export type Actor = 'user' | 'agent:voice' | 'agent:chat' | 'agent:whatsapp' | 'system' | 'service';

export interface AuthContext {
  userId: string;
  actor: Actor;
}

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };

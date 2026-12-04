export interface Env {
  DB: D1Database;
  VAULT_KEY: string;
  SERVICE_TOKEN: string;
  ALLOWED_ORIGINS: string;
  ULTRAVOX_API_KEY?: string;
  ULTRAVOX_MODEL?: string;
  ULTRAVOX_VOICE?: string;
  /** US$ per voice minute, for turn_metrics (default 0.05). */
  ULTRAVOX_USD_PER_MIN?: string;
  PUBLIC_API_URL?: string; // public origin Ultravox calls tools on
  CHAT_API_KEY?: string;   // Anthropic API key, for /v1/chat
  /** Effort for chat turns: low (default) | medium | high. Lower is faster and cheaper. */
  CHAT_EFFORT?: string;
  /** "off" turns off the chat model's thinking (faster first word). */
  CHAT_THINKING?: string;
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
  /** Exa search: the news behind a big move in a nudge, and web research for theses. */
  EXA_API_KEY?: string;
  /** Thesis engine: optional TinyFish web search when Exa has nothing. */
  TINYFISH_API_KEY?: string;
  /** Models for the thesis draft and its critique (default claude-haiku-5-5 and claude-sonnet-5-5); THESIS_LLM=off skips both. */
  THESIS_MODEL?: string;
  THESIS_CRITIC_MODEL?: string;
  THESIS_LLM?: string;
  THESIS_API_URL?: string;
  /** Valuations and returns use prices at least this many days old (SEBI price-data norms for education). Default 30. */
  THESIS_PRICE_LAG_DAYS?: string;
  /** Theses for everyone ("true"), nobody ("false"), or unset: admins, the demo account and THESIS_BETA_EMAILS only. */
  FEATURE_THESIS?: string;
  /** Comma-separated emails that see theses while FEATURE_THESIS is unset. */
  THESIS_BETA_EMAILS?: string;
}

export type Actor = 'user' | 'agent:voice' | 'agent:chat' | 'agent:whatsapp' | 'system' | 'service';

export interface AuthContext {
  userId: string;
  actor: Actor;
}

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };

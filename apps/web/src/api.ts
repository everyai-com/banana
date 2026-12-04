// Typed-ish API client. Dashboard work (Doop) should extend this rather than calling fetch directly.
// better-auth is imported on demand (sign-in, sign-up, sign-out only) so it stays out of the first-load bundle.

const BASE = import.meta.env.VITE_API_URL ?? '/api';
const TOKEN_KEY = 'banana.token';

export const session = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Better Auth client, loaded on first use. Sessions ride as a bearer token (bearer plugin on the API), kept in localStorage. */
const makeAuthClient = async () => (await import('better-auth/react')).createAuthClient({
  // The full auth URL: better-auth ignores basePath when baseURL already has a path (as '/api' does in dev).
  baseURL: new URL(`${BASE.replace(/\/$/, '')}/v1/auth`, location.origin).href,
  fetchOptions: {
    auth: { type: 'Bearer', token: () => session.get() ?? '' },
    onSuccess: (ctx) => { const t = ctx.response.headers.get('set-auth-token'); if (t) session.set(t); },
  },
});
let authClientP: ReturnType<typeof makeAuthClient> | undefined;
export const getAuthClient = () => (authClientP ??= makeAuthClient());
type AuthClient = Awaited<ReturnType<typeof makeAuthClient>>;

/** Unwraps a Better Auth client result, throwing its message as an ApiError. */
async function ba<T>(p: Promise<{ data: T | null; error: { status: number; message?: string; statusText?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error || !data) throw new ApiError(error?.status ?? 500, error?.message ?? error?.statusText ?? 'Request failed');
  return data;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const t = session.get();
  if (t) headers.set('Authorization', `Bearer ${t}`);
  if (init.json !== undefined) headers.set('Content-Type', 'application/json');
  const res = await fetch(BASE + path, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? res.statusText);
  return data as T;
}

/** ₹ in Indian grouping, from paise. */
export const inr = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100);

export interface Summary {
  invested_paise: number; value_paise: number; pnl_paise: number; pnl_pct: number;
  allocation: { asset_type: string; value_paise: number; weight_pct: number }[];
}
export interface Goal { id: string; name: string; target_paise: number; current_paise: number; target_date: string | null }
export interface Conversation { id: string; channel: string; summary: string | null; started_at: string }

// ---- Dashboard types ----
export type Role = 'user' | 'admin';
export interface Me { id: string; name: string; email: string; phone: string | null; locale: string; role: Role; created_at: string; features?: { thesis?: boolean } }
/**
 * Research (theses) is behind FEATURE_THESIS until the legal call: hidden for regular users, on for admins and the demo account.
 * The API's `features.thesis` decides; until it sends one, admins and the demo account see it.
 */
export const canResearch = (me: Me) => me.features?.thesis ?? (me.role === 'admin' || me.email === 'priya@banana.dev');
export interface Holding {
  id: string; asset_type: string; symbol: string | null; name: string; exchange: string | null;
  quantity: number; avg_cost_paise: number; last_price_paise: number | null; price_updated_at: string | null;
}
export interface GoalFull extends Goal { category: string; monthly_sip_paise: number; priority: number; status: string }
export interface Message { id: string; role: 'user' | 'assistant' | 'tool' | 'system'; content: string; tool_name: string | null; created_at: string; metadata?: string | null }
export interface ConversationFull extends Conversation { status: string; ended_at: string | null; duration_sec: number | null; external_id: string | null; preview?: string | null; message_count?: number }
export interface Alert { id: string; kind: string; title: string; body: string | null; channel: string; status: string; triggered_at: string | null; created_at: string }
export interface ConnectedApp { id: string; provider: string; status: string; detail: string | null; connected_at: string; last_sync_at: string | null }
export interface Consent { purpose: string; granted: number; version: string; channel: string; created_at: string }
export interface VaultItem { id: string; kind: string; label: string; created_at: string }
export interface MemoryFact { id: string; category: string; fact: string; source: string; created_at: string }
export interface Profile {
  age?: number; city?: string; occupation?: string; monthly_income_paise?: number; monthly_expense_paise?: number;
  dependents?: number; risk_profile?: string; investment_horizon?: string; tax_regime?: string; experience?: string;
}
export interface Streak { today: string; run: number; best: number; total_days: number; checked_in_today: boolean; week: { date: string; on: boolean }[] }
export interface AuditEntry { id: string; actor: string; action: string; target_type: string | null; created_at: string }
type Pctl = { p50: number | null; p95: number | null };
export interface MetricsSummary { turns: number; first_shown_ms: Pctl; total_ms: Pctl; cost_usd: number; avg_cost_usd: number; fallbacks: number; repaired: number; tokens: { input: number; output: number; cache_read: number } }
export interface AdminMetrics { days: number; all: MetricsSummary; by_channel: (MetricsSummary & { channel: string })[]; daily: (MetricsSummary & { day: string })[] }
export interface AdminStats { users: number; waitlist: number; conversations: number; conversations_7d: number }
export interface AdminUser { id: string; name: string; email: string; role: Role; created_at: string; conversations: number; last_seen_at: string | null }
export interface WaitlistEntry { id: string; email: string | null; phone?: string | null; note?: string | null; name: string | null; source: string | null; status: string; created_at: string }
export interface AdminConversation extends ConversationFull { user_name: string; user_id: string; message_count: number }

/** Something Banana noticed and reached out about (at most one a day). */
export interface Nudge {
  id: string; date: string; kind: string; label: string; title: string; body: string; opener: string;
  facts: Record<string, any>; status: 'new' | 'seen' | 'acted' | 'dismissed'; route: string; created_at: string; note: string;
}

type Items<T> = { items: T[] };
const items = <T,>(p: string) => api<Items<T>>(p).then((r) => r.items);

export const Api = {
  me: () => api<{ user: Me }>('/v1/auth/me').then((r) => r.user),
  login: async (email: string, password: string) => ba((await getAuthClient()).signIn.email({ email, password })),
  /** The caller must have collected terms + privacy consent (the API refuses sign-up without it). */
  signup: async (b: { name: string; email: string; password: string }) =>
    ba((await getAuthClient()).signUp.email({ ...b, consents: { terms: true, privacy: true } } as Parameters<AuthClient['signUp']['email']>[0])),
  logout: async () => (await getAuthClient()).signOut(),
  summary: () => api<Summary>('/v1/portfolio/summary'),
  holdings: () => items<Holding>('/v1/holdings'),
  goals: () => items<GoalFull>('/v1/goals'),
  /** Today's check-in for the Home streak; returns the streak. */
  checkin: () => api<Streak>('/v1/streak/checkin', { method: 'POST' }),
  streak: () => api<Streak>('/v1/streak'),
  addGoal: (g: { name: string; category: string; target_paise: number; target_date?: string; monthly_sip_paise?: number }) => api<GoalFull>('/v1/goals', { method: 'POST', json: g }),
  conversations: (channel?: string) => items<ConversationFull>(`/v1/conversations${channel ? `?channel=${channel}` : ''}`),
  conversation: (id: string) => api<ConversationFull & { messages: Message[] }>(`/v1/conversations/${id}`),
  alerts: () => items<Alert>('/v1/alerts'),
  updateAlert: (id: string, status: string) => api(`/v1/alerts/${id}`, { method: 'PATCH', json: { status } }),
  connections: () => items<ConnectedApp>('/v1/connections'),
  disconnect: (id: string) => api(`/v1/connections/${id}/disconnect`, { method: 'POST' }),
  consents: () => items<Consent>('/v1/consents'),
  setConsent: (purpose: string, granted: boolean) => api('/v1/consents', { method: 'POST', json: { purpose, granted } }),
  vault: () => items<VaultItem>('/v1/vault'),
  addVault: (b: { kind: string; label: string; value: string }) => api<VaultItem>('/v1/vault', { method: 'POST', json: b }),
  readVault: (id: string) => api<VaultItem & { value: string }>(`/v1/vault/${id}`),
  deleteVault: (id: string) => api(`/v1/vault/${id}`, { method: 'DELETE' }),
  deleteAccount: () => api('/v1/account', { method: 'DELETE', json: { confirm: 'DELETE' } }),
  profile: () => api<Profile>('/v1/profile'),
  updateProfile: (p: Profile) => api<Profile>('/v1/profile', { method: 'PATCH', json: p }),
  memory: () => items<MemoryFact>('/v1/profile/memory'),
  forget: (id: string) => api(`/v1/profile/memory/${id}`, { method: 'DELETE' }),
  audit: () => items<AuditEntry>('/v1/audit'),
  nudges: () => api<{ today: Nudge | null; items: Nudge[] }>('/v1/nudges'),
  nudge: (id: string) => api<Nudge>(`/v1/nudges/${id}`),
  nudgeAction: (id: string, action: 'seen' | 'dismiss') => api(`/v1/nudges/${id}/${action}`, { method: 'POST' }),
  /** Public: request access (landing page). */
  joinWaitlist: (b: { email: string; name?: string; source?: string }) => api<{ ok: true }>('/v1/waitlist', { method: 'POST', json: b }),
  chat: (message: string, conversation_id?: string) => api<{ conversation_id: string; reply: string }>('/v1/chat', { method: 'POST', json: { message, conversation_id } }),
  admin: {
    stats: () => api<AdminStats>('/v1/admin/stats'),
    metrics: (days = 7) => api<AdminMetrics>(`/v1/admin/metrics?days=${days}`),
    users: () => items<AdminUser>('/v1/admin/users'),
    waitlist: () => items<WaitlistEntry>('/v1/admin/waitlist'),
    setWaitlist: (id: string, status: string) => api(`/v1/admin/waitlist/${id}`, { method: 'PATCH', json: { status } }),
    conversations: () => items<AdminConversation>('/v1/admin/conversations'),
    conversation: (id: string) => api<AdminConversation & { messages: Message[] }>(`/v1/admin/conversations/${id}`),
  },
};

/** What a conversation is about: its summary, else the first thing the user said. */
export const convTitle = (c: { summary: string | null; preview?: string | null; status?: string }) =>
  c.summary ?? c.preview ?? (c.status === 'active' ? 'Just started' : 'No transcript');
export const CHANNEL_LABEL: Record<string, string> = { voice: 'Call', chat: 'Chat', whatsapp: 'WhatsApp', web: 'Web', email: 'Email' };

// ---- Streaming chat ----
export interface Citation { figure: string; source: string; field?: string }
export interface ChatDone { conversation_id: string; reply: string; citations: Citation[]; tools: string[]; reviewed?: string[] }
export type ChatStreamEvent =
  | { type: 'tool'; name: string; status: 'running' | 'done' | 'error' }
  | { type: 'text'; delta: string }
  | { type: 'reset' }
  /** The reviewed answer of record, before it's stored (`done` follows with the conversation id). */
  | { type: 'reply'; reply: string; citations: Citation[]; tools: string[] };

/**
 * POST /v1/chat/stream: Server-Sent Events while Banana works (tool chips, reviewed text a sentence at a time),
 * then the reply of record. Falls back to plain POST /v1/chat when streaming isn't available.
 */
export async function streamChat(message: string, conversation_id: string | undefined, on: (e: ChatStreamEvent) => void): Promise<ChatDone> {
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' });
  const t = session.get();
  if (t) headers.set('Authorization', `Bearer ${t}`);
  const res = await fetch(`${BASE}/v1/chat/stream`, { method: 'POST', headers, body: JSON.stringify({ message, conversation_id }) }).catch(() => null);
  if (!res || res.status === 404 || !res.body) return api<ChatDone>('/v1/chat', { method: 'POST', json: { message, conversation_id } });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new ApiError(res.status, d.error ?? res.statusText); }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, i); buf = buf.slice(i + 2);
      const event = /^event: ?(.*)$/m.exec(raw)?.[1];
      const data = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.replace(/^data: ?/, '')).join('\n');
      if (!event || !data) continue;
      const d = JSON.parse(data);
      if (event === 'done') return d as ChatDone;
      if (event === 'error') throw new ApiError(502, d.error);
      on(d as ChatStreamEvent);
    }
  }
  throw new ApiError(502, "Banana couldn't answer just now. Please try again in a moment.");
}

export const pct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
export const compactInr = (paise: number) => {
  const r = paise / 100, a = Math.abs(r);
  if (a >= 1e7) return `₹${(r / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(r / 1e5).toFixed(2)} L`;
  return inr(paise);
};
/** SQLite "YYYY-MM-DD HH:MM:SS" is UTC; Safari can't parse the space form, so normalise it. Date-only strings stay as-is. */
const parse = (s: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : s.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'));
export const when = (s: string | null) => s ? parse(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
export const day = (s: string | null) => s ? parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const dur = (sec: number | null) => sec == null ? '' : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`;

// ---- Portfolio intelligence (/v1/insights, /v1/import/cas). Amounts are whole rupees. ----
export interface XrayFund { name: string; category: string; plan: 'direct' | 'regular' | 'unknown'; value_rupees: number; weight_pct: number; expense_ratio_pct: number; expense_ratio_source: 'reported' | 'estimated'; annual_cost_rupees: number }
export interface Xray {
  total_value_rupees: number; funds: XrayFund[];
  expense: { weighted_expense_ratio_pct: number; annual_cost_rupees: number; cost_over_10y_rupees: number; estimated_funds: number };
  direct_vs_regular: { regular_plan_funds: { name: string; value_rupees: number; typical_gap_pct: number; annual_gap_rupees: number; gap_over_10y_rupees: number }[]; annual_gap_rupees: number; gap_over_10y_rupees: number; note: string };
  overlap: { pairs: { a: string; b: string; overlap_pct: number }[]; high_overlap_pairs: number; method: string };
  concentration: { level: 'none' | 'low' | 'moderate' | 'high'; top_holding: { name: string; weight_pct: number } | null; top3_weight_pct: number; effective_holdings: number; by_asset_type: { name: string; weight_pct: number }[]; flags: string[] };
  assumptions: string; disclaimer: string;
}
export interface GoalProjection {
  id?: string; name: string; category?: string; target_rupees: number; current_rupees: number; monthly_sip_rupees: number; target_date: string | null; months_left: number | null;
  note?: string; assumed_return_pct?: number; step_up_pct?: number; projected_rupees?: number; invested_rupees?: number; projected_without_step_up_rupees?: number;
  range_rupees?: { lower_return: number; higher_return: number; lower_return_pct: number; higher_return_pct: number };
  gap_rupees?: number; on_track?: boolean; progress_pct?: number; required_sip_rupees?: number; required_sip_without_step_up_rupees?: number;
  path?: { year: number; value_rupees: number; invested_rupees: number }[];
}
export interface TaxView {
  financial_year: string; as_of: string;
  realised: { equity_short_term_rupees: number; equity_long_term_rupees: number; other_long_term_rupees: number; slab_rate_gains_rupees: number; estimated_tax_rupees: number; sales: number };
  unrealised: { equity_short_term_rupees: number; equity_long_term_rupees: number; other_rupees: number;
    by_holding: { name: string; class: string; short_term_gain_rupees: number; long_term_gain_rupees: number; taxed_at_slab: boolean; dates_estimated: boolean; turning_long_term_soon: { units: number; on: string; gain_rupees: number }[] }[] };
  ltcg_exemption: { limit_rupees: number; used_rupees: number; remaining_rupees: number };
  harvesting: {
    gains: { room_rupees: number; tax_free_at_12_5_pct_rupees: number; holdings: { name: string; long_term_gain_rupees: number }[]; explainer: string };
    losses: { unrealised_losses_rupees: number; holdings: { name: string; term: 'short' | 'long'; loss_rupees: number }[]; could_reduce_tax_so_far_by_rupees: number; explainer: string };
  };
  notes: string[]; disclaimer: string;
}
export interface Mover { name: string; type: string; change_rupees: number; change_pct: number; value_rupees: number; price_date: string | null }
export interface Briefing {
  date: string; headline: string; value_rupees: number; day_change_rupees: number; day_change_pct: number;
  top_gainers: Mover[]; top_losers: Mover[]; movers: Mover[]; not_priced: string[];
  market: { symbol: string; level: number; change_pct: number }[]; note: string; disclaimer: string;
}
export interface CasImportResult {
  imported: number; transactions: number; period: { from: string; to: string } | null; registrar: string | null;
  holdings: { name: string; symbol: string; units: number; value_rupees: number | null; live_nav: boolean }[]; warnings: string[];
}

export const Insights = {
  xray: () => api<Xray>('/v1/insights/xray'),
  goals: (stepUpPct?: number) => api<{ goals: GoalProjection[]; assumptions: string; disclaimer: string }>(`/v1/insights/goals${stepUpPct != null ? `?step_up_pct=${stepUpPct}` : ''}`),
  tax: () => api<TaxView>('/v1/insights/tax'),
  briefing: () => api<Briefing>('/v1/insights/briefing'),
  importCas: (text: string) => api<CasImportResult>('/v1/import/cas', { method: 'POST', json: { text } }),
};
/** Whole rupees in Indian grouping: ₹1,25,000. */
export const rs = (rupees: number) => inr(Math.round(rupees * 100));
/** Whole rupees, compact: ₹1.25 L, ₹2.10 Cr. */
export const rsc = (rupees: number) => compactInr(Math.round(rupees * 100));

// Investment thesis engine client (API by the thesis engine agent, branch agent/thesis-engine).
// No stance and no conviction score: Banana isn't SEBI-registered, so the bull and bear cases sit side by side with equal weight.
import { api, ApiError, session } from './api';

export type Source = { name: string; url: string };
/** quote_only: today's price or NAV, shown as a plain quote and never next to a view (SEBI price-data norms). */
export type Fact = { id: string; label: string; display: string; value: number | string; source: Source; as_of: string | null; quote_only?: boolean };
export type Point = { text: string; facts: string[] };
export type RedFlag = { code: string; severity: 'high' | 'medium' | 'info'; text: string; facts: string[] };
export type Scenario = { label: 'Weak year' | 'Typical year' | 'Strong year'; return_pct: number; value_rupees?: number };
export type Thesis = {
  id: string; kind: 'stock' | 'fund' | 'ipo';
  instrument: { name: string; symbol: string | null; exchange?: string | null; scheme_code?: string | null; category?: string | null; sector?: string | null };
  title: string; summary: string; spoken_summary: string;
  fundamentals: { label: string; points: Point[] }[];
  bull_case: Point[]; bear_case: Point[]; risks: Point[]; red_flags: RedFlag[]; catalysts: Point[];
  scenarios: { basis: string; horizon: '1y'; items: Scenario[]; note: string; facts?: string[] } | null;
  fit: { holds_already: boolean; weight_pct: number | null; risk_profile: string | null; points: Point[]; holdings_affected: string[] };
  facts: Fact[];
  verification: { checked: number; removed: number; model: string | null; critic?: string | null; llm: boolean };
  /** Valuations and returns use prices at least 30 days old (SEBI circular, 8 May 2026). */
  price_data_as_of: string | null;
  /** 'data' and 'draft' are still being reviewed; 'final' is verified. */
  stage: 'data' | 'draft' | 'final';
  limited?: boolean;
  disclaimer: string; legal_note: string; created_at: string; updated_at: string; cached: boolean;
};
export type ThesisListItem = Pick<Thesis, 'id' | 'kind' | 'instrument' | 'title' | 'summary' | 'updated_at'> & { red_flags: number; holds_already: boolean };
export type HoldingThesis = {
  holding_id: string; name: string; symbol: string | null; asset_type: string; weight_pct: number; reason: string | null; written_at: string | null;
  review_every_days: number; next_review_at: string | null; review_due: boolean; drift: { status: 'no_thesis' | 'on_track' | 'drifting' | 'review_due'; signals: Point[] };
};
export type PortfolioThesis = { holdings: HoldingThesis[]; summary: { with_thesis: number; drifting: number; review_due: number; total: number }; facts: Fact[]; disclaimer: string };

/** A 404 means the engine isn't deployed yet; screens show their empty state instead of an error. */
const soft = async <T,>(p: Promise<T>, empty: T) => { try { return await p; } catch (e) { if (e instanceof ApiError && e.status === 404) return empty; throw e; } };

export const ThesisApi = {
  list: () => soft(api<{ items: ThesisListItem[] }>('/v1/thesis').then((r) => r.items), [] as ThesisListItem[]),
  get: (id: string) => api<Thesis>(`/v1/thesis/${encodeURIComponent(id)}`),
  create: (query: string, kind?: Thesis['kind'], refresh?: boolean) => api<Thesis>('/v1/thesis', { method: 'POST', json: { query, kind, refresh } }),
  portfolio: () => soft(api<PortfolioThesis>('/v1/thesis/portfolio'), null),
  why: (holdingId: string, reason: string, review_every_days?: number) => api<HoldingThesis>(`/v1/thesis/holdings/${holdingId}`, { method: 'PUT', json: { reason, review_every_days } }),
  reviewed: (holdingId: string) => api<HoldingThesis>(`/v1/thesis/holdings/${holdingId}/reviewed`, { method: 'POST' }),
  forgetWhy: (holdingId: string) => api(`/v1/thesis/holdings/${holdingId}`, { method: 'DELETE' }),
  stream,
};

export type ThesisEvent =
  | { type: 'status'; stage: 'resolving' | 'sources' | 'writing' | 'reviewing' }
  | { type: 'draft'; thesis: Thesis }
  | { type: 'summary'; text: string }
  | { type: 'thesis'; thesis: Thesis }
  | { type: 'error'; error: string };

/**
 * POST /v1/thesis/stream: a data-only draft in a second or so, the summary sentence by sentence, then the final verified thesis.
 * A cached thesis arrives as a single `thesis` event. Resolves with the final thesis (or the last draft if the stream ends early).
 */
async function stream(query: string, onEvent: (e: ThesisEvent) => void, opts: { kind?: Thesis['kind']; signal?: AbortSignal } = {}): Promise<Thesis> {
  const base = import.meta.env.VITE_API_URL ?? '/api';
  const res = await fetch(`${base}/v1/thesis/stream`, {
    method: 'POST', signal: opts.signal,
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(session.get() ? { Authorization: `Bearer ${session.get()}` } : {}) },
    body: JSON.stringify({ query, kind: opts.kind }),
  });
  if (!res.ok || !res.body) { const d = await res.json().catch(() => ({})); throw new ApiError(res.status, d.error ?? res.statusText); }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '', last: Thesis | undefined, final: Thesis | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = /^event: ?(.*)$/m.exec(block)?.[1]?.trim();
      const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
      if (!ev || !data) continue;
      const e = { ...JSON.parse(data), type: ev } as ThesisEvent;
      if (e.type === 'error') throw new ApiError(422, e.error);
      if (e.type === 'draft') last = e.thesis;
      if (e.type === 'thesis') final = e.thesis;
      onEvent(e);
    }
  }
  const t = final ?? last;
  if (!t) throw new ApiError(500, "Couldn't build that thesis just now.");
  return t;
}

// Investment thesis engine client (API by the thesis engine agent, branch agent/thesis-engine).
// No stance and no conviction score: Banana isn't SEBI-registered, so the bull and bear cases sit side by side with equal weight.
import { api, ApiError } from './api';

export type Source = { name: string; url: string };
export type Fact = { id: string; label: string; display: string; value: number | string; source: Source; as_of: string | null };
export type Point = { text: string; facts: string[] };
export type RedFlag = { code: string; severity: 'high' | 'medium' | 'info'; text: string; facts: string[] };
export type Scenario = { label: 'Weak year' | 'Typical year' | 'Strong year'; return_pct: number; value_rupees?: number };
export type Thesis = {
  id: string; kind: 'stock' | 'fund' | 'ipo';
  instrument: { name: string; symbol: string | null; exchange?: string | null; scheme_code?: string | null; category?: string | null; sector?: string | null };
  title: string; summary: string; spoken_summary: string;
  fundamentals: { label: 'Financials' | 'Valuation' | 'Quality' | 'Performance' | 'Costs'; points: Point[] }[];
  bull_case: Point[]; bear_case: Point[]; risks: Point[]; red_flags: RedFlag[]; catalysts: Point[];
  scenarios: { basis: string; horizon: '1y'; items: Scenario[]; note: string };
  fit: { holds_already: boolean; weight_pct: number | null; risk_profile: string | null; points: Point[]; holdings_affected: string[] };
  facts: Fact[];
  verification: { checked: number; removed: number; model: string | null; llm: boolean };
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
};

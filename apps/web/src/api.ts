// Typed-ish API client. Dashboard work (Doop) should extend this rather than calling fetch directly.
const BASE = import.meta.env.VITE_API_URL ?? '/api';
const TOKEN_KEY = 'banana.token';

export const session = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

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

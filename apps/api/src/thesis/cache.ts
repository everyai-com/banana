/** A small read-through cache in D1 (research_cache), shared across users: source pages and generated theses. */
import type { Env } from '../types';

export async function cached<T>(env: Env, key: string, ttlSec: number, load: () => Promise<T | null>, opts: { refresh?: boolean } = {}): Promise<T | null> {
  if (!opts.refresh) {
    const hit = await env.DB.prepare(`SELECT value FROM research_cache WHERE key = ? AND expires_at > datetime('now')`).bind(key)
      .first<{ value: string }>().catch(() => null);
    if (hit) { try { return JSON.parse(hit.value) as T; } catch { /* fall through and reload */ } }
  }
  const v = await load();
  if (v !== null && v !== undefined) await put(env, key, v, ttlSec);
  return v;
}

export async function put(env: Env, key: string, value: unknown, ttlSec: number) {
  await env.DB.prepare(
    `INSERT INTO research_cache (key, value, fetched_at, expires_at) VALUES (?, ?, datetime('now'), datetime('now', ?))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`,
  ).bind(key, JSON.stringify(value), `+${Math.round(ttlSec)} seconds`).run().catch((e) => console.error('cache put', key, e));
}

export async function peek<T>(env: Env, key: string): Promise<{ value: T; fetched_at: string } | null> {
  const r = await env.DB.prepare(`SELECT value, fetched_at FROM research_cache WHERE key = ? AND expires_at > datetime('now')`).bind(key)
    .first<{ value: string; fetched_at: string }>().catch(() => null);
  return r ? { value: JSON.parse(r.value) as T, fetched_at: r.fetched_at } : null;
}

export const HOUR = 3600;

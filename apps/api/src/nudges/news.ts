/**
 * The news behind a move ("TCS fell 4% after a Q3 guidance cut"), from Exa search. Cached per symbol and IST day in
 * D1 (an empty answer is retried after two hours). Never throws: no key, a slow answer or no story means no news.
 */
import type { Env } from '../types';

export interface News { headline: string; why: string | null; source: string; url: string; published: string | null }

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

export async function newsFor(env: Env, symbol: string, name: string, istDay: string, f: typeof fetch = fetch): Promise<News | null> {
  if (!env.EXA_API_KEY) return null;
  const key = `${symbol.toUpperCase()}:${istDay}`;
  const hit = await env.DB.prepare(`SELECT json, fetched_at > datetime('now', '-2 hours') AS fresh FROM news_cache WHERE key = ?`)
    .bind(key).first<{ json: string | null; fresh: number }>();
  if (hit && (hit.json || hit.fresh)) return hit.json ? (JSON.parse(hit.json) as News) : null;
  let news: News | null = null;
  try {
    const since = new Date(Date.parse(`${istDay}T00:00:00+05:30`) - 36 * 3600_000).toISOString();
    const res = await f('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'x-api-key': env.EXA_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        query: `${name} (${symbol}) share price news India today`, type: 'auto', category: 'news', numResults: 3, startPublishedDate: since,
        contents: { summary: { query: `In one short sentence (under 15 words), why did ${name} shares move? Facts only.` } },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const d = (await res.json()) as { results?: { title?: string; url: string; publishedDate?: string; summary?: string }[] };
      const r = (d.results ?? []).find((x) => x.title && x.url);
      if (r) news = {
        headline: clip(r.title!.trim(), 120), why: r.summary ? clip(r.summary.trim().replace(/\s+/g, ' '), 110) : null,
        source: new URL(r.url).hostname.replace(/^www\./, ''), url: r.url, published: r.publishedDate ?? null,
      };
    }
  } catch (e) { console.error('exa', String(e).slice(0, 200)); }
  await env.DB.prepare(`INSERT INTO news_cache (key, json, fetched_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at`).bind(key, news ? JSON.stringify(news) : null).run();
  return news;
}

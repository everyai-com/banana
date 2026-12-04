/**
 * The nudge cron: for each user, find today's moments (detect.ts), keep the most important one that isn't in
 * cooldown, write it in Banana's voice (write.ts), store it (one per IST day, enforced by a unique index) and
 * deliver it: the in-app feed always, push and WhatsApp where the user allowed them.
 */
import type { Env } from '../types';
import { newId } from '../lib/crypto';
import { hasConsent, systemAudit } from '../lib/consent';
import { istDate } from '../alerts/rules';
import { taxView, type TaxHolding, type TxnRow } from '../insights/tax';
import { CloudApiSender, type WhatsAppSender } from '../whatsapp/client';
import { COOLDOWN_DAYS, detect, type Ipo, type Moment, type Phase, type Snapshot } from './detect';
import { writeNudge, type NudgeText } from './write';
import { newsFor } from './news';
import { sendPush, type PushDevice, type PushResult } from './push';

export interface NudgeRow {
  id: string; user_id: string; ist_date: string; kind: string; ref: string | null; title: string; body: string; opener: string;
  facts: string; writer: string; review: string | null; status: string; push_status: string | null; whatsapp_status: string | null;
  created_at: string; seen_at: string | null; acted_at: string | null;
}

/** Latest consent row wins; null when the user never answered. */
async function consentState(db: D1Database, userId: string, purpose: string): Promise<boolean | null> {
  const r = await db.prepare('SELECT granted FROM consents WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .bind(userId, purpose).first<{ granted: number }>();
  return r ? r.granted === 1 : null;
}
/** In-app nudges are on unless the user turned them off (consent purpose `nudges`). Push and WhatsApp are opt-in. */
export const nudgesAllowed = async (db: D1Database, userId: string) => (await consentState(db, userId, 'nudges')) !== false;

export const nudgeRoute = (id: string) => `#/nudge/${id}`;

/** Open mainboard and SME issues from NSE; [] when the feed is unreachable (it often blocks servers). */
export async function fetchIpos(f: typeof fetch = fetch): Promise<Ipo[]> {
  try {
    const r = await f('https://www.nseindia.com/api/ipo-current-issue', { headers: { 'User-Agent': 'Mozilla/5.0 (banana-api)', Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const d = (await r.json()) as any[];
    return Array.isArray(d) ? d.map((i) => ({ name: i.companyName, symbol: i.symbol, series: i.series, open: i.issueStartDate, close: i.issueEndDate, price_band: i.issuePrice, status: i.status })) : [];
  } catch { return []; }
}

async function snapshot(env: Env, userId: string, now: Date, phase: Phase, ipos: Ipo[]): Promise<Snapshot> {
  const db = env.DB;
  const [holdings, goals, rules, indices] = await db.batch([
    db.prepare('SELECT * FROM holdings WHERE user_id = ?').bind(userId),
    db.prepare(`SELECT * FROM goals WHERE user_id = ? AND status = 'active'`).bind(userId),
    db.prepare(`SELECT rule FROM alerts WHERE user_id = ? AND status = 'active' AND rule IS NOT NULL`).bind(userId),
    db.prepare(`SELECT symbol, price_paise, prev_close_paise FROM market_quotes WHERE symbol IN ('NIFTY50','SENSEX')`),
  ]);
  const s: Snapshot = {
    holdings: holdings.results as never, goals: goals.results as never, indices: indices.results as never,
    rules: (rules.results as { rule: string }[]).map((r) => r.rule), ipos,
  };
  // Tax window moments only exist January to March; skip the FIFO work the rest of the year.
  if (phase === 'close' && istDate(now).m <= 2 && s.holdings.length) {
    const { results: txns } = await db.prepare('SELECT asset_type, symbol, txn_date, kind, units, price_paise FROM investment_transactions WHERE user_id = ? ORDER BY txn_date')
      .bind(userId).all<TxnRow>();
    s.tax = taxView(s.holdings as unknown as TaxHolding[], txns, istDate(now).iso);
  }
  return s;
}

/** Drops moments whose kind+ref was nudged within its cooldown. */
async function notCoolingDown(db: D1Database, userId: string, moments: Moment[], today: string) {
  const { results } = await db.prepare(`SELECT kind, ref, ist_date FROM nudges WHERE user_id = ? AND ist_date >= date(?, '-365 days')`)
    .bind(userId, today).all<{ kind: string; ref: string | null; ist_date: string }>();
  const days = (d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5);
  return moments.filter((m) => !results.some((n) => n.kind === m.kind && n.ref === m.ref && days(n.ist_date) < COOLDOWN_DAYS[m.kind]));
}

export interface Deps { fetcher?: typeof fetch; whatsapp?: WhatsAppSender; ipos?: Ipo[] }
export type Outcome =
  | { status: 'created'; nudge: NudgeRow }
  | { status: 'skipped'; reason: 'consent_off' | 'already_today' | 'nothing_to_say' | 'raced' };

/** Today's nudge for one user, if there is a moment worth it. */
export async function nudgeUser(env: Env, userId: string, now: Date, phase: Phase, deps: Deps = {}): Promise<Outcome> {
  const db = env.DB;
  const today = istDate(now).iso;
  if (!(await nudgesAllowed(db, userId))) return { status: 'skipped', reason: 'consent_off' };
  if (await db.prepare('SELECT 1 FROM nudges WHERE user_id = ? AND ist_date = ?').bind(userId, today).first())
    return { status: 'skipped', reason: 'already_today' };
  const moments = await notCoolingDown(db, userId, detect(await snapshot(env, userId, now, phase, deps.ipos ?? []), now, phase), today);
  const m = moments[0];
  if (!m) return { status: 'skipped', reason: 'nothing_to_say' };
  await addNews(env, m, today, deps.fetcher);

  const user = await db.prepare('SELECT name, phone FROM users WHERE id = ?').bind(userId).first<{ name: string; phone: string | null }>();
  const hinglish = !!(await db.prepare(`SELECT 1 FROM memory_facts WHERE user_id = ? AND active = 1 AND category = 'preference' AND (fact LIKE '%hinglish%' OR fact LIKE '%hindi%')`).bind(userId).first());
  const w = await writeNudge(env, m, { firstName: user?.name?.split(' ')[0], hinglish, fetcher: deps.fetcher });
  const id = newId('ndg');
  const ins = await db.prepare(
    `INSERT OR IGNORE INTO nudges (id, user_id, ist_date, kind, ref, title, body, opener, facts, writer, review) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(id, userId, today, m.kind, m.ref, w.text.title, w.text.body, w.text.opener, JSON.stringify(m.facts), w.writer,
    w.issues?.length ? JSON.stringify(w.issues) : null).run();
  if (!ins.meta.changes) return { status: 'skipped', reason: 'raced' };
  await systemAudit(db, userId, 'system', 'nudge.create', { id, kind: m.kind, writer: w.writer, ...(w.issues ? { blocked: w.issues } : {}) });

  const push = await deliverPush(env, userId, id, m.kind, w.text, deps.fetcher);
  const wa = await deliverWhatsApp(env, userId, user?.phone ?? null, w.text, deps.whatsapp ?? new CloudApiSender(env, deps.fetcher));
  await db.prepare('UPDATE nudges SET push_status = ?, whatsapp_status = ? WHERE id = ?').bind(push, wa, id).run();
  const nudge = (await db.prepare('SELECT * FROM nudges WHERE id = ?').bind(id).first<NudgeRow>())!;
  return { status: 'created', nudge };
}

/** The story behind a stock's move, when Exa has one: for a big move, or the biggest faller on a dip day. */
async function addNews(env: Env, m: Moment, today: string, f?: typeof fetch) {
  const f0 = m.facts as any;
  const target = m.kind === 'holding_move' ? f0 : m.kind === 'market_fall' ? f0.biggest_faller : null;
  if (!target?.name) return;
  const news = await newsFor(env, String(target.symbol ?? target.name), String(target.name), today, f);
  if (news) target.news = { headline: news.headline, why: news.why, source: news.source };
}

async function deliverPush(env: Env, userId: string, id: string, kind: string, t: NudgeText, f?: typeof fetch): Promise<string> {
  const db = env.DB;
  if (!(await hasConsent(db, userId, 'push_notifications'))) return 'skipped_no_consent';
  const { results: devices } = await db.prepare(`SELECT id, token, provider, sandbox FROM push_devices WHERE user_id = ? AND status = 'active'`)
    .bind(userId).all<PushDevice>();
  if (!devices.length) return 'skipped_no_device';
  const msg = { title: t.title, body: t.body, data: { type: 'nudge' as const, nudge_id: id, kind, route: nudgeRoute(id) } };
  const results: PushResult[] = [];
  for (const d of devices) {
    const r = await sendPush(env, d, msg, f).catch(() => 'failed' as const);
    if (r === 'invalid_token') await db.prepare(`UPDATE push_devices SET status = 'invalid' WHERE id = ?`).bind(d.id).run();
    results.push(r);
  }
  return results.includes('sent') ? 'sent' : results.includes('failed') ? 'failed' : results[0];
}

async function deliverWhatsApp(env: Env, userId: string, phone: string | null, t: NudgeText, sender: WhatsAppSender): Promise<string> {
  if (env.NUDGES_WHATSAPP !== 'true' || !env.WHATSAPP_ACCESS_TOKEN) return 'skipped_not_configured';
  if (!phone) return 'skipped_no_phone';
  if (!(await hasConsent(env.DB, userId, 'whatsapp_messages'))) return 'skipped_no_consent';
  try {
    const text = `${t.title}\n${t.body}`;
    if (env.WHATSAPP_NUDGE_TEMPLATE && sender.sendTemplate) await sender.sendTemplate(phone, env.WHATSAPP_NUDGE_TEMPLATE, [text]);
    else await sender.sendText(phone, `${text}\n\nReply here to talk it through 🍌`);
    return 'sent';
  } catch (e) {
    console.error('nudge whatsapp', String(e).slice(0, 300));
    return 'failed';
  }
}

export interface RunNudges { phase: Phase; users: number; created: number; skipped: Record<string, number>; kinds: Record<string, number> }

/** Every user with something to look at (holdings, goals or alerts), a few at a time. */
export async function runNudges(env: Env, now: Date, phase: Phase, deps: Deps = {}): Promise<RunNudges> {
  const { results } = await env.DB.prepare(
    `SELECT id FROM users u WHERE EXISTS (SELECT 1 FROM holdings h WHERE h.user_id = u.id) OR EXISTS (SELECT 1 FROM goals g WHERE g.user_id = u.id)
       OR EXISTS (SELECT 1 FROM alerts a WHERE a.user_id = u.id AND a.status = 'active')`,
  ).all<{ id: string }>();
  const ipos = deps.ipos ?? (phase === 'close' ? await fetchIpos(deps.fetcher) : []);
  const out: RunNudges = { phase, users: results.length, created: 0, skipped: {}, kinds: {} };
  for (let i = 0; i < results.length; i += 5) {
    await Promise.all(results.slice(i, i + 5).map(async ({ id }) => {
      const r = await nudgeUser(env, id, now, phase, { ...deps, ipos }).catch((e) => {
        console.error('nudge user failed', id, String(e));
        return { status: 'skipped', reason: 'error' } as const;
      });
      if (r.status === 'created') { out.created++; out.kinds[r.nudge.kind] = (out.kinds[r.nudge.kind] ?? 0) + 1; }
      else out.skipped[r.reason] = (out.skipped[r.reason] ?? 0) + 1;
    }));
  }
  return out;
}

/**
 * Which nudge pass a cron tick runs: morning at 8:00 IST; on weekday market ticks, `market` from 9:45 to 15:30 IST
 * (the first quarter hour is too noisy) and `close` at 15:45 IST.
 */
export function nudgePhase(cron: string, scheduledTime: number): Phase | null {
  if (cron === '30 2 * * *') return 'morning';
  const d = new Date(scheduledTime);
  const ist = d.getUTCHours() * 60 + d.getUTCMinutes() + 330;
  if (ist === 15 * 60 + 45) return 'close';
  return ist >= 9 * 60 + 45 && ist <= 15 * 60 + 30 ? 'market' : null;
}

import type { Env } from '../types';
import { newId } from '../lib/crypto';
import { hasConsent } from '../lib/consent';
import { CloudApiSender, type WhatsAppSender } from '../whatsapp/client';
import { evaluate, istDate, ruleSchema, type Quote } from './rules';

type AlertRow = { id: string; user_id: string; title: string; rule: string | null; channel: string; phone: string | null };

export interface RunResult { checked: number; sent: number; skipped: number; failed: number }

/**
 * Runs every active alert with a rule once. Each alert fires at most once per IST day
 * (alert_deliveries unique on alert_id + date). WhatsApp sends need the whatsapp_messages consent;
 * web alerts are recorded and marked triggered for the in-app feed. Voice is not wired yet → web.
 */
export async function runAlerts(env: Env, now = new Date(), sender: WhatsAppSender = new CloudApiSender(env)): Promise<RunResult> {
  const db = env.DB;
  const r: RunResult = { checked: 0, sent: 0, skipped: 0, failed: 0 };
  const dateKey = istDate(now).iso;
  const { results: alerts } = await db.prepare(
    `SELECT a.id, a.user_id, a.title, a.rule, a.channel, u.phone FROM alerts a JOIN users u ON u.id = a.user_id
     WHERE a.status = 'active' AND a.rule IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM alert_deliveries d WHERE d.alert_id = a.id AND d.dedupe_key = ?)`,
  ).bind(dateKey).all<AlertRow>();
  const { results: quotes } = await db.prepare('SELECT symbol, price_paise, prev_close_paise FROM market_quotes').all<Quote & { symbol: string }>();
  const quoteBy = new Map(quotes.map((q) => [q.symbol, q]));

  for (const a of alerts) {
    let parsed;
    try { parsed = ruleSchema.safeParse(JSON.parse(a.rule!)); } catch { continue; }
    if (!parsed.success) continue;
    r.checked++;
    const rule = parsed.data;
    const msg = evaluate(rule, now, 'symbol' in rule ? quoteBy.get(rule.symbol) : undefined);
    if (!msg) continue;
    const text = `${a.title}\n${msg}`;

    let status: 'sent' | 'skipped_no_consent' | 'skipped_no_phone' | 'failed' = 'sent';
    let error: string | null = null;
    if (a.channel === 'whatsapp') {
      if (!a.phone) status = 'skipped_no_phone';
      else if (!(await hasConsent(db, a.user_id, 'whatsapp_messages'))) status = 'skipped_no_consent';
      else {
        try { await sender.sendText(a.phone, text); } catch (e) { status = 'failed'; error = String(e).slice(0, 500); }
      }
    }
    const ins = await db.prepare(
      'INSERT OR IGNORE INTO alert_deliveries (id, alert_id, user_id, channel, dedupe_key, status, message, error) VALUES (?,?,?,?,?,?,?,?)',
    ).bind(newId('dlv'), a.id, a.user_id, a.channel, dateKey, status, text, error).run();
    if (!ins.meta.changes) continue;
    if (status === 'sent') {
      r.sent++;
      await db.prepare(`UPDATE alerts SET triggered_at = ? WHERE id = ?`).bind(now.toISOString(), a.id).run();
    } else if (status === 'failed') r.failed++;
    else r.skipped++;
    await db.prepare('INSERT INTO audit_log (id, user_id, actor, action, target_type, target_id, detail) VALUES (?,?,?,?,?,?,?)')
      .bind(newId('aud'), a.user_id, 'system', `alert.${status}`, 'alert', a.id, JSON.stringify({ channel: a.channel, rule: rule.type })).run();
  }
  return r;
}

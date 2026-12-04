import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { body, fail } from '../lib/http';
import { audit } from '../lib/audit';

/** Every table that holds a user's personal data, children first. Keep in sync with migrations (a test checks). */
export const USER_TABLES = [
  'messages', // via conversations
  'turn_metrics', 'conversations', 'nudges', 'push_devices', 'memory_facts', 'investment_transactions', 'holding_theses', 'theses', 'holdings', 'goals', 'alert_deliveries', 'alerts', 'vault_items',
  'whatsapp_inbound', 'order_intents', 'broker_connections', 'connected_apps',
  'checkins', 'financial_profiles', 'consents', 'sessions', 'accounts', 'users',
] as const;

/**
 * DELETE /v1/account — the user's right to erasure (DPDP Act 2023, s.12).
 * Only the signed-in user may call it (never an agent or service token), and must send {"confirm":"DELETE"}.
 * All personal data rows are hard-deleted in one transaction. The audit trail is kept for accountability
 * but scrubbed of IPs and detail, so only the pseudonymous user id and action names remain.
 */
export const account = new Hono<AppEnv>().delete('/', async (c) => {
  const { userId, actor } = c.get('auth');
  if (actor !== 'user') throw fail(403, 'Only the account holder can delete their account');
  await body(c, z.object({ confirm: z.literal('DELETE') }));
  const db = c.env.DB;
  const counts = await db.batch([
    db.prepare('DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)').bind(userId),
    ...USER_TABLES.slice(1).map((t) => db.prepare(`DELETE FROM ${t} WHERE ${t === 'users' ? 'id' : 'user_id'} = ?`).bind(userId)),
    db.prepare('UPDATE audit_log SET ip = NULL, detail = NULL WHERE user_id = ?').bind(userId),
  ]);
  const deleted = Object.fromEntries(USER_TABLES.map((t, i) => [t, counts[i].meta.changes ?? 0]));
  await audit(c, 'account.delete', { type: 'user', id: userId }, { deleted });
  // The deletion record itself carries no IP.
  await db.prepare(`UPDATE audit_log SET ip = NULL WHERE user_id = ? AND action = 'account.delete'`).bind(userId).run();
  return c.json({ ok: true, deleted });
});

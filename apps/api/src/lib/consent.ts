/** Latest consent row for (user, purpose) wins; no row means not granted. */
export async function hasConsent(db: D1Database, userId: string, purpose: string): Promise<boolean> {
  const row = await db.prepare(
    'SELECT granted FROM consents WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
  ).bind(userId, purpose).first<{ granted: number }>();
  return row?.granted === 1;
}

export async function systemAudit(db: D1Database, userId: string | null, actor: string, action: string, detail?: Record<string, unknown>) {
  await db.prepare('INSERT INTO audit_log (id, user_id, actor, action, detail) VALUES (?,?,?,?,?)')
    .bind(`aud_${crypto.randomUUID().replace(/-/g, '')}`, userId, actor, action, detail ? JSON.stringify(detail) : null).run();
}

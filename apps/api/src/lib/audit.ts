import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { newId } from './crypto';

export async function audit(
  c: Context<AppEnv>,
  action: string,
  target?: { type: string; id: string },
  detail?: Record<string, unknown>,
  userId?: string,
) {
  const auth = c.get('auth');
  await c.env.DB.prepare(
    'INSERT INTO audit_log (id, user_id, actor, action, target_type, target_id, ip, detail) VALUES (?,?,?,?,?,?,?,?)',
  )
    .bind(
      newId('aud'),
      userId ?? auth?.userId ?? null,
      auth?.actor ?? 'user',
      action,
      target?.type ?? null,
      target?.id ?? null,
      c.req.header('CF-Connecting-IP') ?? null,
      detail ? JSON.stringify(detail) : null,
    )
    .run();
}

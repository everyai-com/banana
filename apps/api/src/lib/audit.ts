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
  const write = c.env.DB.prepare(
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
  // The audit row is written after the response when the runtime lets us (no extra round trip on every request).
  const ctx = executionCtx(c);
  if (ctx) ctx.waitUntil(write.catch((e) => console.error('audit write failed', action, e)));
  else await write;
}

/** The request's ExecutionContext, or undefined where there is none (tests, some in-process calls). */
export type WaitUntil = { waitUntil(p: Promise<unknown>): void };
export function executionCtx(c: Context<AppEnv>): WaitUntil | undefined {
  try { return c.executionCtx; } catch { return undefined; }
}

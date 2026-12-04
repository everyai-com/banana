import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { newId } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { audit } from '../lib/audit';
import { redact } from '../lib/guard';

const start = z.object({
  channel: z.enum(['voice', 'chat', 'whatsapp']),
  external_id: z.string().max(200).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
const end = z.object({
  status: z.enum(['ended', 'failed']).default('ended'),
  summary: z.string().max(5000).optional(),
  duration_sec: z.number().int().nonnegative().optional(),
});
const msg = z.object({
  role: z.enum(['user', 'assistant', 'tool', 'system']),
  content: z.string().max(20_000),
  tool_name: z.string().max(100).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Call and chat history. Transcript text is *redacted* rather than rejected: people say things
 * on calls, and we must keep the conversation but never the identifier.
 */
export const conversations = new Hono<AppEnv>()
  .get('/', async (c) => {
    const channel = c.req.query('channel');
    const { results } = await c.env.DB.prepare(
      `SELECT cv.*, (SELECT substr(content, 1, 200) FROM messages WHERE conversation_id = cv.id AND role = 'user' ORDER BY created_at, rowid LIMIT 1) AS preview,
        (SELECT COUNT(*) FROM messages WHERE conversation_id = cv.id AND role IN ('user', 'assistant')) AS message_count
       FROM conversations cv WHERE cv.user_id = ? ${channel ? 'AND cv.channel = ?' : ''} ORDER BY cv.started_at DESC LIMIT 100`,
    ).bind(...[c.get('auth').userId, ...(channel ? [channel] : [])]).all();
    return c.json({ items: results });
  })
  .post('/', async (c) => {
    const b = await body(c, start);
    const id = newId('cnv');
    await c.env.DB.prepare('INSERT INTO conversations (id, user_id, channel, external_id, metadata) VALUES (?,?,?,?,?)')
      .bind(id, c.get('auth').userId, b.channel, b.external_id ?? null, b.metadata ? JSON.stringify(b.metadata) : null).run();
    await audit(c, 'conversation.start', { type: 'conversation', id }, { channel: b.channel });
    return c.json({ id, ...b }, 201);
  })
  .get('/:id', async (c) => {
    const conv = await owned(c.env.DB, c.req.param('id'), c.get('auth').userId);
    const { results } = await c.env.DB.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid')
      .bind(conv.id).all();
    return c.json({ ...conv, messages: results });
  })
  .post('/:id/messages', async (c) => {
    const conv = await owned(c.env.DB, c.req.param('id'), c.get('auth').userId);
    const raw = await c.req.json().catch(() => null);
    const items = z.array(msg).max(500).safeParse(Array.isArray(raw) ? raw : [raw]);
    if (!items.success) throw fail(400, items.error.issues[0]?.message ?? 'Bad messages');
    await c.env.DB.batch(items.data.map((m) =>
      c.env.DB.prepare('INSERT INTO messages (id, conversation_id, role, content, tool_name, metadata) VALUES (?,?,?,?,?,?)')
        .bind(newId('msg'), conv.id, m.role, redact(m.content), m.tool_name ?? null, m.metadata ? redact(JSON.stringify(m.metadata)) : null)));
    return c.json({ ok: true, count: items.data.length }, 201);
  })
  .post('/:id/end', async (c) => {
    const conv = await owned(c.env.DB, c.req.param('id'), c.get('auth').userId);
    const b = await body(c, end);
    await c.env.DB.prepare(`UPDATE conversations SET status = ?, summary = ?, duration_sec = ?, ended_at = datetime('now') WHERE id = ?`)
      .bind(b.status, b.summary ?? null, b.duration_sec ?? null, conv.id).run();
    await audit(c, 'conversation.end', { type: 'conversation', id: conv.id });
    return c.json({ ok: true });
  });

async function owned(db: D1Database, id: string, userId: string) {
  const row = await db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').bind(id, userId).first<{ id: string }>();
  if (!row) throw fail(404, 'Not found');
  return row;
}

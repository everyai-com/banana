import { Hono } from 'hono';
import type { ZodObject, ZodRawShape } from 'zod';
import type { AppEnv } from '../types';
import { newId } from './crypto';
import { body, fail } from './http';
import { audit } from './audit';

/** Generic user-scoped CRUD over a table. Column names come from the zod schema only (never from input keys). */
export function userCrud<S extends ZodRawShape>(opts: {
  table: string;
  prefix: string;
  schema: ZodObject<S>;
  orderBy: string;
  auditType: string;
  /** Set updated_at on PATCH. Only for tables that have the column (alerts don't). */
  touch?: boolean;
}) {
  const { table, prefix, schema, orderBy, auditType, touch = true } = opts;
  const cols = Object.keys(schema.shape);
  return new Hono<AppEnv>()
    .get('/', async (c) => {
      const { results } = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY ${orderBy}`)
        .bind(c.get('auth').userId).all();
      return c.json({ items: results });
    })
    .get('/:id', async (c) => {
      const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`)
        .bind(c.req.param('id'), c.get('auth').userId).first();
      if (!row) throw fail(404, 'Not found');
      return c.json(row);
    })
    .post('/', async (c) => {
      const b = (await body(c, schema)) as Record<string, unknown>;
      const id = newId(prefix);
      const keys = cols.filter((k) => b[k] !== undefined);
      await c.env.DB.prepare(
        `INSERT INTO ${table} (id, user_id, ${keys.join(',')}) VALUES (?,?,${keys.map(() => '?').join(',')})`,
      ).bind(id, c.get('auth').userId, ...keys.map((k) => b[k] as never)).run();
      await audit(c, `${auditType}.create`, { type: auditType, id });
      return c.json(await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first(), 201);
    })
    .patch('/:id', async (c) => {
      const b = (await body(c, schema.partial())) as Record<string, unknown>;
      const keys = cols.filter((k) => b[k] !== undefined);
      if (!keys.length) throw fail(400, 'Nothing to update');
      const r = await c.env.DB.prepare(
        `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(',')}${touch ? `, updated_at = datetime('now')` : ''} WHERE id = ? AND user_id = ?`,
      ).bind(...keys.map((k) => b[k] as never), c.req.param('id'), c.get('auth').userId).run();
      if (!r.meta.changes) throw fail(404, 'Not found');
      await audit(c, `${auditType}.update`, { type: auditType, id: c.req.param('id') }, { fields: keys });
      return c.json(await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(c.req.param('id')).first());
    })
    .delete('/:id', async (c) => {
      const r = await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`)
        .bind(c.req.param('id'), c.get('auth').userId).run();
      if (!r.meta.changes) throw fail(404, 'Not found');
      await audit(c, `${auditType}.delete`, { type: auditType, id: c.req.param('id') });
      return c.json({ ok: true });
    });
}

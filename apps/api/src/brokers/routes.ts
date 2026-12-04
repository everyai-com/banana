import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { newId } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { audit } from '../lib/audit';
import { findForbidden, kindList } from '../lib/guard';
import { ADAPTERS } from './mock';

const orderSchema = z.object({ connection_id: z.string(), side: z.enum(['buy', 'sell']), symbol: z.string().min(1).max(40), quantity: z.number().positive() });

async function ownConnection(db: D1Database, userId: string, id: string) {
  const row = await db.prepare(`SELECT * FROM broker_connections WHERE id = ? AND user_id = ? AND status = 'active'`).bind(id, userId).first<{ id: string; provider: string }>();
  if (!row) throw fail(404, 'Connection not found');
  return row;
}

export const brokers = new Hono<AppEnv>()
  .get('/providers', (c) => c.json({ items: Object.keys(ADAPTERS), order_execution: c.env.FEATURE_ORDER_EXECUTION === 'true' }))
  .get('/connections', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM broker_connections WHERE user_id = ? ORDER BY created_at DESC').bind(c.get('auth').userId).all();
    return c.json({ items: results });
  })
  .post('/connections', async (c) => {
    const b = await body(c, z.object({ provider: z.enum(Object.keys(ADAPTERS) as [string, ...string[]]), label: z.string().max(80).optional() }));
    const id = newId('brk');
    await c.env.DB.prepare('INSERT INTO broker_connections (id, user_id, provider, label) VALUES (?,?,?,?)').bind(id, c.get('auth').userId, b.provider, b.label ?? null).run();
    await audit(c, 'broker.connect', { type: 'broker_connection', id }, { provider: b.provider });
    return c.json({ id, ...b }, 201);
  })
  .delete('/connections/:id', async (c) => {
    const conn = await ownConnection(c.env.DB, c.get('auth').userId, c.req.param('id'));
    await c.env.DB.prepare(`UPDATE broker_connections SET status = 'revoked' WHERE id = ?`).bind(conn.id).run();
    await audit(c, 'broker.disconnect', { type: 'broker_connection', id: conn.id });
    return c.json({ ok: true });
  })
  /** Upload a CSV/CAS export. Replaces holdings with the same symbol; adds the rest. */
  .post('/connections/:id/import', async (c) => {
    const { userId } = c.get('auth');
    const conn = await ownConnection(c.env.DB, userId, c.req.param('id'));
    const { content } = z.object({ content: z.string().min(1).max(500_000) }).parse(await c.req.json());
    const found = findForbidden(content);
    if (found.length) throw fail(422, `Banana never stores ${kindList(found)}. Remove those columns and try again.`);
    const rows = ADAPTERS[conn.provider].importHoldings(content);
    if (!rows.length) throw fail(400, 'No holdings found in the file');
    const db = c.env.DB;
    const stmts = rows.flatMap((h) => [
      db.prepare('DELETE FROM holdings WHERE user_id = ? AND symbol = ? AND asset_type = ?').bind(userId, h.symbol, h.asset_type),
      db.prepare(`INSERT INTO holdings (id, user_id, asset_type, symbol, name, exchange, quantity, avg_cost_paise, last_price_paise, price_updated_at)
                  VALUES (?,?,?,?,?,?,?,?,?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END)`)
        .bind(newId('hld'), userId, h.asset_type, h.symbol, h.name, h.exchange ?? null, h.quantity, h.avg_cost_paise, h.last_price_paise ?? null, h.last_price_paise ?? null),
    ]);
    stmts.push(db.prepare(`UPDATE broker_connections SET last_sync_at = datetime('now') WHERE id = ?`).bind(conn.id));
    await db.batch(stmts);
    await audit(c, 'broker.import', { type: 'broker_connection', id: conn.id }, { count: rows.length });
    return c.json({ imported: rows.length });
  })
  /** Agents (or the user) may propose an order; it only waits for confirmation. */
  .post('/orders', async (c) => {
    const b = await body(c, orderSchema);
    const { userId } = c.get('auth');
    await ownConnection(c.env.DB, userId, b.connection_id);
    const id = newId('ord');
    await c.env.DB.prepare('INSERT INTO order_intents (id, user_id, connection_id, side, symbol, quantity) VALUES (?,?,?,?,?,?)')
      .bind(id, userId, b.connection_id, b.side, b.symbol.toUpperCase(), b.quantity).run();
    await audit(c, 'order.propose', { type: 'order', id }, { side: b.side, symbol: b.symbol, quantity: b.quantity });
    return c.json({ id, status: 'pending_confirmation' }, 201);
  })
  .post('/orders/:id/cancel', async (c) => {
    const res = await c.env.DB.prepare(`UPDATE order_intents SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending_confirmation'`)
      .bind(c.req.param('id'), c.get('auth').userId).run();
    if (!res.meta.changes) throw fail(404, 'No pending order');
    await audit(c, 'order.cancel', { type: 'order', id: c.req.param('id') });
    return c.json({ ok: true });
  })
  /** Only the user themself (session, not a service/agent) can confirm, and only with the flag on. */
  .post('/orders/:id/confirm', async (c) => {
    const { userId, actor } = c.get('auth');
    if (actor !== 'user') throw fail(403, 'Orders must be confirmed by the user in the app');
    if (c.env.FEATURE_ORDER_EXECUTION !== 'true') throw fail(403, 'Order execution is not enabled');
    const db = c.env.DB;
    const o = await db.prepare(`SELECT o.*, b.provider FROM order_intents o JOIN broker_connections b ON b.id = o.connection_id
                                WHERE o.id = ? AND o.user_id = ? AND o.status = 'pending_confirmation' AND b.status = 'active'`)
      .bind(c.req.param('id'), userId).first<{ id: string; provider: string; side: 'buy' | 'sell'; symbol: string; quantity: number }>();
    if (!o) throw fail(404, 'No pending order');
    const adapter = ADAPTERS[o.provider];
    if (!adapter?.placeOrder) throw fail(409, `${o.provider} does not support placing orders`);
    await db.prepare(`UPDATE order_intents SET status = 'confirmed', confirmed_at = datetime('now') WHERE id = ?`).bind(o.id).run();
    const { broker_ref } = await adapter.placeOrder({ side: o.side, symbol: o.symbol, quantity: o.quantity });
    await db.prepare(`UPDATE order_intents SET status = 'executed', broker_ref = ? WHERE id = ?`).bind(broker_ref, o.id).run();
    await audit(c, 'order.execute', { type: 'order', id: o.id }, { broker_ref });
    return c.json({ id: o.id, status: 'executed', broker_ref });
  });

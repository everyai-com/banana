import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { decrypt, encrypt, importVaultKey, newId } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { audit } from '../lib/audit';

const item = z.object({
  kind: z.enum(['note', 'nominee', 'insurance_policy', 'broker_name', 'advisor_contact', 'will_location', 'other']),
  label: z.string().min(1).max(120),
  value: z.string().min(1).max(10_000),
});

const aad = (userId: string, id: string) => `${userId}:${id}`;

/** Encrypted at rest with AES-256-GCM. List never returns values; GET /:id decrypts and is audited. */
export const vault = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, kind, label, created_at, updated_at FROM vault_items WHERE user_id = ? ORDER BY updated_at DESC',
    ).bind(c.get('auth').userId).all();
    return c.json({ items: results });
  })
  .post('/', async (c) => {
    const b = await body(c, item);
    const { userId } = c.get('auth');
    const id = newId('vlt');
    const { ciphertext, iv } = await encrypt(await importVaultKey(c.env.VAULT_KEY), b.value, aad(userId, id));
    await c.env.DB.prepare('INSERT INTO vault_items (id, user_id, kind, label, ciphertext, iv) VALUES (?,?,?,?,?,?)')
      .bind(id, userId, b.kind, b.label, ciphertext, iv).run();
    await audit(c, 'vault.create', { type: 'vault_item', id }, { kind: b.kind });
    return c.json({ id, kind: b.kind, label: b.label }, 201);
  })
  .get('/:id', async (c) => {
    const { userId } = c.get('auth');
    const row = await c.env.DB.prepare('SELECT * FROM vault_items WHERE id = ? AND user_id = ?')
      .bind(c.req.param('id'), userId).first<{ id: string; kind: string; label: string; ciphertext: string; iv: string }>();
    if (!row) throw fail(404, 'Not found');
    const value = await decrypt(await importVaultKey(c.env.VAULT_KEY), row.ciphertext, row.iv, aad(userId, row.id));
    await audit(c, 'vault.read', { type: 'vault_item', id: row.id });
    return c.json({ id: row.id, kind: row.kind, label: row.label, value });
  })
  .delete('/:id', async (c) => {
    const r = await c.env.DB.prepare('DELETE FROM vault_items WHERE id = ? AND user_id = ?')
      .bind(c.req.param('id'), c.get('auth').userId).run();
    if (!r.meta.changes) throw fail(404, 'Not found');
    await audit(c, 'vault.delete', { type: 'vault_item', id: c.req.param('id') });
    return c.json({ ok: true });
  });

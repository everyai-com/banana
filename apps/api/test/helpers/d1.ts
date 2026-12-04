/** Minimal D1 stand-in over node:sqlite, so route tests run in plain Node/CI without wrangler. */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

type Row = Record<string, unknown>;

class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private args: unknown[] = []) {}
  bind(...args: unknown[]) { return new Stmt(this.db, this.sql, args); }
  private params() { return this.args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : a)) as never[]; }
  async all<T = Row>() { return { results: this.db.prepare(this.sql).all(...this.params()) as T[], success: true, meta: {} }; }
  async first<T = Row>(col?: string) {
    const r = this.db.prepare(this.sql).get(...this.params()) as Row | undefined;
    return (r ? (col ? r[col] : r) : null) as T | null;
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params());
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  exec() { return /^\s*(select|with)/i.test(this.sql) ? this.all() : this.run(); }
}

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const dir = join(import.meta.dirname, '../../migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, f), 'utf8'));
  const d1 = {
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec('BEGIN');
      try { const out = []; for (const s of stmts) out.push(await s.exec()); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  return { d1: d1 as unknown as D1Database, raw: db };
}

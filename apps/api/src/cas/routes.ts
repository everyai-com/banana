/**
 * POST /v1/import/cas: import a CAMS/KFintech CAS from the text of its PDF (the browser opens the PDF, so the
 * PDF password stays on the device). Identifiers are stripped before parsing; the text itself is never stored.
 * Each scheme becomes a mutual_fund holding keyed by its AMFI scheme code (looked up on mfapi.in from the ISIN)
 * so live NAVs work, and its transactions replace earlier ones for the tax view.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { audit } from '../lib/audit';
import { newId } from '../lib/crypto';
import { fail } from '../lib/http';
import { findForbidden } from '../lib/guard';
import { classifyFund } from '../insights/funds';
import { parseCas, redactStatement, type CasScheme } from './parse';

const MF = 'https://api.mfapi.in/mf';
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
const option = (s: string) => (/idcw|dividend|payout|reinvest/i.test(s) ? 'idcw' : 'growth');

/** The words of a scheme name that identify the fund, without plan/option noise: "Axis Bluechip Fund". */
export function searchQuery(name: string) {
  return name.split(/\s+-\s+|\(/)[0].replace(/\b(direct|regular|plan|growth|option|idcw|dividend)\b/gi, '').replace(/\s+/g, ' ').trim();
}

/** Finds the AMFI scheme code for a CAS scheme: mfapi.in search by name, confirmed by ISIN in the scheme's metadata. */
export async function resolveSchemeCode(s: CasScheme, f: typeof fetch = fetch): Promise<{ code: string | null; category?: string; house?: string }> {
  const get = async (url: string) => { const r = await f(url, { headers: { 'User-Agent': 'banana-api' }, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`mfapi ${r.status}`); return r.json() as Promise<any>; };
  const verify = async (code: string) => {
    const d = await get(`${MF}/${code}`).catch(() => null);
    const m = d?.meta ?? {};
    const ok = !s.isin || m.isin_growth === s.isin || m.isin_div_reinvestment === s.isin;
    return ok ? { code, category: m.scheme_category, house: m.fund_house } : null;
  };
  if (s.amfi_code) { const v = await verify(s.amfi_code); if (v) return v; }
  const list = (await get(`${MF}/search?q=${encodeURIComponent(searchQuery(s.name))}`).catch(() => [])) as { schemeCode: number; schemeName: string }[];
  if (!Array.isArray(list) || !list.length) return { code: null };
  const plan = classifyFund(s.name).plan, opt = option(s.name), want = new Set(words(s.name));
  const ranked = list.map((c) => {
    const p = classifyFund(c.schemeName).plan;
    const score = words(c.schemeName).filter((w) => want.has(w)).length
      + (p === plan ? 5 : p !== 'unknown' && plan !== 'unknown' ? -10 : 0) + (option(c.schemeName) === opt ? 3 : -3);
    return { code: String(c.schemeCode), score };
  }).sort((a, b) => b.score - a.score);
  for (const c of ranked.slice(0, 3)) { const v = await verify(c.code); if (v) return v; }
  return { code: null };
}

export const casImport = new Hono<AppEnv>().post('/cas', async (c) => {
  const { userId } = c.get('auth');
  const parsed = z.object({ text: z.string().min(20).max(3_000_000) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw fail(400, 'Send the statement text as {"text": "..."}');
  const clean = redactStatement(parsed.data.text);
  const stmt = parseCas(clean);
  const holdingsToSave = stmt.schemes.filter((s) => s.units > 0 || s.transactions.length);
  if (!holdingsToSave.length) throw fail(400, stmt.warnings[0] ?? 'No schemes found in the statement');

  const db = c.env.DB;
  const resolved = new Map<CasScheme, Awaited<ReturnType<typeof resolveSchemeCode>>>();
  for (let i = 0; i < holdingsToSave.length; i += 5)
    await Promise.all(holdingsToSave.slice(i, i + 5).map(async (s) => resolved.set(s, await resolveSchemeCode(s).catch(() => ({ code: null })))));

  const stmts: D1PreparedStatement[] = [];
  const out: { name: string; symbol: string; units: number; value_rupees: number | null; live_nav: boolean }[] = [];
  let txnCount = 0;
  for (const s of holdingsToSave) {
    const r = resolved.get(s) ?? { code: null };
    const symbol = r.code ?? s.isin ?? s.name.slice(0, 40);
    // Never store anything the guard would refuse (a missed identifier in a name, say).
    if (findForbidden(`${s.name} ${symbol}`).length) { stmt.warnings.push('Skipped a scheme whose name looked like it held an identifier.'); continue; }
    const buys = s.transactions.filter((t) => t.kind === 'buy');
    const acquired = buys.length ? buys.reduce((a, t) => (t.date < a ? t.date : a), buys[0].date) : null;
    // Same fund imported before (by code or ISIN) is replaced, along with its transactions.
    stmts.push(db.prepare(`DELETE FROM holdings WHERE user_id = ? AND asset_type = 'mutual_fund' AND (symbol = ? OR symbol = ? OR (isin IS NOT NULL AND isin = ?))`)
      .bind(userId, symbol, s.isin ?? symbol, s.isin ?? ''));
    stmts.push(db.prepare(`DELETE FROM investment_transactions WHERE user_id = ? AND asset_type = 'mutual_fund' AND (symbol = ? OR symbol = ?)`)
      .bind(userId, symbol, s.isin ?? symbol));
    if (s.units > 0) {
      const avg = s.cost_paise != null ? Math.round(s.cost_paise / s.units) : buys.length ? Math.round(buys.reduce((a, t) => a + t.amount_paise, 0) / buys.reduce((a, t) => a + t.units, 0)) : (s.nav_paise ?? 0);
      stmts.push(db.prepare(
        `INSERT INTO holdings (id, user_id, asset_type, symbol, name, quantity, avg_cost_paise, last_price_paise, price_date, price_updated_at, isin, fund_category, fund_house, acquired_at)
         VALUES (?,?, 'mutual_fund', ?,?,?,?,?,?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END, ?,?,?,?)`,
      ).bind(newId('hld'), userId, symbol, s.name.slice(0, 200), s.units, avg, s.nav_paise, s.nav_date, s.nav_paise, s.isin, r.category ?? null, r.house ?? s.fund_house, acquired));
      out.push({ name: s.name, symbol, units: s.units, value_rupees: s.value_paise != null ? Math.round(s.value_paise / 100) : null, live_nav: !!r.code });
    }
    for (const t of s.transactions) {
      stmts.push(db.prepare(`INSERT INTO investment_transactions (id, user_id, asset_type, symbol, txn_date, kind, units, price_paise, source) VALUES (?,?, 'mutual_fund', ?,?,?,?,?, 'cas')`)
        .bind(newId('txn'), userId, symbol, t.date, t.kind, t.units, t.price_paise));
      txnCount++;
    }
  }
  const provider = stmt.registrar === 'KFINTECH' ? 'kfintech' : 'cams';
  stmts.push(db.prepare(
    `INSERT INTO connected_apps (id, user_id, provider, status, detail, last_sync_at) VALUES (?,?,?, 'connected', ?, datetime('now'))
     ON CONFLICT(user_id, provider) DO UPDATE SET status = 'connected', detail = excluded.detail, last_sync_at = excluded.last_sync_at`,
  ).bind(newId('app'), userId, provider, `CAS import, ${out.length} funds`));
  await db.batch(stmts);
  await audit(c, 'cas.import', undefined, { schemes: out.length, transactions: txnCount, registrar: stmt.registrar });
  const unmatched = out.filter((h) => !h.live_nav).length;
  if (unmatched) stmt.warnings.push(`${unmatched} fund${unmatched > 1 ? 's' : ''} couldn't be matched to an AMFI scheme code, so ${unmatched > 1 ? 'their NAVs stay' : 'its NAV stays'} at the statement value.`);
  return c.json({ imported: out.length, transactions: txnCount, period: stmt.period, registrar: stmt.registrar, holdings: out, warnings: stmt.warnings });
});

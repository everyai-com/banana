import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { casDate, casNum, parseCas, redactStatement } from '../src/cas/parse';
import { searchQuery } from '../src/cas/routes';
import { harness } from './helpers/app';

const FIXTURE = readFileSync(join(import.meta.dirname, 'fixtures/cas-cams.txt'), 'utf8');

describe('CAS parser', () => {
  it('reads dates and Indian-format numbers', () => {
    expect(casDate('03-Dec-2026')).toBe('2026-12-03');
    expect(casDate('3-Jan-2024')).toBe('2024-01-03');
    expect(casNum('1,23,456.78')).toBe(123456.78);
    expect(casNum('(1,800.00)')).toBe(-1800);
  });

  it('strips identifiers before parsing', () => {
    const r = redactStatement(FIXTURE);
    for (const s of ['ABCPE1234F', 'asha.test@example.com', '9876543210', '1234567/89', 'ABCD0123456', 'Ravi Test', 'XXXXXX1234']) expect(r).not.toContain(s);
    expect(r).toContain('INF179K01UT0');
    expect(r).toContain('HDFC Flexi Cap Fund');
  });

  it('parses schemes, closing balances and transactions', () => {
    const s = parseCas(redactStatement(FIXTURE));
    expect(s.period).toEqual({ from: '2023-04-01', to: '2026-12-04' });
    expect(s.registrar).toBe('MIXED');
    expect(s.schemes.map((x) => x.name)).toEqual([
      'HDFC Flexi Cap Fund - Direct Plan - Growth Option',
      'Parag Parikh Flexi Cap Fund - Regular Plan - Growth',
      'Axis Small Cap Fund - Direct Growth',
    ]);
    const [hdfc, ppfas, axis] = s.schemes;
    expect(hdfc).toMatchObject({ isin: 'INF179K01UT0', fund_house: 'HDFC Mutual Fund', registrar: 'CAMS', units: 10.033, nav_paise: 191245, nav_date: '2026-12-03', cost_paise: 1365925, value_paise: 1918765 });
    expect(hdfc.transactions).toEqual([
      { date: '2023-04-10', kind: 'buy', units: 7.462, price_paise: 134000, amount_paise: 999950, description: 'Purchase - via Internet' },
      { date: '2023-05-10', kind: 'buy', units: 3.571, price_paise: 140010, amount_paise: 499975, description: 'Systematic Investment Purchase' },
      { date: '2026-01-15', kind: 'sell', units: 1, price_paise: 180000, amount_paise: 180000, description: 'Redemption' },
    ]);
    // Closing figures spread over the next lines still count.
    expect(ppfas).toMatchObject({ units: 471.377, nav_paise: 8812, cost_paise: 3100000, value_paise: 4153774 });
    // Scheme name wrapped before "ISIN:"; a switch-out is a sell.
    expect(axis).toMatchObject({ isin: 'INF846K01K35', registrar: 'KFINTECH', units: 0 });
    expect(axis.transactions[0]).toMatchObject({ kind: 'sell', units: 50 });
    expect(s.warnings.some((w) => w.startsWith('Parag Parikh'))).toBe(true);
  });

  it('says so when nothing parses', () => {
    expect(parseCas('hello\nworld').warnings[0]).toMatch(/No schemes found/);
  });

  it('builds a clean mfapi search query', () => {
    expect(searchQuery('HDFC Flexi Cap Fund - Direct Plan - Growth Option')).toBe('HDFC Flexi Cap Fund');
    expect(searchQuery('Axis Small Cap Fund Direct Growth')).toBe('Axis Small Cap Fund');
  });
});

describe('POST /v1/import/cas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('imports holdings with AMFI codes and transactions, and never stores identifiers', async () => {
    const meta: Record<string, { isin_growth: string; scheme_category: string; fund_house: string }> = {
      '118955': { isin_growth: 'INF179K01UT0', scheme_category: 'Equity Scheme - Flexi Cap Fund', fund_house: 'HDFC Mutual Fund' },
      '118954': { isin_growth: 'INF179K01UU8', scheme_category: 'Equity Scheme - Flexi Cap Fund', fund_house: 'HDFC Mutual Fund' },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
      if (u.host !== 'api.mfapi.in') throw new Error(`unexpected ${u}`);
      if (u.pathname === '/mf/search') {
        const q = u.searchParams.get('q') ?? '';
        if (q.startsWith('HDFC')) return json([
          { schemeCode: 118954, schemeName: 'HDFC Flexi Cap Fund - Regular Plan - Growth' },
          { schemeCode: 118955, schemeName: 'HDFC Flexi Cap Fund - Direct Plan - Growth Option' },
        ]);
        return json([]);
      }
      const code = u.pathname.split('/').pop()!;
      return json({ meta: meta[code] ?? {}, data: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const h = harness();
    const { token, userId } = await h.signup();
    const r = await h.call('POST', '/v1/import/cas', { token, body: { text: FIXTURE } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ imported: 2, transactions: 5, registrar: 'MIXED' });
    expect(r.json.holdings[0]).toMatchObject({ symbol: '118955', live_nav: true });
    expect(r.json.holdings[1]).toMatchObject({ symbol: 'INF879O01019', live_nav: false });
    expect(r.json.warnings.some((w: string) => w.includes("couldn't be matched"))).toBe(true);

    const hd = h.rows(`SELECT * FROM holdings WHERE user_id = ? AND symbol = '118955'`, userId)[0];
    expect(hd).toMatchObject({ quantity: 10.033, avg_cost_paise: Math.round(1365925 / 10.033), last_price_paise: 191245, isin: 'INF179K01UT0', acquired_at: '2023-04-10', fund_category: 'Equity Scheme - Flexi Cap Fund' });
    expect(h.rows(`SELECT kind, units FROM investment_transactions WHERE user_id = ? AND symbol = '118955' ORDER BY txn_date`, userId)).toHaveLength(3);
    // The fully switched-out fund keeps its sale for the tax view but has no holding.
    expect(h.rows(`SELECT 1 FROM holdings WHERE isin = 'INF846K01K35'`)).toHaveLength(0);
    expect(h.rows(`SELECT 1 FROM investment_transactions WHERE symbol = 'INF846K01K35'`)).toHaveLength(1);
    expect(h.rows(`SELECT provider FROM connected_apps WHERE user_id = ?`, userId)).toEqual([{ provider: 'cams' }]);

    const everything = JSON.stringify([h.rows('SELECT * FROM holdings'), h.rows('SELECT * FROM investment_transactions'), h.rows('SELECT * FROM audit_log'), h.rows('SELECT * FROM connected_apps')]);
    for (const s of ['ABCPE1234F', 'asha.test@example.com', '9876543210', '1234567', 'ABCD0123456']) expect(everything).not.toContain(s);

    // Re-importing replaces rather than duplicates; the tax view sees the CAS lots.
    await h.call('POST', '/v1/import/cas', { token, body: { text: FIXTURE } });
    expect(h.rows(`SELECT COUNT(*) n FROM holdings WHERE user_id = ?`, userId)[0].n).toBe(2);
    expect(h.rows(`SELECT COUNT(*) n FROM investment_transactions WHERE user_id = ?`, userId)[0].n).toBe(5);
    const tax = await h.call('GET', '/v1/insights/tax', { token });
    expect(tax.json.unrealised.by_holding.find((x: any) => x.name.startsWith('HDFC'))).toMatchObject({ dates_estimated: false });
  });

  it('rejects text with no schemes', async () => {
    const h = harness();
    const { token } = await h.signup();
    const r = await h.call('POST', '/v1/import/cas', { token, body: { text: 'This is not a statement at all, sorry.' } });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/detailed CAS/);
  });
});

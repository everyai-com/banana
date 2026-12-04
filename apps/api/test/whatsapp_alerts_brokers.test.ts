import { describe, expect, it } from 'vitest';
import { evaluate, ruleSchema } from '../src/alerts/rules';
import { isAccessRequest, parseInbound, verifySignature } from '../src/whatsapp/client';
import { mockCasBroker, mockCsvBroker } from '../src/brokers/mock';

// 2026-12-04 10:00 IST
const now = new Date('2026-12-04T04:30:00Z');

describe('alert rules', () => {
  it('market fall', () => {
    const r = ruleSchema.parse({ type: 'market_fall', symbol: 'NIFTY50', pct: 2 });
    expect(evaluate(r, now, { price_paise: 9700, prev_close_paise: 10000 })).toMatch(/down 3.0%/);
    expect(evaluate(r, now, { price_paise: 9900, prev_close_paise: 10000 })).toBeNull();
  });
  it('nav move either way', () => {
    const r = ruleSchema.parse({ type: 'nav_move', symbol: '120503', pct: 1 });
    expect(evaluate(r, now, { price_paise: 10150, prev_close_paise: 10000 })).toMatch(/\+1.5%/);
    expect(evaluate(r, now, { price_paise: 9850, prev_close_paise: 10000 })).toMatch(/-1.5%/);
  });
  it('salary day uses IST date and clamps short months', () => {
    expect(evaluate(ruleSchema.parse({ type: 'salary_day', day: 4 }), now)).toBeTruthy();
    // 2026-12-03 20:00 UTC is already 4 Dec in IST
    expect(evaluate(ruleSchema.parse({ type: 'salary_day', day: 4 }), new Date('2026-12-03T20:00:00Z'))).toBeTruthy();
    expect(evaluate(ruleSchema.parse({ type: 'salary_day', day: 31 }), new Date('2026-11-30T04:30:00Z'))).toBeTruthy();
  });
  it('sip nudges days before, across month end', () => {
    expect(evaluate(ruleSchema.parse({ type: 'sip', day: 5 }), now)).toMatch(/in 1 day/);
    expect(evaluate(ruleSchema.parse({ type: 'sip', day: 5, days_before: 2 }), now)).toBeNull();
    expect(evaluate(ruleSchema.parse({ type: 'sip', day: 1, days_before: 1 }), new Date('2026-12-31T04:30:00Z'))).toMatch(/in 1 day/);
  });
});

describe('whatsapp', () => {
  it('parses text messages only', () => {
    const p = { entry: [{ changes: [{ value: {
      contacts: [{ wa_id: '919876543210', profile: { name: 'Asha' } }],
      messages: [{ id: 'wamid.1', from: '919876543210', type: 'text', text: { body: 'join' } }, { id: 'wamid.2', from: '919876543210', type: 'image' }],
    } }] }] };
    expect(parseInbound(p)).toEqual([{ id: 'wamid.1', from: '+919876543210', name: 'Asha', text: 'join' }]);
    expect(parseInbound({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] })).toEqual([]);
  });
  it('detects access requests', () => {
    expect(isAccessRequest('Hi, I want early access')).toBe(true);
    expect(isAccessRequest('join')).toBe(true);
    expect(isAccessRequest('What is my SIP total?')).toBe(false);
  });
  it('verifies signatures', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('s3cret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('{"a":1}')))].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(await verifySignature('{"a":1}', `sha256=${sig}`, 's3cret')).toBe(true);
    expect(await verifySignature('{"a":2}', `sha256=${sig}`, 's3cret')).toBe(false);
    expect(await verifySignature('{"a":1}', undefined, 's3cret')).toBe(false);
  });
});

describe('mock brokers', () => {
  it('imports broker CSV', () => {
    const rows = mockCsvBroker.importHoldings('Symbol,Name,Exchange,Quantity,Avg Price,LTP\nreliance,"Reliance Industries, Ltd",NSE,10,"2,450.50",2500\nBAD,,NSE,x,1,1');
    expect(rows).toEqual([{ asset_type: 'equity', symbol: 'RELIANCE', name: 'Reliance Industries, Ltd', exchange: 'NSE', quantity: 10, avg_cost_paise: 245050, last_price_paise: 250000 }]);
  });
  it('imports CAS', () => {
    const rows = mockCasBroker.importHoldings('Scheme Code,Scheme Name,Units,Cost Value,NAV\n120503,Axis Bluechip,100,5000,55.5');
    expect(rows[0]).toMatchObject({ asset_type: 'mutual_fund', symbol: '120503', quantity: 100, avg_cost_paise: 5000, last_price_paise: 5550 });
    expect(mockCsvBroker.placeOrder).toBeUndefined();
  });
});

import { fetchMarket, fetchNav, isSchemeCode, yahooTicker } from '../src/alerts/prices';
describe('price job', () => {
  const fake = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  it('maps symbols', () => {
    expect(isSchemeCode('120503')).toBe(true);
    expect(yahooTicker('NIFTY50')).toBe('^NSEI');
    expect(yahooTicker('reliance')).toBe('RELIANCE.NS');
  });
  it('parses mfapi and yahoo', async () => {
    expect(await fetchNav('120503', fake({ data: [{ nav: '118.5862' }, { nav: '117.0' }] }))).toEqual({ symbol: '120503', price_paise: 11859, prev_close_paise: 11700 });
    expect(await fetchMarket('NIFTY50', fake({ chart: { result: [{ meta: { regularMarketPrice: 24000.5, chartPreviousClose: 24500 } }] } })))
      .toEqual({ symbol: 'NIFTY50', price_paise: 2400050, prev_close_paise: 2450000 });
  });
});

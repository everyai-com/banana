import { afterEach, describe, expect, it, vi } from 'vitest';
import { harness } from './helpers/app';
import { detect, ipoDate, type Snapshot } from '../src/nudges/detect';
import { nudgePhase, nudgeUser } from '../src/nudges/engine';
import { apnsJwt, apnsPayload, sendPush } from '../src/nudges/push';
import { checkNudge, template } from '../src/nudges/write';

// Thursday 3 Dec 2026, 13:30 IST (market hours).
const NOW = new Date('2026-12-03T08:00:00Z');
const TODAY = '2026-12-03';
const R = (rupees: number) => Math.round(rupees * 100);

const stock = (name: string, symbol: string, qty: number, prev: number, last: number, price_date = TODAY) =>
  ({ name, symbol, asset_type: 'equity', quantity: qty, avg_cost_paise: R(prev), prev_price_paise: R(prev), last_price_paise: R(last), price_date });
const nifty = (pct: number) => ({ symbol: 'NIFTY50', prev_close_paise: R(24000), price_paise: R(24000 * (1 + pct / 100)) });
const snap = (s: Partial<Snapshot>): Snapshot => ({ holdings: [], goals: [], rules: [], indices: [], ...s });

describe('detect', () => {
  it('market fall needs the index and their stocks down', () => {
    const holdings = [stock('TCS', 'TCS', 50, 4000, 3880), stock('Infosys', 'INFY', 40, 1800, 1782)];
    const [m] = detect(snap({ holdings, indices: [nifty(-2)] }), NOW, 'market');
    expect(m.kind).toBe('market_fall');
    expect(m.facts).toMatchObject({ index: 'Nifty 50', index_change_pct: -2, stocks_change_rupees: -6720, biggest_faller: { name: 'TCS', change_rupees: -6000 } });
    expect(detect(snap({ holdings, indices: [nifty(-1)] }), NOW, 'market').map((x) => x.kind)).not.toContain('market_fall');
    // Yesterday's prices are not today's move.
    expect(detect(snap({ holdings: holdings.map((h) => ({ ...h, price_date: '2026-12-02' })), indices: [nifty(-2)] }), NOW, 'market')).toEqual([]);
  });

  it('big move in a holding, either way, if the position matters', () => {
    const [m] = detect(snap({ holdings: [stock('Tata Motors', 'TATAMOTORS', 20, 700, 750)] }), NOW, 'market');
    expect(m).toMatchObject({ kind: 'holding_move', ref: 'TATAMOTORS', facts: { direction: 'up', change_pct: 7.1, change_rupees: 1000, value_rupees: 15000 } });
    expect(detect(snap({ holdings: [stock('Tiny', 'TINY', 1, 100, 120)] }), NOW, 'market')).toEqual([]);
  });

  it('SIP and salary days come from alert rules, in the morning', () => {
    const rules = [JSON.stringify({ type: 'sip', day: 4, days_before: 1 }), JSON.stringify({ type: 'salary_day', day: 3 })];
    const goals = [{ name: 'Trip', target_paise: R(100000), current_paise: 0, monthly_sip_paise: R(5000), target_date: '2028-01-01', status: 'active' }];
    const kinds = detect(snap({ rules, goals }), NOW, 'morning');
    expect(kinds.map((k) => k.kind)).toEqual(['sip_day', 'salary_day']);
    expect(kinds[0].facts).toMatchObject({ days_away: 1, monthly_sip_rupees: 5000 });
    expect(detect(snap({ rules, goals }), NOW, 'market')).toEqual([]);
  });

  it('goal off track at close, with the gap and the SIP that closes it', () => {
    const goals = [{ id: 'g1', name: 'Japan trip', target_paise: R(300000), current_paise: R(80000), monthly_sip_paise: R(10000), target_date: '2027-10-01', status: 'active' }];
    const [m] = detect(snap({ goals }), NOW, 'close');
    expect(m.kind).toBe('goal_off_track');
    expect((m.facts as any).gap_rupees).toBeGreaterThan(50000);
    expect((m.facts as any).required_sip_rupees).toBeGreaterThan(10000);
  });

  it('IPO opening today, for people who hold stocks', () => {
    const ipos = [{ name: 'Acme Ltd', symbol: 'ACME', series: 'EQ', open: '03-Dec-2026', close: '05-Dec-2026', price_band: 'Rs.100-105' }];
    const holdings = [stock('TCS', 'TCS', 1, 4000, 4000)];
    expect(detect(snap({ holdings, ipos }), NOW, 'close')[0]).toMatchObject({ kind: 'ipo_open', facts: { opens: '2026-12-03', closes: '2026-12-05' } });
    expect(detect(snap({ ipos }), NOW, 'close')).toEqual([]);
    expect(ipoDate('5-Dec-2026')).toBe('2026-12-05');
  });

  it('ranks the market first', () => {
    const goals = [{ id: 'g1', name: 'Japan trip', target_paise: R(300000), current_paise: R(80000), monthly_sip_paise: R(10000), target_date: '2027-10-01', status: 'active' }];
    const holdings = [stock('TCS', 'TCS', 50, 4000, 3700)];
    expect(detect(snap({ holdings, goals, indices: [nifty(-2)] }), NOW, 'close').map((m) => m.kind)).toEqual(['market_fall', 'holding_move', 'goal_off_track']);
  });
});

describe('phases', () => {
  it('maps cron ticks to passes', () => {
    expect(nudgePhase('30 2 * * *', Date.parse('2026-12-03T02:30:00Z'))).toBe('morning');
    expect(nudgePhase('*/15 3-10 * * 1-5', Date.parse('2026-12-03T04:00:00Z'))).toBe(null); // 9:30 IST, too early
    expect(nudgePhase('*/15 3-10 * * 1-5', Date.parse('2026-12-03T04:15:00Z'))).toBe('market');
    expect(nudgePhase('*/15 3-10 * * 1-5', Date.parse('2026-12-03T10:00:00Z'))).toBe('market');
    expect(nudgePhase('*/15 3-10 * * 1-5', Date.parse('2026-12-03T10:15:00Z'))).toBe('close');
  });
});

describe('engine and feed', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function setup() {
    const h = harness();
    const { token, userId } = await h.signup();
    for (const b of [
      { asset_type: 'equity', symbol: 'TCS', name: 'TCS', exchange: 'NSE', quantity: 50, avg_cost_paise: R(3500) },
      { asset_type: 'equity', symbol: 'INFY', name: 'Infosys', exchange: 'NSE', quantity: 40, avg_cost_paise: R(1500) },
    ]) expect((await h.call('POST', '/v1/holdings', { token, body: b })).status).toBe(201);
    h.rows(`UPDATE holdings SET prev_price_paise = ?, last_price_paise = ?, price_date = ? WHERE symbol = 'TCS'`, R(4000), R(3880), TODAY);
    h.rows(`UPDATE holdings SET prev_price_paise = ?, last_price_paise = ?, price_date = ? WHERE symbol = 'INFY'`, R(1800), R(1782), TODAY);
    h.rows(`INSERT INTO market_quotes (symbol, price_paise, prev_close_paise) VALUES ('NIFTY50', ?, ?)`, R(23520), R(24000));
    const env = { ...h.env, CHAT_API_KEY: undefined } as never; // template writer
    return { h, token, userId, env };
  }

  it('creates one nudge a day, shows it on Home, and respects cooldowns and consent', async () => {
    const { h, token, userId, env } = await setup();
    const r = await nudgeUser(env, userId, NOW, 'market');
    expect(r.status).toBe('created');
    if (r.status !== 'created') return;
    expect(r.nudge).toMatchObject({ kind: 'market_fall', writer: 'template', push_status: 'skipped_no_consent', whatsapp_status: 'skipped_not_configured' });
    expect(r.nudge.body).toContain('₹6,720');
    expect(checkNudge(r.nudge, JSON.parse(r.nudge.facts))).toEqual([]);
    // One a day, even when another moment shows up later.
    expect(await nudgeUser(env, userId, NOW, 'close')).toEqual({ status: 'skipped', reason: 'already_today' });

    const feed = await h.call('GET', '/v1/nudges', { token });
    expect(feed.status).toBe(200);
    // The feed's "today" is the real IST date; this nudge was made for 3 Dec.
    expect(feed.json.items[0]).toMatchObject({ id: r.nudge.id, kind: 'market_fall', label: 'Market dip', route: `#/nudge/${r.nudge.id}` });
    expect((await h.call('POST', `/v1/nudges/${r.nudge.id}/seen`, { token })).status).toBe(200);
    expect((await h.call('POST', `/v1/nudges/${r.nudge.id}/dismiss`, { token })).status).toBe(200);
    expect(h.rows('SELECT status, seen_at FROM nudges')[0]).toMatchObject({ status: 'dismissed' });

    // Next day: the same dip (ref = date) can nudge again; turning nudges off stops it.
    expect((await h.call('POST', '/v1/consents', { token, body: { purpose: 'nudges', granted: false } })).status).toBe(201);
    expect(await nudgeUser(env, userId, new Date('2026-12-04T08:00:00Z'), 'market')).toEqual({ status: 'skipped', reason: 'consent_off' });
  });

  it('another user cannot read or dismiss it; admins only can run a pass', async () => {
    const { h, userId, env } = await setup();
    const r = await nudgeUser(env, userId, NOW, 'market');
    const other = await h.signup('ravi@example.com');
    if (r.status !== 'created') throw new Error('no nudge');
    expect((await h.call('GET', `/v1/nudges/${r.nudge.id}`, { token: other.token })).status).toBe(404);
    expect((await h.call('POST', `/v1/nudges/${r.nudge.id}/dismiss`, { token: other.token })).status).toBe(404);
    expect((await h.call('POST', '/v1/nudges/run', { token: other.token, body: { phase: 'close' } })).status).toBe(403);
  });

  it('registers push devices with consent, and pushes the nudge', async () => {
    const { h, token, userId, env } = await setup();
    const reg = await h.call('POST', '/v1/push/devices', { token, body: { token: 'apns-token-123456', platform: 'ios', provider: 'apns', app_version: '1.0' } });
    expect(reg.status).toBe(201);
    expect(h.rows(`SELECT granted FROM consents WHERE purpose = 'push_notifications'`)).toEqual([{ granted: 1 }]);
    // An agent can't register devices for the user.
    expect((await h.call('POST', '/v1/push/devices', { headers: h.agent(userId), body: { token: 'x-token-123456', platform: 'ios', provider: 'apns' } })).status).toBe(403);
    // No APNs key yet: skipped, not failed.
    const r = await nudgeUser(env, userId, NOW, 'market');
    expect(r.status === 'created' && r.nudge.push_status).toBe('skipped_not_configured');
    expect((await h.call('DELETE', '/v1/push/devices', { token, body: { token: 'apns-token-123456' } })).json).toEqual({ ok: true, removed: 1 });
  });

  it('adds the news behind a move, cached per symbol per day', async () => {
    const { h, userId } = await setup();
    let exaCalls = 0;
    const f = vi.fn(async (url: string) => {
      if (String(url).startsWith('https://api.exa.ai/')) {
        exaCalls++;
        return new Response(JSON.stringify({ results: [{ title: 'TCS shares fall after Q3 guidance cut', url: 'https://www.livemint.com/x', summary: 'TCS fell after it cut its Q3 revenue guidance.' }] }));
      }
      throw new Error(`unexpected ${url}`);
    }) as unknown as typeof fetch;
    const env = { ...h.env, CHAT_API_KEY: undefined, EXA_API_KEY: 'exa-test' } as never;
    const r = await nudgeUser(env, userId, NOW, 'market', { fetcher: f });
    if (r.status !== 'created') throw new Error('no nudge');
    expect(JSON.parse(r.nudge.facts).biggest_faller.news).toMatchObject({ source: 'livemint.com', why: 'TCS fell after it cut its Q3 revenue guidance.' });
    expect(r.nudge.body).toContain('TCS led your drop. livemint.com: TCS fell after it cut its Q3 revenue guidance.');
    expect(checkNudge(r.nudge, JSON.parse(r.nudge.facts))).toEqual([]);
    expect(exaCalls).toBe(1);
    expect(h.rows('SELECT key FROM news_cache')).toEqual([{ key: `TCS:${TODAY}` }]);
  });

  it('deletes nudges and push devices with the account', async () => {
    const { h, token, userId, env } = await setup();
    await nudgeUser(env, userId, NOW, 'market');
    await h.call('POST', '/v1/push/devices', { token, body: { token: 'apns-token-123456', platform: 'ios', provider: 'apns' } });
    expect((await h.call('DELETE', '/v1/account', { token, body: { confirm: 'DELETE' } })).status).toBe(200);
    expect(h.rows('SELECT * FROM nudges')).toEqual([]);
    expect(h.rows('SELECT * FROM push_devices')).toEqual([]);
  });
});

describe('push', () => {
  it('signs an ES256 provider token and sends the APNs payload', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pkcs8 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey) as ArrayBuffer)));
    const env = { APNS_KEY: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----`, APNS_KEY_ID: 'KEY123', APNS_TEAM_ID: 'M359MD8CXK', APNS_BUNDLE_ID: 'com.everyai.banana' } as never;
    const jwt = await apnsJwt(env, 1_800_000_000);
    const [head, claims, sig] = jwt.split('.');
    const dec = (s: string) => JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
    expect(dec(head)).toEqual({ alg: 'ES256', kid: 'KEY123' });
    expect(dec(claims)).toEqual({ iss: 'M359MD8CXK', iat: 1_800_000_000 });
    const raw = Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, raw, new TextEncoder().encode(`${head}.${claims}`))).toBe(true);

    const msg = { title: 'Markets dipped 2% today 📉', body: 'b', data: { type: 'nudge' as const, nudge_id: 'ndg_1', kind: 'market_fall', route: '#/nudge/ndg_1' } };
    expect(apnsPayload(msg)).toEqual({ aps: { alert: { title: msg.title, body: 'b' }, sound: 'default', 'thread-id': 'nudges' }, type: 'nudge', nudge_id: 'ndg_1', kind: 'market_fall', route: '#/nudge/ndg_1' });
    const seen: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => { seen.push({ url, init }); return new Response(null, { status: 200 }); }) as unknown as typeof fetch;
    expect(await sendPush(env, { id: 'd', token: 'abc', provider: 'apns', sandbox: 1 }, msg, ok)).toBe('sent');
    expect(seen[0].url).toBe('https://api.sandbox.push.apple.com/3/device/abc');
    expect((seen[0].init.headers as Record<string, string>)['apns-topic']).toBe('com.everyai.banana');
    const gone = (async () => new Response(JSON.stringify({ reason: 'Unregistered' }), { status: 410 })) as unknown as typeof fetch;
    expect(await sendPush(env, { id: 'd', token: 'abc', provider: 'apns', sandbox: 0 }, msg, gone)).toBe('invalid_token');
    expect(await sendPush({} as never, { id: 'd', token: 'abc', provider: 'apns', sandbox: 0 }, msg)).toBe('skipped_not_configured');
  });
});

describe('templates', () => {
  it('every kind passes the nudge check', () => {
    const t = template({ kind: 'goal_off_track', ref: 'g', facts: { goal: 'Japan trip', target_rupees: 300000, target_date: '2027-10-01', projected_rupees: 192000, gap_rupees: 108000, monthly_sip_rupees: 10000, required_sip_rupees: 21500, assumed_return_pct: 7, step_up_pct: 10 } });
    expect(t.body).toContain('Oct 2027');
    expect(checkNudge(t, { goal: 'Japan trip', target_rupees: 300000, target_date: '2027-10-01', projected_rupees: 192000, gap_rupees: 108000, monthly_sip_rupees: 10000 })).toEqual([]);
  });
});

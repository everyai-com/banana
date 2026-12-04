/**
 * Native push for nudges. iOS uses APNs directly (token-based auth with a .p8 key); FCM stays dormant until the
 * Android app ships. With no key configured, sends are skipped and recorded, never failed.
 */
import type { Env } from '../types';
import { b64, unb64 } from '../lib/crypto';

export interface PushMessage { title: string; body: string; data: { type: 'nudge'; nudge_id: string; kind: string; route: string } }
export interface PushDevice { id: string; token: string; provider: 'apns' | 'fcm'; sandbox: number }
export type PushResult = 'sent' | 'skipped_not_configured' | 'skipped_provider' | 'invalid_token' | 'failed';

/** The APNs JSON body: alert + our routing data at the top level (the app sets location.hash = route on tap). */
export const apnsPayload = (m: PushMessage) => ({
  aps: { alert: { title: m.title, body: m.body }, sound: 'default', 'thread-id': 'nudges' },
  ...m.data,
});

const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  (typeof b === 'string' ? btoa(b) : b64(b)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cached: { jwt: string; at: number; kid: string } | undefined;
/** ES256 provider token; APNs accepts one for up to an hour, so it is reused for 50 minutes. */
export async function apnsJwt(env: Env, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  if (cached && cached.kid === env.APNS_KEY_ID && nowSec - cached.at < 3000) return cached.jwt;
  const pem = env.APNS_KEY!.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', unb64(pem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: env.APNS_KEY_ID }));
  const claims = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: nowSec }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${claims}`));
  const jwt = `${head}.${claims}.${b64url(sig)}`;
  cached = { jwt, at: nowSec, kid: env.APNS_KEY_ID! };
  return jwt;
}

export const apnsConfigured = (env: Env) => !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_BUNDLE_ID);

export async function sendPush(env: Env, d: PushDevice, m: PushMessage, f: typeof fetch = fetch): Promise<PushResult> {
  if (d.provider !== 'apns') return 'skipped_provider';
  if (!apnsConfigured(env)) return 'skipped_not_configured';
  const host = d.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  const res = await f(`${host}/3/device/${encodeURIComponent(d.token)}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt(env)}`, 'apns-topic': env.APNS_BUNDLE_ID!, 'apns-push-type': 'alert',
      'apns-priority': '10', 'apns-collapse-id': m.data.nudge_id.slice(0, 64), 'content-type': 'application/json',
    },
    body: JSON.stringify(apnsPayload(m)),
  });
  if (res.ok) return 'sent';
  const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason;
  if (res.status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered') return 'invalid_token';
  console.error('apns', res.status, reason);
  return 'failed';
}

import type { Env } from '../types';
import { safeEqual } from '../lib/crypto';

const GRAPH = 'https://graph.facebook.com/v21.0';

export interface WhatsAppSender {
  sendText(to: string, text: string): Promise<{ id?: string }>;
  /** An approved template, for business-initiated messages outside the 24-hour window. */
  sendTemplate?(to: string, name: string, params: string[], lang?: string): Promise<{ id?: string }>;
}

export class CloudApiSender implements WhatsAppSender {
  constructor(private env: Env, private fetcher: typeof fetch = fetch) {}
  sendText(to: string, text: string) {
    return this.post({ messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'text', text: { body: text.slice(0, 4096) } });
  }
  sendTemplate(to: string, name: string, params: string[], lang = 'en') {
    return this.post({
      messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template',
      template: { name, language: { code: lang }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: text.slice(0, 1000) })) }] },
    });
  }
  private async post(payload: unknown) {
    if (!this.env.WHATSAPP_ACCESS_TOKEN || !this.env.WHATSAPP_PHONE_NUMBER_ID) throw new Error('WhatsApp not configured');
    const res = await this.fetcher(`${GRAPH}/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`WhatsApp send ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { messages?: { id: string }[] };
    return { id: data.messages?.[0]?.id };
  }
}

/** Verifies Meta's X-Hub-Signature-256 (HMAC-SHA256 of the raw body with the app secret). */
export async function verifySignature(rawBody: string, header: string | undefined, appSecret: string): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  return safeEqual(hex, header.slice(7));
}

export interface InboundText { id: string; from: string; name?: string; text: string }

/** Pulls text messages out of a Cloud API webhook payload; ignores statuses and media. */
export function parseInbound(payload: unknown): InboundText[] {
  const out: InboundText[] = [];
  const p = payload as { entry?: { changes?: { value?: { contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: { id: string; from: string; type: string; text?: { body: string } }[] } }[] }[] };
  for (const e of p?.entry ?? [])
    for (const ch of e.changes ?? []) {
      const v = ch.value;
      for (const m of v?.messages ?? []) {
        if (m.type !== 'text' || !m.text?.body) continue;
        const name = v?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        out.push({ id: m.id, from: `+${m.from.replace(/^\+/, '')}`, name, text: m.text.body });
      }
    }
  return out;
}

/** "I want access", "join waitlist", "invite me", "sign me up"... */
export const isAccessRequest = (text: string) =>
  /\b(waitlist|wait list|early access|get access|want access|request access|invite( me)?|sign ?me ?up|join banana|join)\b/i.test(text);

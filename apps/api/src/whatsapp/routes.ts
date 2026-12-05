import { Hono } from 'hono';
import type { AppEnv, Env } from '../types';
import { newId } from '../lib/crypto';
import { redact } from '../lib/guard';
import { hasConsent, systemAudit } from '../lib/consent';
import { chatAgentFor, type ChatAgent } from './chatAgent';
import { CloudApiSender, isAccessRequest, parseInbound, verifySignature, type InboundText, type WhatsAppSender } from './client';

export interface Deps { agent: ChatAgent; sender: WhatsAppSender }

export const WAITLIST_REPLY = "Banana is open to everyone now 🍌 Sign up here and you're in: https://banana-web-4xq.pages.dev/#/signup";
export const UNKNOWN_REPLY = "Hi! Banana is open to everyone 🍌 Sign up at https://banana-web-4xq.pages.dev/#/signup";
export const NO_CONSENT_REPLY = 'To chat with Banana on WhatsApp, please turn on WhatsApp messages in Settings → Privacy in the Banana app.';

export async function handleInbound(env: Env, m: InboundText, deps: Deps): Promise<string | null> {
  const db = env.DB;
  const fresh = await db.prepare('INSERT OR IGNORE INTO whatsapp_inbound (wa_message_id, phone) VALUES (?,?)').bind(m.id, m.from).run();
  if (!fresh.meta.changes) return null; // duplicate delivery

  const user = await db.prepare('SELECT id FROM users WHERE phone = ?').bind(m.from).first<{ id: string }>();
  if (!user) {
    if (!isAccessRequest(m.text)) return UNKNOWN_REPLY;
    await db.prepare(`INSERT INTO waitlist (id, phone, name, source, note) VALUES (?,?,?, 'whatsapp', ?) ON CONFLICT(phone) DO NOTHING`)
      .bind(newId('wl'), m.from, m.name ?? null, redact(m.text).slice(0, 500)).run();
    await systemAudit(db, null, 'agent:whatsapp', 'waitlist.join', { source: 'whatsapp' });
    return WAITLIST_REPLY;
  }
  await db.prepare('UPDATE whatsapp_inbound SET user_id = ? WHERE wa_message_id = ?').bind(user.id, m.id).run();
  if (!(await hasConsent(db, user.id, 'whatsapp_messages'))) return NO_CONSENT_REPLY;

  // One rolling conversation per user on WhatsApp.
  let conv = await db.prepare(`SELECT id FROM conversations WHERE user_id = ? AND channel = 'whatsapp' AND status = 'active' ORDER BY started_at DESC LIMIT 1`)
    .bind(user.id).first<{ id: string }>();
  if (!conv) {
    conv = { id: newId('cnv') };
    await db.prepare(`INSERT INTO conversations (id, user_id, channel) VALUES (?,?, 'whatsapp')`).bind(conv.id, user.id).run();
  }
  let reply: string;
  try {
    reply = await deps.agent.reply({ userId: user.id, text: redact(m.text), conversationId: conv.id, channel: 'whatsapp' });
  } catch (e) {
    // the chat agent stores both messages on success; on failure keep the question
    await db.prepare(`INSERT INTO messages (id, conversation_id, role, content) VALUES (?,?, 'user', ?)`).bind(newId('msg'), conv.id, redact(m.text)).run();
    console.error(e);
    reply = 'Sorry, I could not answer that just now. Please try again in a minute.';
  }
  return reply;
}

/** Public webhook (mounted outside requireAuth); authenticated by Meta's signature. */
export function whatsappRoutes(makeDeps: (env: Env) => Deps = (env) => ({ agent: chatAgentFor(env), sender: new CloudApiSender(env) })) {
  return new Hono<AppEnv>()
    .get('/webhook', (c) => {
      const q = c.req.query();
      if (q['hub.mode'] === 'subscribe' && c.env.WHATSAPP_VERIFY_TOKEN && q['hub.verify_token'] === c.env.WHATSAPP_VERIFY_TOKEN)
        return c.text(q['hub.challenge'] ?? '');
      return c.text('Forbidden', 403);
    })
    .post('/webhook', async (c) => {
      const raw = await c.req.text();
      if (!c.env.WHATSAPP_APP_SECRET || !(await verifySignature(raw, c.req.header('X-Hub-Signature-256'), c.env.WHATSAPP_APP_SECRET)))
        return c.text('Bad signature', 401);
      let payload: unknown;
      try { payload = JSON.parse(raw); } catch { return c.text('Bad JSON', 400); }
      const deps = makeDeps(c.env);
      for (const m of parseInbound(payload)) {
        const reply = await handleInbound(c.env, m, deps);
        if (reply) await deps.sender.sendText(m.from, reply).catch((e) => console.error('whatsapp send', e));
      }
      return c.json({ ok: true }); // always 200 so Meta doesn't retry handled messages
    });
}

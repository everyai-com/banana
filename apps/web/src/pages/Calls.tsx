import { useState } from 'react';
import { Api, CHANNEL_LABEL, convTitle, dur, when, type Message } from '../api';
import { go } from '../App';
import { CallButton } from '../CallButton';
import { Button, CHANNEL_ICON, Card, Empty, ErrorNote, PageHead, Pill, Skeleton, cx, useLoad } from '../ui';

export function Transcript({ messages, userLabel = 'You', typing = false }: { messages: Message[]; userLabel?: string; typing?: boolean }) {
  const shown = messages.filter((m) => m.role === 'user' || m.role === 'assistant');
  if (!shown.length && !typing) return <Empty icon="📝" title="No transcript" sub="Nothing was recorded for this conversation." />;
  return (
    <ol className="space-y-3" aria-live="polite">
      {shown.map((m) => (
        <li key={m.id} className={cx('flex flex-col max-w-[85%]', m.role === 'user' ? 'ml-auto items-end' : 'items-start')}>
          <span className="text-[11px] text-ink-3 mb-1">{m.role === 'user' ? userLabel : '🍌 Banana'}</span>
          <p className={cx('rounded-2xl px-4 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'bg-ink text-paper rounded-br-md' : 'bg-banana-soft rounded-bl-md')}>{m.content}</p>
        </li>
      ))}
      {typing && (
        <li className="flex flex-col items-start" aria-label="Banana is typing">
          <span className="text-[11px] text-ink-3 mb-1">🍌 Banana</span>
          <p className="rounded-2xl rounded-bl-md bg-banana-soft px-4 py-3 flex gap-1">
            {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 rounded-full bg-ink-3 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
          </p>
        </li>
      )}
    </ol>
  );
}

export function Calls({ id }: { id?: string }) {
  const [channel, setChannel] = useState('');
  const { data, reload: reloadList } = useLoad(() => Api.conversations(channel || undefined), [channel]);
  const { data: conv, reload } = useLoad(() => (id && id !== 'new' ? Api.conversation(id) : Promise.resolve(undefined)), [id]);
  return (
    <div>
      <PageHead title="Calls and chats" sub="Everything you've talked through with Banana. Identifiers are redacted from transcripts."
        action={<Button onClick={() => go('calls/new')}>💬 New chat</Button>} />
      <Card className="lg:hidden mb-4 bg-banana-soft border-transparent"><CallButton /></Card>
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[380px_minmax(0,1fr)]">
        <Card pad={false} className={cx(id && 'hidden lg:block')}>
          <div className="flex gap-1 p-3 border-b border-line">
            {[['', 'All'], ['voice', 'Calls'], ['whatsapp', 'WhatsApp'], ['chat', 'Chat']].map(([v, l]) => (
              <button key={v} onClick={() => setChannel(v)} className={cx('rounded-full px-3 h-8 text-xs', channel === v ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-sunken')}>{l}</button>))}
          </div>
          {!data ? <div className="p-4"><Skeleton /></div> : !data.length ? <Empty icon="💬" title={channel ? `No ${CHANNEL_LABEL[channel]?.toLowerCase() ?? channel} conversations yet` : 'No conversations yet'} sub="Start a chat, or tap Call to talk it through." /> : (
            <ul className="divide-y divide-line">{data.map((c) => (
              <li key={c.id}><a href={`#/calls/${c.id}`} className={cx('flex gap-3 p-4 transition', id === c.id ? 'bg-banana-soft' : 'hover:bg-sunken')}>
                <span className="grid place-items-center h-9 w-9 rounded-full bg-sunken text-base shrink-0">{CHANNEL_ICON[c.channel]}</span>
                <span className="min-w-0 flex-1"><span className="flex justify-between gap-2 text-xs text-ink-3"><span>{CHANNEL_LABEL[c.channel] ?? c.channel}</span><span>{when(c.started_at)}</span></span>
                  <span className={cx('block text-sm mt-0.5 line-clamp-2', !c.summary && !c.preview && 'text-ink-3')}>{convTitle(c)}</span></span></a></li>))}
            </ul>
          )}
        </Card>
        <Card className={cx(!id && 'hidden lg:block')}>
          {!id ? <Empty icon="☏" title="Pick a conversation" sub="Its summary and transcript show here." /> : id === 'new' ? <Composer onSent={reloadList} /> : !conv || conv.id !== id ? <Skeleton className="h-64" /> : (
            <div>
              <a href="#/calls" className="lg:hidden text-sm text-ink-2 mb-4 inline-block">← All conversations</a>
              <div className="flex flex-wrap items-center gap-2 mb-3"><Pill tone="ink">{CHANNEL_ICON[conv.channel]} {CHANNEL_LABEL[conv.channel] ?? conv.channel}</Pill><Pill>{conv.status}</Pill>
                <span className="text-xs text-ink-3">{when(conv.started_at)}{conv.duration_sec ? ` · ${dur(conv.duration_sec)}` : ''}</span></div>
              {conv.summary && <div className="rounded-2xl bg-sunken p-4 mb-6"><p className="text-xs font-medium text-ink-3 mb-1">Summary</p><p className="text-[15px]">{conv.summary}</p></div>}
              {conv.channel === 'chat'
                ? <ChatThread key={conv.id} id={conv.id} messages={conv.messages} onSent={() => { reload(); reloadList(); }} />
                : <Transcript messages={conv.messages} />}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/** An open chat: its transcript, plus what was just sent and a typing indicator while Banana answers. */
function ChatThread({ id, messages, onSent }: { id: string; messages: Message[]; onSent: () => void }) {
  const [pending, setPending] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  // Drop optimistic messages once the reloaded transcript has caught up.
  const all = [...messages, ...pending.filter((p) => !messages.some((m) => m.role === p.role && m.content === p.content))];
  return (
    <div>
      <Transcript messages={all} typing={typing} />
      <Composer id={id} onSending={(text) => { setTyping(true); setPending([{ id: `pending-${Date.now()}`, role: 'user', content: text, tool_name: null, created_at: '' }]); }}
        onReply={(text, reply) => { setTyping(false); setPending([
          { id: 'pending-u', role: 'user', content: text, tool_name: null, created_at: '' },
          { id: 'pending-a', role: 'assistant', content: reply, tool_name: null, created_at: '' }]); onSent(); }}
        onError={() => { setTyping(false); setPending([]); }} />
    </div>
  );
}

/** Text chat with Banana via POST /v1/chat. Starts a new conversation when no id is given. */
function Composer({ id, onSent, onSending, onReply, onError }: {
  id?: string; onSent?: () => void; onSending?: (text: string) => void; onReply?: (text: string, reply: string) => void; onError?: () => void;
}) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div className={cx(id ? 'mt-6 pt-4 border-t border-line' : '')}>
      {!id && !busy && <Empty icon="💬" title="Ask Banana anything" sub="“Should I pause my SIP?” · “How far is my flat goal?”" />}
      {!id && busy && <div className="mb-6"><Transcript messages={[{ id: 'p', role: 'user', content: sent, tool_name: null, created_at: '' }]} typing /></div>}
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); const t = text.trim(); if (!t || busy) return;
        setBusy(true); setErr(''); setSent(t); setText(''); onSending?.(t);
        try {
          const r = await Api.chat(t, id);
          if (id) onReply?.(t, r.reply); else { onSent?.(); go(`calls/${r.conversation_id}`); }
        } catch (e) { setErr((e as Error).message); setText(t); onError?.(); } finally { setBusy(false); }
      }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message Banana…" aria-label="Message Banana" disabled={busy} autoFocus={!id}
          className="flex-1 min-w-0 h-11 rounded-xl border border-line bg-card px-3.5 text-[15px] outline-none focus:border-ink focus:ring-4 focus:ring-banana/40" />
        <Button disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</Button>
      </form>
      <div className="mt-2"><ErrorNote msg={err} /></div>
    </div>
  );
}

import { useState } from 'react';
import { Api, dur, when, type Message } from '../api';
import { go } from '../App';
import { CallButton } from '../CallButton';
import { Button } from '../ui';
import { CHANNEL_ICON, Card, Empty, PageHead, Pill, Skeleton, cx, useLoad } from '../ui';

export function Transcript({ messages, userLabel = 'You' }: { messages: Message[]; userLabel?: string }) {
  if (!messages.length) return <Empty icon="📝" title="No transcript" sub="Nothing was recorded for this conversation." />;
  return (
    <ol className="space-y-3">
      {messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => (
        <li key={m.id} className={cx('flex flex-col max-w-[85%]', m.role === 'user' ? 'ml-auto items-end' : 'items-start')}>
          <span className="text-[11px] text-ink-3 mb-1">{m.role === 'user' ? userLabel : '🍌 Banana'}</span>
          <p className={cx('rounded-2xl px-4 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'bg-ink text-paper rounded-br-md' : 'bg-banana-soft rounded-bl-md')}>{m.content}</p>
        </li>
      ))}
    </ol>
  );
}

export function Calls({ id }: { id?: string }) {
  const [channel, setChannel] = useState('');
  const { data } = useLoad(() => Api.conversations(channel || undefined), [channel]);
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
          {!data ? <div className="p-4"><Skeleton /></div> : !data.length ? <Empty title="No conversations yet" /> : (
            <ul className="divide-y divide-line">{data.map((c) => (
              <li key={c.id}><a href={`#/calls/${c.id}`} className={cx('flex gap-3 p-4 transition', id === c.id ? 'bg-banana-soft' : 'hover:bg-sunken')}>
                <span className="grid place-items-center h-9 w-9 rounded-full bg-sunken text-base shrink-0">{CHANNEL_ICON[c.channel]}</span>
                <span className="min-w-0 flex-1"><span className="flex justify-between gap-2 text-xs text-ink-3"><span className="capitalize">{c.channel}</span><span>{when(c.started_at)}</span></span>
                  <span className="block text-sm mt-0.5 line-clamp-2">{c.summary ?? 'In progress…'}</span></span></a></li>))}
            </ul>
          )}
        </Card>
        <Card className={cx(!id && 'hidden lg:block')}>
          {!id ? <Empty icon="☏" title="Pick a conversation" sub="Its summary and transcript show here." /> : id === 'new' ? <Composer /> : !conv ? <Skeleton className="h-64" /> : (
            <div>
              <a href="#/calls" className="lg:hidden text-sm text-ink-2 mb-4 inline-block">← All conversations</a>
              <div className="flex flex-wrap items-center gap-2 mb-3"><Pill tone="ink">{CHANNEL_ICON[conv.channel]} {conv.channel}</Pill><Pill>{conv.status}</Pill>
                <span className="text-xs text-ink-3">{when(conv.started_at)}{conv.duration_sec ? ` · ${dur(conv.duration_sec)}` : ''}</span></div>
              {conv.summary && <div className="rounded-2xl bg-sunken p-4 mb-6"><p className="text-xs font-medium text-ink-3 mb-1">Summary</p><p className="text-[15px]">{conv.summary}</p></div>}
              <Transcript messages={conv.messages} />
              {conv.channel === 'chat' && <Composer id={conv.id} onSent={reload} />}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Text chat with Banana via POST /v1/chat. Starts a new conversation when no id is given. */
function Composer({ id, onSent }: { id?: string; onSent?: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div className={cx(id ? 'mt-6 pt-4 border-t border-line' : '')}>
      {!id && <Empty icon="💬" title="Ask Banana anything" sub="“Should I pause my SIP?” · “How far is my flat goal?”" />}
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); if (!text.trim()) return; setBusy(true); setErr('');
        try { const r = await Api.chat(text, id); setText(''); if (id) onSent?.(); else go(`calls/${r.conversation_id}`); }
        catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message Banana…" disabled={busy}
          className="flex-1 h-11 rounded-xl border border-line bg-card px-3.5 text-[15px] outline-none focus:border-ink focus:ring-4 focus:ring-banana/40" />
        <Button disabled={busy || !text.trim()}>{busy ? '…' : 'Send'}</Button>
      </form>
      {err && <p className="text-xs text-loss mt-2">{err}</p>}
    </div>
  );
}

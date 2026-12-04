import { useState } from 'react';
import { ArrowLeft, MessageCirclePlus } from 'lucide-react';
import { Api, CHANNEL_LABEL, convTitle, dur, when, type Message } from '../api';
import { go } from '../App';
import { CallButton } from '../CallButton';
import { Chat } from '../Chat';
import { Button, CHANNEL_ICON, Card, Empty, ErrorNote, PageHead, Pill, Skeleton, cx, useLoad } from '../ui';

export function Transcript({ messages, userLabel = 'You', typing = false }: { messages: Message[]; userLabel?: string; typing?: boolean }) {
  const shown = messages.filter((m) => m.role === 'user' || m.role === 'assistant');
  if (!shown.length && !typing) return <Empty icon="📝" title="No transcript" sub="Nothing was recorded for this conversation." />;
  return (
    <ol className="space-y-3" aria-live="polite">
      {shown.map((m) => (
        <li key={m.id} className={cx('flex flex-col max-w-[85%]', m.role === 'user' ? 'ml-auto items-end' : 'items-start')}>
          <span className="text-xs font-medium text-ink-3 mb-1.5">{m.role === 'user' ? userLabel : '🍌 Banana'}</span>
          <p className={cx('rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed', m.role === 'user' ? 'bg-ink text-paper rounded-br-md' : 'bg-banana-soft rounded-bl-md')}>{m.content}</p>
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
    // Desktop: an app-style pane that fills the viewport, list and thread each scrolling on their own.
    // Phone: the list, or a full-screen thread with its own back link (the page header steps aside).
    <div className="lg:flex lg:flex-col lg:h-[calc(100dvh-5.5rem)] lg:min-h-[560px]">
      <div className={cx(id && 'hidden lg:block')}>
        <PageHead title="Calls and chats" sub="Everything you've talked through with Banana. Identifiers are redacted from transcripts."
          action={<Button onClick={() => go('calls/new')}><MessageCirclePlus size={16} />New chat</Button>} />
        <Card className="lg:hidden mb-4 bg-banana-soft border-transparent"><CallButton /></Card>
      </div>
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[360px_minmax(0,1fr)] lg:flex-1 lg:min-h-0">
        <Card pad={false} className={cx('lg:flex lg:flex-col lg:min-h-0 overflow-hidden', id && 'hidden lg:flex')}>
          <div className="flex gap-1 p-3 border-b border-line shrink-0">
            {[['', 'All'], ['voice', 'Calls'], ['whatsapp', 'WhatsApp'], ['chat', 'Chat']].map(([v, l]) => (
              <button key={v} onClick={() => setChannel(v)} className={cx('rounded-full px-3 h-8 text-xs', channel === v ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-sunken')}>{l}</button>))}
          </div>
          {!data ? <div className="p-4"><Skeleton /></div> : !data.length ? <Empty icon="💬" title={channel ? `No ${CHANNEL_LABEL[channel]?.toLowerCase() ?? channel} conversations yet` : 'No conversations yet'} sub="Start a chat, or tap Call to talk it through." /> : (
            <ul className="divide-y divide-line lg:overflow-y-auto lg:min-h-0 overscroll-contain">{data.map((c) => (
              <li key={c.id}><a href={`#/calls/${c.id}`} className={cx('flex gap-3 p-4 transition', id === c.id ? 'bg-banana-soft' : 'hover:bg-sunken')}>
                <span className="grid place-items-center h-9 w-9 rounded-full bg-sunken text-base shrink-0">{CHANNEL_ICON[c.channel]}</span>
                <span className="min-w-0 flex-1"><span className="flex justify-between gap-2 text-xs text-ink-3"><span>{CHANNEL_LABEL[c.channel] ?? c.channel}</span><span>{when(c.started_at)}</span></span>
                  <span className={cx('block text-sm mt-0.5 line-clamp-2', !c.summary && !c.preview && 'text-ink-3')}>{convTitle(c)}</span></span></a></li>))}
            </ul>
          )}
        </Card>
        <Card className={cx('lg:flex lg:flex-col lg:min-h-0', !id && 'hidden lg:flex')}>
          {!id ? <div className="lg:my-auto"><Empty icon="💬" title="Pick a conversation" sub="Its summary and transcript show here. Or start a new chat."
            action={<Button variant="outline" onClick={() => go('calls/new')}><MessageCirclePlus size={16} />New chat</Button>} /></div> : id === 'new'
            ? <div className="flex flex-col lg:flex-1 lg:min-h-0"><BackLink /><Chat onConversation={(cid) => { reloadList(); go(`calls/${cid}`); }} /></div>
            : !conv || conv.id !== id ? <Skeleton className="h-64" /> : (
            <div className="flex flex-col lg:flex-1 lg:min-h-0">
              <BackLink />
              <div className="flex flex-wrap items-center gap-2 mb-3 shrink-0"><Pill tone="ink">{CHANNEL_ICON[conv.channel]} {CHANNEL_LABEL[conv.channel] ?? conv.channel}</Pill><Pill>{conv.status}</Pill>
                <span className="text-xs text-ink-3">{when(conv.started_at)}{conv.duration_sec ? ` · ${dur(conv.duration_sec)}` : ''}</span></div>
              {conv.summary && <div className="rounded-2xl bg-sunken p-4 mb-5 shrink-0"><p className="text-xs font-medium text-ink-3 mb-1">Summary</p><p className="text-[15px] line-clamp-4 lg:line-clamp-3">{conv.summary}</p></div>}
              {conv.channel === 'chat'
                ? <div className="flex flex-col lg:flex-1 lg:min-h-0"><Chat key={conv.id} id={conv.id} messages={conv.messages} onConversation={reloadList} /></div>
                : <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:-mx-6 lg:px-6 overscroll-contain"><Transcript messages={conv.messages} /></div>}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Phone-only way back to the list from a full-screen thread. */
const BackLink = () => (
  <a href="#/calls" className="lg:hidden press -ml-1.5 mb-3 inline-flex w-fit items-center gap-1 rounded-full pl-1 pr-3 h-9 text-sm font-medium text-ink-2 hover:bg-sunken">
    <ArrowLeft size={18} />All conversations
  </a>
);

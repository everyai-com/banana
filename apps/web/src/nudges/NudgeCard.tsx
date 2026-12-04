import { useEffect, useRef, useState } from 'react';
import type { UltravoxSession } from 'ultravox-client';
import { Phone, PhoneOff, X } from 'lucide-react';
import { Api, api, type Nudge } from '../api';
import { Pill, cx, useLoad } from '../ui';

/**
 * A voice call that opens with the nudge's line. Self-contained for now; the round-2 voice layer
 * (voice/VoiceProvider useVoice().start(undefined, { nudgeId })) replaces it when that lands.
 */
function useNudgeCall(nudgeId?: string) {
  const session = useRef<UltravoxSession | null>(null);
  const convId = useRef('');
  const [status, setStatus] = useState('idle');
  const [lines, setLines] = useState<{ speaker: string; text: string }[]>([]);
  const [err, setErr] = useState('');
  async function start() {
    if (!nudgeId) return;
    setErr(''); setLines([]); setStatus('connecting');
    try {
      // The client library loads while the API creates the call, so it connects as soon as the API answers.
      const [r, { UltravoxSession }] = await Promise.all([
        api<{ conversation_id: string; join_url: string }>('/v1/voice/calls', { method: 'POST', json: { mode: 'voice', nudge_id: nudgeId } }),
        import('ultravox-client'),
      ]);
      convId.current = r.conversation_id;
      const s = new UltravoxSession();
      s.addEventListener('status', () => setStatus(s.status));
      s.addEventListener('transcripts', () => setLines(s.transcripts.filter((t) => t.text).map((t) => ({ speaker: t.speaker, text: t.text }))));
      s.joinCall(r.join_url);
      session.current = s;
    } catch (e) { setErr((e as Error).message); setStatus('idle'); }
  }
  async function stop() {
    await session.current?.leaveCall();
    session.current = null; setStatus('idle');
    if (convId.current) await api(`/v1/voice/calls/${convId.current}/end`, { method: 'POST' }).catch(() => {});
  }
  return { status, live: status !== 'idle' && status !== 'disconnected', lines, err, start, stop };
}

/** #/nudge/<id>: where a push notification lands. */
const hashNudge = () => /^#\/nudge\/([\w-]+)/.exec(location.hash)?.[1];

/** Down moves get a soft loss tint (never alarm red), up moves a gain tint, everything else banana. */
function tone(n: Nudge): 'loss' | 'gain' | 'banana' {
  if (n.kind === 'market_fall' || (n.kind === 'holding_move' && n.facts.direction === 'down')) return 'loss';
  if (n.kind === 'holding_move') return 'gain';
  return 'banana';
}
const SURFACE = { loss: 'bg-loss-soft/60 ring-loss/15', gain: 'bg-gain-soft/60 ring-gain/15', banana: 'bg-banana-soft ring-banana/30' };

/**
 * The one thing Banana noticed today, at the top of Home. "Talk about it" starts a call where Banana opens with
 * the context. `id` shows a specific nudge (a push notification lands on #/nudge/<id>); without it, today's.
 */
export function NudgeCard({ id: idProp }: { id?: string }) {
  const [hashId, setHashId] = useState(hashNudge);
  useEffect(() => { const f = () => setHashId(hashNudge()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const id = idProp ?? hashId;
  const { data, reload } = useLoad<Nudge | null>(() => (id ? Api.nudge(id).catch(() => null) : Api.nudges().then((r) => r.today)), [id]);
  const n = data && data.status !== 'dismissed' ? data : null;
  const call = useNudgeCall(n?.id);
  useEffect(() => { if (n?.status === 'new') Api.nudgeAction(n.id, 'seen').catch(() => {}); }, [n?.id, n?.status]);
  if (!n) return null;
  const t = tone(n);
  const today = n.date === new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return (
    <section aria-label="Banana noticed" className={cx('relative rounded-[var(--radius-card)] ring-1 p-5 sm:p-6 animate-rise', SURFACE[t])}>
      <button aria-label="Dismiss" onClick={() => Api.nudgeAction(n.id, 'dismiss').then(reload).catch(() => {})}
        className="press absolute top-3 right-3 grid place-items-center h-8 w-8 rounded-full text-ink-3 hover:bg-card/70 hover:text-ink"><X size={16} /></button>
      <div className="flex items-center gap-2 mb-2 pr-8">
        <span className="grid place-items-center h-7 w-7 rounded-full bg-card text-sm shadow-[var(--shadow-card)]" aria-hidden>🍌</span>
        <Pill tone={t}>{n.label}</Pill>
        <span className="text-2xs text-ink-3">{today ? 'Today' : n.date}</span>
      </div>
      <h2 className="text-lg font-semibold tracking-[-0.01em] pr-6">{n.title}</h2>
      <p className="text-[15px] text-ink-2 mt-1 max-w-[62ch]">{n.body}</p>
      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button onClick={call.live ? call.stop : call.start}
          className={cx('press inline-flex items-center gap-2 rounded-full h-10 px-4 text-sm font-semibold', call.live ? 'bg-loss text-white' : 'bg-ink text-paper hover:opacity-90')}>
          {call.live ? <><PhoneOff size={15} />End call</> : <><Phone size={15} />Talk about it</>}
        </button>
        {call.live && <span className="text-xs text-ink-2">Live · {call.status}</span>}
        {call.err && <span className="text-xs text-loss">{call.err}</span>}
      </div>
      {call.lines.length > 0 && (
        <div className="text-xs space-y-1 max-h-40 overflow-y-auto bg-card rounded-xl p-3 mt-3">
          {call.lines.map((l, i) => <p key={i}><b>{l.speaker === 'user' ? 'You' : 'Banana'}:</b> {l.text}</p>)}
        </div>
      )}
      <p className="text-[10px] text-ink-3 mt-3">{n.note}</p>
    </section>
  );
}

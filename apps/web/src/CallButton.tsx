import { useRef, useState } from 'react';
import type { UltravoxSession } from 'ultravox-client';
import { api } from './api';

type Line = { speaker: string; text: string };

/** Starts an Ultravox call with the Banana agent; on hang-up the API stores the transcript and summary. */
export function CallButton() {
  const session = useRef<UltravoxSession | null>(null);
  const convId = useRef<string>('');
  const [status, setStatus] = useState('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState('');

  async function start() {
    setErr(''); setLines([]); setStatus('connecting');
    try {
      const r = await api<{ conversation_id: string; join_url: string }>('/v1/voice/calls', { method: 'POST', json: { mode: 'voice' } });
      convId.current = r.conversation_id;
      const { UltravoxSession } = await import('ultravox-client'); // loaded only when a call starts
      const s = new UltravoxSession();
      s.addEventListener('status', () => setStatus(s.status));
      s.addEventListener('transcripts', () =>
        setLines(s.transcripts.filter((t) => t.text).map((t) => ({ speaker: t.speaker, text: t.text }))));
      s.joinCall(r.join_url);
      session.current = s;
    } catch (e) { setErr((e as Error).message); setStatus('idle'); }
  }

  async function stop() {
    await session.current?.leaveCall();
    session.current = null; setStatus('idle');
    if (convId.current) await api(`/v1/voice/calls/${convId.current}/end`, { method: 'POST' }).catch(() => {});
  }

  const live = status !== 'idle' && status !== 'disconnected';
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div><p className="text-sm font-medium">Talk it through</p>
          <p className="text-xs text-ink-2">{live ? `Live · ${status}` : 'Hindi, English or Hinglish'}</p></div>
        <button onClick={live ? stop : start} aria-label={live ? 'End call' : 'Call Banana'}
          className={`shrink-0 rounded-full h-10 px-4 text-sm font-semibold transition ${live ? 'bg-loss text-white animate-pulse' : 'bg-ink text-paper hover:opacity-90'}`}>
          {live ? 'End' : '📞 Call'}
        </button>
      </div>
      {err && <p className="text-loss text-xs">{err}</p>}
      {lines.length > 0 && (
        <div className="text-xs space-y-1 max-h-40 overflow-y-auto bg-card rounded-xl p-2">
          {lines.map((l, i) => <p key={i}><b>{l.speaker === 'user' ? 'You' : 'Banana'}:</b> {l.text}</p>)}
        </div>
      )}
      <p className="text-[10px] text-ink-3">Education only, not investment advice.</p>
    </div>
  );
}

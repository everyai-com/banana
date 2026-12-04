import { useRef, useState } from 'react';
import { UltravoxSession } from 'ultravox-client';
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
      const r = await api<{ conversation_id: string; join_url: string }>('/v1/voice/calls', { method: 'POST' });
      convId.current = r.conversation_id;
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
    <section className="bg-white rounded-2xl shadow p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div><h2 className="font-semibold">Talk to Banana</h2>
          <p className="text-xs text-stone-500">Education only, not investment advice.</p></div>
        <button onClick={live ? stop : start}
          className={`rounded-full px-5 py-2 font-semibold ${live ? 'bg-red-500 text-white' : 'bg-yellow-400 hover:bg-yellow-300'}`}>
          {live ? `End call (${status})` : '📞 Call'}
        </button>
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      {lines.length > 0 && (
        <div className="text-sm space-y-1 max-h-48 overflow-y-auto">
          {lines.map((l, i) => <p key={i}><b>{l.speaker === 'user' ? 'You' : 'Banana'}:</b> {l.text}</p>)}
        </div>
      )}
    </section>
  );
}

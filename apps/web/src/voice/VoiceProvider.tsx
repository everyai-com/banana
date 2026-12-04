import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import type { UltravoxSession } from 'ultravox-client';
import { api } from '../api';
import { haptic } from '../haptics';

export type Line = { speaker: 'user' | 'agent'; text: string; final: boolean };
export type CallStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'ended' | 'error';

type Voice = {
  status: CallStatus; live: boolean; lines: Line[]; error: string; muted: boolean;
  startedAt: number | null; endedAt: number | null; conversationId: string; open: boolean;
  /** Analysers for the waveform: the mic while you talk, Banana's audio while it answers. */
  levels: React.RefObject<{ mic?: AnalyserNode; agent?: AnalyserNode }>;
  /** Starts a call. `ask` is typed into the call once it connects, as if you'd said it. */
  start: (ask?: string, opts?: { nudgeId?: string }) => void;
  stop: () => void;
  toggleMute: () => void;
  setOpen: (v: boolean) => void;
  reset: () => void;
};

const Ctx = createContext<Voice | null>(null);
export const useVoice = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useVoice outside VoiceProvider');
  return v;
};

const LIVE: CallStatus[] = ['connecting', 'listening', 'thinking', 'speaking'];

/**
 * One Ultravox call for the whole signed-in app. Same contract as before (#21):
 * POST /v1/voice/calls → join_url; POST /v1/voice/calls/:id/end on hang-up, after which the API stores
 * the transcript and fills in the summary up to a minute later. ultravox-client loads only when a call starts.
 */
export function VoiceProvider({ children }: { children: ReactNode }) {
  const session = useRef<UltravoxSession | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const levels = useRef<{ mic?: AnalyserNode; agent?: AnalyserNode }>({});
  const pendingAsk = useRef<string>('');
  const [conversationId, setConv] = useState('');
  const [status, setStatus] = useState<CallStatus>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [open, setOpen] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);

  const attach = useCallback(() => {
    const s = session.current, ac = ctx.current;
    if (!s || !ac) return;
    const mk = (node: AudioNode) => { const a = ac.createAnalyser(); a.fftSize = 128; a.smoothingTimeConstant = 0.75; node.connect(a); return a; };
    if (!levels.current.mic && s.micSourceNode) levels.current.mic = mk(s.micSourceNode);
    if (!levels.current.agent && s.agentSourceNode) levels.current.agent = mk(s.agentSourceNode);
  }, []);

  const start = useCallback(async (ask?: string, opts?: { nudgeId?: string }) => {
    if (session.current) { setOpen(true); return; }
    haptic.thunk();
    setError(''); setLines([]); setStatus('connecting'); setOpen(true); setMuted(false); setEndedAt(null); setStartedAt(null);
    pendingAsk.current = ask ?? '';
    levels.current = {};
    try {
      // The AudioContext is made inside the tap so browsers let it play.
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx.current = new AC();
      const r = await api<{ conversation_id: string; join_url: string }>('/v1/voice/calls', { method: 'POST', json: { mode: 'voice', ...(opts?.nudgeId ? { nudge_id: opts.nudgeId } : {}) } });
      setConv(r.conversation_id);
      const { UltravoxSession } = await import('ultravox-client');
      const s = new UltravoxSession({ audioContext: ctx.current });
      session.current = s;
      s.addEventListener('status', () => {
        const st = String(s.status);
        // After hang-up the SDK still reports disconnecting/disconnected: the call is over, ignore them.
        if (session.current !== s || st === 'disconnected' || st === 'disconnecting') return;
        const mapped: CallStatus = st === 'speaking' ? 'speaking' : st === 'thinking' ? 'thinking' : st === 'listening' || st === 'idle' ? 'listening' : 'connecting';
        setStatus(mapped);
        if (mapped !== 'connecting') {
          setStartedAt((t) => t ?? Date.now());
          attach();
          if (pendingAsk.current) { const q = pendingAsk.current; pendingAsk.current = ''; try { s.sendText(q); } catch { /* older SDKs */ } }
        }
      });
      s.addEventListener('transcripts', () => {
        if (session.current !== s) return;
        attach();
        setLines(s.transcripts.filter((t) => t.text?.trim()).map((t) => ({ speaker: String(t.speaker) === 'user' ? 'user' : 'agent', text: t.text, final: t.isFinal })));
      });
      s.joinCall(r.join_url);
    } catch (e) {
      haptic.error();
      setError((e as Error).message || 'Could not start the call'); setStatus('error');
      session.current = null; ctx.current?.close().catch(() => {}); ctx.current = null;
    }
  }, [attach]);

  const stop = useCallback(async () => {
    const s = session.current;
    session.current = null;
    haptic.thunk();
    setStatus('ended'); setEndedAt(Date.now());
    await s?.leaveCall().catch(() => {});
    ctx.current?.close().catch(() => {}); ctx.current = null; levels.current = {};
    if (conversationId) await api(`/v1/voice/calls/${conversationId}/end`, { method: 'POST' }).catch(() => {});
  }, [conversationId]);

  const toggleMute = useCallback(() => {
    const s = session.current; if (!s) return;
    haptic.tap();
    s.toggleMicMute(); setMuted(s.isMicMuted);
  }, []);

  const reset = useCallback(() => { if (!session.current) { setStatus('idle'); setLines([]); setError(''); setOpen(false); } }, []);

  const live = LIVE.includes(status);
  return (
    <Ctx.Provider value={{ status, live, lines, error, muted, startedAt, endedAt, conversationId, open, levels, start, stop, toggleMute, setOpen, reset }}>
      {children}
    </Ctx.Provider>
  );
}

import { useEffect, useState } from 'react';
import { ChevronDown, ListTree, Mic, MicOff, PhoneOff, RotateCcw, ScrollText, X } from 'lucide-react';
import { cx } from '../ui';
import { Confetti } from '../fun';
import { OrbBall, Waveform } from './Orb';
import { useVoice, type CallStatus } from './VoiceProvider';

const STATE: Record<CallStatus, string> = {
  idle: '', connecting: 'Connecting…', listening: 'Listening', thinking: 'Thinking…', speaking: 'Banana is talking', ended: 'Call ended', error: 'Call failed',
};

export const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Ticks once a second while a call is live. */
export function useClock(from: number | null, until: number | null = null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!from || until) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [from, until]);
  return from ? clock((until ?? now) - from) : '0:00';
}

/** Full-screen call: the orb, a live waveform, captions, mute and hang-up. Minimises to a pill. */
export function CallOverlay() {
  const v = useVoice();
  const [showAll, setShowAll] = useState(false);
  const t = useClock(v.startedAt, v.endedAt);
  useEffect(() => {
    if (!v.open) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') v.live ? v.setOpen(false) : v.reset(); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [v.open, v.live]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!v.open) return v.live ? <MiniCall time={t} /> : null;

  const lastAgent = [...v.lines].reverse().find((l) => l.speaker === 'agent');
  const lastUser = [...v.lines].reverse().find((l) => l.speaker === 'user');
  const ended = v.status === 'ended', failed = v.status === 'error';

  return (
    <div className="fixed inset-0 z-50 grid lg:place-items-center lg:bg-black/60 lg:backdrop-blur-sm animate-fade" role="dialog" aria-modal="true" aria-label="Call with Banana">
      <div className="relative isolate flex flex-col overflow-hidden bg-hero text-[#F6F4EE] h-dvh w-full lg:h-[min(820px,92dvh)] lg:w-[440px] lg:rounded-[36px] lg:ring-1 lg:ring-white/10 lg:shadow-[0_40px_120px_-20px_rgba(0,0,0,.8)] animate-sheet">
        <div aria-hidden className="halo absolute left-1/2 top-[34%] -z-10 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700" style={{ opacity: ended || failed ? 0.35 : 1 }} />

        <header className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] h-16 box-content">
          <span className="inline-flex items-center gap-2 text-sm font-bold" aria-live="polite">
            <span className={cx('h-2 w-2 rounded-full', v.live && v.status !== 'connecting' ? 'bg-gain shadow-[0_0_0_4px_rgba(61,220,132,.2)]' : ended ? 'bg-white/40' : failed ? 'bg-loss' : 'bg-banana animate-pulse')} />
            {v.live ? (v.status === 'connecting' ? 'Connecting…' : `Live · ${t}`) : ended ? `Call done · ${t}` : 'Call failed'}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-xs font-semibold text-white/50 mr-2">{v.muted ? 'Mic muted' : v.live ? STATE[v.status] : ''}</span>
            {v.live
              ? <button onClick={() => v.setOpen(false)} aria-label="Minimise call" className="press grid place-items-center h-10 w-10 rounded-full bg-white/[.07] hover:bg-white/15"><ChevronDown size={20} /></button>
              : <button onClick={v.reset} aria-label="Close" className="press grid place-items-center h-10 w-10 rounded-full bg-white/[.07] hover:bg-white/15"><X size={18} /></button>}
          </span>
        </header>

        <div className="flex-1 min-h-0 flex flex-col">
          <div className={cx('relative grid place-items-center transition-all duration-500', showAll ? 'pt-2' : 'pt-[6vh] lg:pt-10')}>
            <OrbBall size={showAll ? 96 : 208} live={v.live} className={cx('transition-[width,height] duration-500', ended && 'grayscale-[.3] opacity-80')} />
            {ended && <span className="absolute inset-0 grid place-items-center text-6xl animate-pop" aria-hidden>🍌</span>}
            {ended && <Confetti />}
          </div>
          <div className="mt-7 grid place-items-center min-h-14">
            {v.live ? <Waveform /> : ended ? <p className="figure text-3xl animate-rise">That's a wrap! ✨</p> : null}
          </div>

          {failed ? (
            <div className="px-7 mt-6 text-center animate-rise">
              <p className="text-lg font-semibold">Couldn't connect</p>
              <p className="text-sm text-white/55 mt-1">{v.error || 'Check your mic permission and try again.'}</p>
            </div>
          ) : showAll ? (
            <ol role="log" aria-label="Live captions" aria-live="polite" className="flex-1 min-h-0 overflow-y-auto px-6 mt-4 space-y-3 pb-4 no-scrollbar">
              {v.lines.map((l, i) => (
                <li key={i} className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-snug', l.speaker === 'user' ? 'ml-auto bg-white/10 rounded-br-md' : 'bg-banana text-on-banana font-medium rounded-bl-md', !l.final && v.live && 'opacity-70')}>
                  <span className="sr-only">{l.speaker === 'user' ? 'You' : 'Banana'}: </span>{l.text}
                </li>))}
            </ol>
          ) : (
            <section role="log" aria-label="Live captions" aria-live="polite" className="px-7 mt-6 space-y-5">
              {lastUser && <div className="animate-fade"><p className="eyebrow text-white/45">You</p><p className="text-[17px] leading-snug text-white/70 mt-1.5 line-clamp-3">{lastUser.text}</p></div>}
              {lastAgent ? (
                <div key={v.lines.length} className="animate-fade"><p className="eyebrow text-banana">Banana</p>
                  <p className={cx('display text-[22px] leading-[1.25] tracking-[-0.01em] mt-1.5 line-clamp-5', !lastAgent.final && 'opacity-90')}>{lastAgent.text}</p></div>
              ) : v.live && <p className="text-white/45 text-center text-sm">{v.status === 'connecting' ? 'Dialling Banana…' : 'Say hi! Hindi, English, Hinglish, sab chalega.'}</p>}
            </section>
          )}
        </div>

        <footer className="flex items-center justify-center gap-5 px-6 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {v.live ? (<>
            <Round label={v.muted ? 'Unmute' : 'Mute'} onClick={v.toggleMute} on={v.muted}>{v.muted ? <MicOff size={22} /> : <Mic size={22} />}</Round>
            <button onClick={v.stop} aria-label="End call" className="press h-[68px] px-8 rounded-full bg-loss text-white inline-flex items-center gap-2.5 font-extrabold text-base shadow-[0_12px_30px_-8px_rgba(255,107,94,.7)]"><PhoneOff size={22} />End call</button>
            <Round label={showAll ? 'Hide transcript' : 'Show transcript'} onClick={() => setShowAll((x) => !x)} on={showAll}><ListTree size={22} /></Round>
          </>) : ended ? (<>
            {v.conversationId && <a href={`#/calls/${v.conversationId}`} onClick={v.reset} className="press h-14 px-6 rounded-full bg-white/10 inline-flex items-center gap-2 font-bold"><ScrollText size={18} />Transcript</a>}
            <button onClick={() => v.start()} className="press h-14 px-6 rounded-full bg-banana text-on-banana inline-flex items-center gap-2 font-extrabold shadow-[var(--shadow-glow)]"><RotateCcw size={18} />Call again</button>
          </>) : (
            <button onClick={() => v.start()} className="press h-14 px-7 rounded-full bg-banana text-on-banana inline-flex items-center gap-2 font-extrabold"><RotateCcw size={18} />Try again</button>
          )}
        </footer>
        <p className="text-center text-[10px] text-white/35 pb-3 -mt-3">Education only, not investment advice. Banana can't move your money.</p>
      </div>
    </div>
  );
}

const Round = ({ children, label, onClick, on }: { children: React.ReactNode; label: string; onClick: () => void; on?: boolean }) => (
  <button onClick={onClick} aria-label={label} aria-pressed={on} className={cx('press grid place-items-center h-[60px] w-[60px] rounded-full', on ? 'bg-white text-[#141310]' : 'bg-white/[.08] hover:bg-white/15')}>{children}</button>
);

/** The call keeps going while you look around: a pill that brings it back. */
function MiniCall({ time }: { time: string }) {
  const v = useVoice();
  return (
    <button onClick={() => v.setOpen(true)} aria-label="Return to call"
      className="press fixed z-40 left-1/2 -translate-x-1/2 top-[max(.75rem,env(safe-area-inset-top))] inline-flex items-center gap-3 h-12 pl-2 pr-4 rounded-full bg-hero text-[#F6F4EE] ring-1 ring-white/10 shadow-[0_12px_40px_-10px_rgba(0,0,0,.6)] animate-pop">
      <span className="relative grid place-items-center h-8 w-8"><OrbBall size={32} live /></span>
      <span className="text-sm font-bold">Live · {time}</span>
      <Waveform bars={10} height={22} />
    </button>
  );
}

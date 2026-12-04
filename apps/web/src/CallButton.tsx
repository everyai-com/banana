import { Phone } from 'lucide-react';
import { OrbBall } from './voice/Orb';
import { useClock } from './voice/CallOverlay';
import { useVoice } from './voice/VoiceProvider';

/** Compact call card (sidebar, Calls page). The call itself runs full-screen in CallOverlay. */
export function CallButton() {
  const v = useVoice();
  const t = useClock(v.startedAt, v.endedAt);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="relative grid place-items-center h-11 w-11 shrink-0"><OrbBall size={40} live={v.live} /></span>
      <div className="min-w-0 flex-1 basis-[120px]">
        <p className="text-sm font-bold">{v.live ? `On a call · ${t}` : 'Talk it through'}</p>
        <p className="text-xs text-ink-2 truncate">{v.live ? 'Tap to go back' : 'Hindi, English, Hinglish'}</p>
      </div>
      {v.live
        ? <button onClick={() => v.setOpen(true)} aria-label="Return to call" className="press shrink-0 w-full rounded-full h-10 px-4 text-sm font-bold bg-ink text-paper">Back to call</button>
        : <button onClick={() => v.start()} aria-label="Call Banana" className="press shrink-0 w-full inline-flex items-center justify-center gap-1.5 rounded-full h-10 px-4 text-sm font-extrabold bg-banana text-on-banana shadow-[var(--shadow-glow)]"><Phone size={15} />Call Banana</button>}
    </div>
  );
}

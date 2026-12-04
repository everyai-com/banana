import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Api, type Nudge } from '../api';
import { Pill, cx, useLoad } from '../ui';
import { BarsGlyph } from '../voice/Orb';
import { useVoice } from '../voice/VoiceProvider';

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
  const v = useVoice();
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
      <h2 className="display text-xl pr-6">{n.title}</h2>
      <p className="text-[15px] text-ink-2 mt-1 max-w-[62ch]">{n.body}</p>
      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button onClick={() => (v.live ? v.setOpen(true) : v.start(undefined, { nudgeId: n.id }))}
          className="press inline-flex items-center gap-2 rounded-full h-11 pl-2 pr-5 text-sm font-extrabold bg-banana text-on-banana shadow-[var(--shadow-glow)]">
          <span className="grid place-items-center h-7 w-7 rounded-full bg-on-banana text-banana"><BarsGlyph size={0.2} /></span>{v.live ? 'Back to the call' : 'Talk about it'}
        </button>
      </div>
      <p className="text-[10px] text-ink-3 mt-3">{n.note}</p>
    </section>
  );
}

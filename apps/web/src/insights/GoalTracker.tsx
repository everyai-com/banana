import { useEffect, useRef, useState } from 'react';
import { Insights, rs, rsc, type GoalProjection } from '../api';
import { Card, CardHead, Empty, LinkButton, Pill, Segmented, SkLine, useLoad } from '../ui';
import { CardError, Stat } from './shared';

const STEP_UPS = [['0', 'No step-up'], ['5', '+5%/yr'], ['10', '+10%/yr'], ['15', '+15%/yr']] as const;

/** Goal tracker: projection with a yearly SIP step-up, against the target. */
export function GoalTracker() {
  const [step, setStep] = useState<(typeof STEP_UPS)[number][0]>('10');
  const { data, error } = useLoad(() => Insights.goals(Number(step)), [step]);
  const goals = (data?.goals ?? []).filter((g) => g.path?.length);
  const [pick, setPick] = useState(0);
  const g = goals[Math.min(pick, goals.length - 1)];
  return (
    <Card className="flex flex-col min-w-0">
      <CardHead title="Goal tracker" sub="Where your SIPs could take you, with a yearly step-up"
        action={<Segmented size="sm" value={step} onChange={setStep} options={STEP_UPS} />} />
      {error ? <CardError msg={error} /> : !data ? <div className="space-y-3"><SkLine w="40%" className="h-6" /><SkLine w="100%" className="h-40" /></div>
        : !goals.length ? <Empty icon="🎯" title="No dated goals yet" sub="Add a goal with a target date to see a projection." action={<LinkButton href="#/goals" variant="outline">Goals</LinkButton>} /> : (
        <>
          {goals.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mt-1 mb-3">
              {goals.map((x, i) => (
                <button key={x.id ?? x.name} onClick={() => setPick(i)}
                  className={`press shrink-0 rounded-full px-3 h-8 text-xs font-medium ${g === x ? 'bg-ink text-paper' : 'bg-sunken text-ink-2 hover:text-ink'}`}>{x.name}</button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Pill tone={g.on_track ? 'gain' : 'banana'} className="normal-case!">{g.on_track ? 'On track' : `Short by ${rsc(g.gap_rupees ?? 0)}`}</Pill>
            <span className="text-xs text-ink-3">{g.months_left} months left · assumes {g.assumed_return_pct}% a year</span>
          </div>
          <GoalChart g={g} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
            <Stat label="Projected" value={rsc(g.projected_rupees ?? 0)} sub={`${rsc(g.range_rupees?.lower_return ?? 0)} – ${rsc(g.range_rupees?.higher_return ?? 0)}`} />
            <Stat label="Target" value={rsc(g.target_rupees)} sub={`${g.progress_pct}% saved`} />
            <Stat label="SIP today" value={rs(g.monthly_sip_rupees)} sub="a month" />
            <Stat label="SIP that gets there" value={rs(g.required_sip_rupees ?? 0)} sub={Number(step) ? `rising ${step}% a year` : 'flat'} />
          </div>
          <p className="text-2xs text-ink-3 mt-auto pt-3">{data.assumptions}</p>
        </>
      )}
    </Card>
  );
}

/** Projected corpus by year (area), money put in (line) and the target (dashed). Hover a year for values. */
function GoalChart({ g }: { g: GoalProjection }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const pts = [{ year: 0, value_rupees: g.current_rupees, invested_rupees: g.current_rupees }, ...(g.path ?? [])];
  const H = 180, P = { l: 8, r: 8, t: 12, b: 22 };
  const max = Math.max(g.target_rupees, ...pts.map((p) => p.value_rupees)) * 1.08 || 1;
  const x = (i: number) => P.l + (i / Math.max(1, pts.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const line = (k: 'value_rupees' | 'invested_rupees') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  const area = `${line('value_rupees')}L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const h = hover != null ? pts[hover] : null;
  return (
    <div className="relative" ref={box}>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-3 mb-1.5" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-banana" />Projected</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-ink-3" />Money put in</span>
        <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-gain" />Target</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={`${g.name}: projected ${rsc(g.projected_rupees ?? 0)} against a target of ${rsc(g.target_rupees)}`}
        onMouseLeave={() => setHover(null)}>
        <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} stroke="var(--color-line)" />
        <path d={area} fill="var(--color-banana)" opacity={0.22} />
        <path d={line('value_rupees')} fill="none" stroke="var(--color-banana)" strokeWidth={2} strokeLinejoin="round" />
        <path d={line('invested_rupees')} fill="none" stroke="var(--color-ink-3)" strokeWidth={2} strokeLinejoin="round" />
        <line x1={P.l} x2={W - P.r} y1={y(g.target_rupees)} y2={y(g.target_rupees)} stroke="var(--color-gain)" strokeWidth={2} strokeDasharray="6 5" />
        {pts.map((p, i) => (
          <g key={p.year}>
            {(i === 0 || i === pts.length - 1 || pts.length <= 12 || i % Math.ceil(pts.length / 8) === 0) &&
              <text x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'} fontSize="11" fill="var(--color-ink-3)">{i === 0 ? 'Now' : `Y${p.year}`}</text>}
            <rect x={x(i) - (W / pts.length) / 2} y={0} width={W / pts.length} height={H - P.b} fill="transparent"
              onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)} />
          </g>
        ))}
        {h && hover != null && <>
          <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={y(0)} stroke="var(--color-line-strong)" />
          <circle cx={x(hover)} cy={y(h.value_rupees)} r={4.5} fill="var(--color-banana)" stroke="var(--color-card)" strokeWidth={2} />
          <circle cx={x(hover)} cy={y(h.invested_rupees)} r={4} fill="var(--color-ink-3)" stroke="var(--color-card)" strokeWidth={2} />
        </>}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-6 rounded-xl bg-ink text-paper px-3 py-2 text-xs shadow-[var(--shadow-pop)] whitespace-nowrap"
          style={{ left: `${Math.min(70, Math.max(0, (x(hover) / W) * 100 - 10))}%` }}>
          <p className="font-semibold mb-0.5">{hover === 0 ? 'Today' : `End of year ${h.year}`}</p>
          <p className="num opacity-85">Projected {rs(h.value_rupees)}</p>
          <p className="num opacity-85">Put in {rs(h.invested_rupees)}</p>
        </div>
      )}
    </div>
  );
}

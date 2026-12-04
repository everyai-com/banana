import { Phone } from 'lucide-react';
import { Api, compactInr, day, inr } from '../api';
import { Card, Empty, LinkButton, PageHead, Pill, Progress, Ring, Skeleton, useLoad } from '../ui';

const ICON: Record<string, string> = { retirement: '🌴', education: '🎓', house: '🏠', emergency: '🛟', travel: '✈️', wedding: '💍', other: '🎯' };
const PRIORITY = { 1: 'High', 2: 'Medium', 3: 'Low' } as Record<number, string>;

/** Months to target at current SIP, ignoring returns (a conservative, honest number). */
function plan(g: { target_paise: number; current_paise: number; monthly_sip_paise: number; target_date: string | null }) {
  const gap = Math.max(0, g.target_paise - g.current_paise);
  const monthsLeft = g.target_date ? Math.max(1, Math.round((new Date(g.target_date).getTime() - Date.now()) / (30.44 * 864e5))) : null;
  const need = monthsLeft ? Math.ceil(gap / monthsLeft) : null;
  return { gap, monthsLeft, need, onTrack: need != null ? g.monthly_sip_paise >= need : null };
}

export function Goals() {
  const { data } = useLoad(Api.goals);
  const total = (data ?? []).reduce((a, g) => ({ t: a.t + g.target_paise, c: a.c + g.current_paise, sip: a.sip + (g.monthly_sip_paise ?? 0) }), { t: 0, c: 0, sip: 0 });
  const overall = total.t ? (total.c / total.t) * 100 : 0;
  return (
    <div>
      <PageHead eyebrow={<span className="eyebrow text-banana-deep">🎯 Goals</span>} title="Goals and plans" sub="What you're saving for, and what it takes to get there. Hit a milestone, flex a little." />
      {!data ? (
        <div className="space-y-5"><Skeleton className="h-32" /><div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div></div>
      ) : !data.length ? (
        <Card><Empty icon="🎯" title="No goals yet" sub="Tell Banana on a call what you're saving for: a home, a wedding, retirement. It sets up the plan."
          action={<LinkButton href="#/calls"><Phone size={16} />Call Banana</LinkButton>} /></Card>
      ) : (
        <div className="space-y-5">
          <Card className="animate-rise flex flex-wrap items-center gap-6 sm:gap-10">
            <Ring value={overall} size={88} stroke={8}><span className="num font-semibold">{Math.round(overall)}%</span></Ring>
            <div className="min-w-0"><p className="text-sm text-ink-3">Saved across {data.length} goals</p>
              <p className="figure text-4xl mt-0.5">{compactInr(total.c)} <span className="text-ink-3 text-lg font-medium tracking-normal">of {compactInr(total.t)}</span></p></div>
            <div className="sm:ml-auto"><p className="text-sm text-ink-3">Going in every month</p><p className="num text-xl font-semibold mt-0.5">{inr(total.sip)}</p></div>
          </Card>
          <div className="grid gap-4 md:grid-cols-2 stagger">
            {data.map((g) => {
              const p = plan(g), done = (g.current_paise / g.target_paise) * 100;
              return (
                <Card key={g.id} className="transition duration-300 hover:shadow-[var(--shadow-pop)]">
                  <div className="flex items-start gap-3 mb-5">
                    <span className="grid place-items-center h-11 w-11 rounded-2xl bg-banana-soft text-xl shrink-0">{ICON[g.category] ?? '🎯'}</span>
                    <div className="flex-1 min-w-0"><p className="font-semibold truncate">{g.name}</p><p className="text-xs text-ink-3">By {day(g.target_date)} · {PRIORITY[g.priority]} priority</p></div>
                    {p.onTrack != null && <Pill className="normal-case" tone={p.onTrack ? 'gain' : 'banana'}>{p.onTrack ? 'On track' : 'Needs more'}</Pill>}
                  </div>
                  <div className="flex items-baseline justify-between mb-2"><span className="figure text-3xl">{compactInr(g.current_paise)}</span><span className="num text-sm text-ink-3">of {compactInr(g.target_paise)} · {Math.round(done)}%</span></div>
                  <Milestones value={done} />
                  <dl className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-line text-sm">
                    <div><dt className="text-xs text-ink-3">Monthly SIP</dt><dd className="num font-semibold mt-0.5">{inr(g.monthly_sip_paise)}</dd></div>
                    <div><dt className="text-xs text-ink-3">Needed / mo</dt><dd className={`num font-semibold mt-0.5 ${p.onTrack === false ? 'text-banana-deep' : ''}`}>{p.need != null ? inr(p.need) : '—'}</dd></div>
                    <div><dt className="text-xs text-ink-3">Months left</dt><dd className="num font-semibold mt-0.5">{p.monthsLeft ?? '—'}</dd></div>
                  </dl>
                </Card>
              );
            })}
          </div>
          <p className="text-xs text-ink-3">“Needed / mo” assumes no returns, so it errs on the safe side. Educational, not investment advice.</p>
        </div>
      )}
    </div>
  );
}

/** Progress with milestone stops at 25/50/75/100%: passed stops light up. */
function Milestones({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative pt-1 pb-6">
      <Progress value={v} tone={v >= 100 ? 'gain' : 'banana'} className="h-2.5" />
      {[25, 50, 75, 100].map((m) => (
        <span key={m} className="absolute top-0 -translate-x-1/2 flex flex-col items-center" style={{ left: `${m === 100 ? 98 : m}%` }}>
          <span className={`h-[18px] w-[18px] rounded-full grid place-items-center text-[9px] ring-2 ring-card ${v >= m ? 'bg-banana text-on-banana' : 'bg-sunken text-ink-3'}`}>{v >= m ? '✓' : ''}</span>
          <span className={`text-[10px] mt-1 num font-semibold ${v >= m ? 'text-ink' : 'text-ink-3'}`}>{m === 100 ? '🏁' : `${m}%`}</span>
        </span>
      ))}
    </div>
  );
}

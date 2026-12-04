import { Api, compactInr, day, inr } from '../api';
import { Card, Empty, PageHead, Pill, Progress, Skeleton, useLoad } from '../ui';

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
  const total = (data ?? []).reduce((a, g) => ({ t: a.t + g.target_paise, c: a.c + g.current_paise }), { t: 0, c: 0 });
  return (
    <div>
      <PageHead title="Goals and plans" sub="What you're saving for, and what it takes to get there." />
      {!data ? <Skeleton className="h-72" /> : !data.length ? <Card><Empty title="No goals yet" sub="Tell Banana on a call what you're saving for." /></Card> : (
        <>
          <Card className="mb-6 flex flex-wrap items-center gap-8">
            <div><p className="text-sm text-ink-3">Saved across goals</p><p className="num text-3xl font-semibold">{compactInr(total.c)}</p></div>
            <div className="flex-1 min-w-[200px]"><div className="flex justify-between text-xs text-ink-3 mb-2"><span>{Math.round((total.c / total.t) * 100)}% of {compactInr(total.t)}</span><span>{data.length} goals</span></div><Progress value={(total.c / total.t) * 100} /></div>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            {data.map((g) => {
              const p = plan(g), done = (g.current_paise / g.target_paise) * 100;
              return (
                <Card key={g.id}>
                  <div className="flex items-start gap-3 mb-5">
                    <span className="grid place-items-center h-11 w-11 rounded-2xl bg-banana-soft text-xl">{ICON[g.category] ?? '🎯'}</span>
                    <div className="flex-1"><p className="font-semibold">{g.name}</p><p className="text-xs text-ink-3">By {day(g.target_date)} · {PRIORITY[g.priority]} priority</p></div>
                    {p.onTrack != null && <Pill tone={p.onTrack ? 'gain' : 'banana'}>{p.onTrack ? 'On track' : 'Needs more'}</Pill>}
                  </div>
                  <div className="flex items-baseline justify-between mb-2"><span className="num text-2xl font-semibold">{compactInr(g.current_paise)}</span><span className="num text-sm text-ink-3">of {compactInr(g.target_paise)}</span></div>
                  <Progress value={done} tone={done >= 100 ? 'gain' : 'banana'} />
                  <dl className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-line text-sm">
                    <div><dt className="text-xs text-ink-3">Monthly SIP</dt><dd className="num font-medium">{inr(g.monthly_sip_paise)}</dd></div>
                    <div><dt className="text-xs text-ink-3">Needed / mo</dt><dd className="num font-medium">{p.need != null ? inr(p.need) : '—'}</dd></div>
                    <div><dt className="text-xs text-ink-3">Months left</dt><dd className="num font-medium">{p.monthsLeft ?? '—'}</dd></div>
                  </dl>
                </Card>
              );
            })}
          </div>
          <p className="text-xs text-ink-3 mt-4">“Needed / mo” assumes no returns, so it errs on the safe side. Educational, not investment advice.</p>
        </>
      )}
    </div>
  );
}

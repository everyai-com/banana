import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Insights, rs } from '../api';
import { Card, CardHead, Pill, SkLine, cx, useLoad } from '../ui';
import { CardError, Stat } from './shared';

const LEVEL = { none: ['neutral', 'No holdings'], low: ['gain', 'Well spread'], moderate: ['banana', 'Some concentration'], high: ['loss', 'Concentrated'] } as const;

/** Portfolio X-ray: fees, regular-vs-direct gap, overlap and concentration. */
export function XrayCard() {
  const { data: x, error } = useLoad(Insights.xray);
  const [open, setOpen] = useState(false);
  const level = x ? LEVEL[x.concentration.level] : null;
  const pair = x?.overlap.pairs[0];
  return (
    <Card className="flex flex-col min-w-0">
      <CardHead title="Portfolio X-ray" sub="Fees, overlap and concentration" action={level && <Pill tone={level[0]} className="normal-case!">{level[1]}</Pill>} />
      {error ? <CardError msg={error} /> : !x ? <div className="space-y-3"><SkLine w="80%" className="h-8" /><SkLine w="90%" /><SkLine w="60%" /></div> : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Fund fees a year" value={rs(x.expense.annual_cost_rupees)} sub={`${x.expense.weighted_expense_ratio_pct}% weighted expense ratio`} />
            <Stat label="Regular-plan cost" value={rs(x.direct_vs_regular.annual_gap_rupees)} tone={x.direct_vs_regular.annual_gap_rupees > 0 ? 'loss' : undefined}
              sub={x.direct_vs_regular.regular_plan_funds.length ? `a year, ≈ ${rs(x.direct_vs_regular.gap_over_10y_rupees)} over 10 years` : "All funds are direct plans"} />
          </div>
          <div className="mt-4 space-y-2.5 text-sm">
            {x.concentration.top_holding && (
              <div>
                <div className="flex justify-between gap-3 mb-1"><span className="truncate text-ink-2">Largest: {x.concentration.top_holding.name}</span><span className="num font-semibold">{x.concentration.top_holding.weight_pct}%</span></div>
                <div className="h-1.5 rounded-full bg-sunken overflow-hidden"><div className="h-full rounded-full bg-ink-3" style={{ width: `${Math.min(100, x.concentration.top_holding.weight_pct)}%` }} /></div>
              </div>
            )}
            {pair && (
              <p className="text-ink-2"><span className="num font-semibold text-ink">~{pair.overlap_pct}%</span> likely overlap between <span className="text-ink">{pair.a}</span> and <span className="text-ink">{pair.b}</span></p>
            )}
            {x.concentration.flags.slice(0, open ? 10 : 1).map((f) => <p key={f} className="text-ink-2">• {f}</p>)}
          </div>
          {open && (
            <div className="mt-4 border-t border-line pt-3 space-y-2">
              {x.funds.map((f) => (
                <div key={f.name} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate" title={f.name}>{f.name}</span>
                  {f.plan === 'regular' && <Pill tone="banana">Regular</Pill>}
                  <span className="num text-ink-3 w-24 text-right">{f.expense_ratio_pct}%{f.expense_ratio_source === 'estimated' ? ' est.' : ''} · {rs(f.annual_cost_rupees)}</span>
                </div>
              ))}
              <p className="text-2xs text-ink-3 pt-1">{x.direct_vs_regular.note} {x.overlap.method} {x.assumptions}</p>
            </div>
          )}
          <button onClick={() => setOpen(!open)} className="press mt-auto pt-3 self-start inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink">
            {open ? 'Less' : 'Fund by fund'} <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        </>
      )}
    </Card>
  );
}

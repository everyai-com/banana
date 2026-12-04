import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Insights, rs, rsc } from '../api';
import { Card, CardHead, Pill, Ring, SkLine, cx, useLoad } from '../ui';
import { CardError, Stat, signed } from './shared';

/** Capital gains this financial year, the ₹1.25 lakh LTCG exemption, and harvesting room. */
export function TaxCard() {
  const { data: t, error } = useLoad(Insights.tax);
  const [open, setOpen] = useState(false);
  const ex = t?.ltcg_exemption;
  return (
    <Card className="flex flex-col min-w-0">
      <CardHead title="Tax view" sub={t ? `Capital gains, FY ${t.financial_year}` : 'Capital gains this year'} action={t && t.realised.estimated_tax_rupees > 0 ? <Pill tone="banana">≈ {rs(t.realised.estimated_tax_rupees)} tax so far</Pill> : undefined} />
      {error ? <CardError msg={error} /> : !t || !ex ? <div className="space-y-3"><SkLine w="50%" className="h-14" /><SkLine w="90%" /><SkLine w="70%" /></div> : (
        <>
          <div className="flex items-center gap-4">
            <Ring value={(ex.remaining_rupees / ex.limit_rupees) * 100} size={64} stroke={7} tone="gain">
              <span className="num text-2xs font-semibold">{Math.round((ex.remaining_rupees / ex.limit_rupees) * 100)}%</span>
            </Ring>
            <div className="min-w-0">
              <p className="text-xs text-ink-3">Tax-free LTCG left this year</p>
              <p className="num text-xl font-semibold">{rs(ex.remaining_rupees)}</p>
              <p className="text-2xs text-ink-3">of {rsc(ex.limit_rupees)} · {rs(ex.used_rupees)} used</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 mt-4">
            <Stat label="Short-term gains" value={signed(t.unrealised.equity_short_term_rupees, rs)} sub="unrealised equity, 20% if sold" />
            <Stat label="Long-term gains" value={signed(t.unrealised.equity_long_term_rupees, rs)} sub="unrealised equity, 12.5% over ₹1.25 L" />
          </div>
          <div className="mt-4 space-y-1.5 text-sm text-ink-2">
            {t.harvesting.gains.room_rupees > 0 && <p>• <span className="num font-semibold text-ink">{rs(t.harvesting.gains.room_rupees)}</span> of long-term gains fit in the exemption (tax-gain harvesting room).</p>}
            {t.harvesting.losses.unrealised_losses_rupees > 0 && <p>• <span className="num font-semibold text-ink">{rs(t.harvesting.losses.unrealised_losses_rupees)}</span> of unrealised losses could offset gains (tax-loss harvesting).</p>}
            {t.harvesting.gains.room_rupees === 0 && t.harvesting.losses.unrealised_losses_rupees === 0 && <p>No harvesting room right now.</p>}
          </div>
          {open && (
            <div className="mt-3 border-t border-line pt-3 space-y-2 text-xs">
              {t.unrealised.by_holding.filter((h) => h.short_term_gain_rupees || h.long_term_gain_rupees).map((h) => (
                <div key={h.name} className="flex items-center gap-2">
                  <span className="flex-1 truncate" title={h.name}>{h.name}{h.dates_estimated ? ' *' : ''}</span>
                  <span className="num text-ink-3">ST {signed(h.short_term_gain_rupees, rs)}</span>
                  <span className="num text-ink-3">LT {signed(h.long_term_gain_rupees, rs)}</span>
                </div>
              ))}
              {t.unrealised.by_holding.flatMap((h) => h.turning_long_term_soon.map((s) => (
                <p key={h.name + s.on} className="text-ink-2">⏳ {h.name}: {s.units} units turn long-term on {s.on}.</p>
              )))}
              <p className="text-2xs text-ink-3">{t.harvesting.gains.explainer} {t.harvesting.losses.explainer}</p>
              {t.notes.map((n) => <p key={n} className="text-2xs text-ink-3">{n}</p>)}
            </div>
          )}
          <button onClick={() => setOpen(!open)} className="press mt-auto pt-3 self-start inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink">
            {open ? 'Less' : 'By holding'} <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        </>
      )}
    </Card>
  );
}

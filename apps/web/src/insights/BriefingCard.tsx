import { TrendingDown, TrendingUp } from 'lucide-react';
import { Insights, rs } from '../api';
import { Card, CardHead, Pill, SkLine, cx, useLoad } from '../ui';
import { CardError, signed } from './shared';

/** "What moved my money today": day change on the latest prices/NAVs and the biggest movers. */
export function BriefingCard() {
  const { data: b, error } = useLoad(Insights.briefing);
  const up = (b?.day_change_rupees ?? 0) >= 0;
  const movers = b ? [...b.top_gainers, ...b.top_losers].sort((x, y) => Math.abs(y.change_rupees) - Math.abs(x.change_rupees)).slice(0, 4) : [];
  return (
    <Card className="flex flex-col min-w-0">
      <CardHead title="Today's briefing" sub="What moved your money" action={b && b.market[0] ? <Pill tone={b.market[0].change_pct >= 0 ? 'gain' : 'loss'}>{b.market[0].symbol} {b.market[0].change_pct >= 0 ? '+' : ''}{b.market[0].change_pct}%</Pill> : undefined} />
      {error ? <CardError msg={error} /> : !b ? <div className="space-y-3"><SkLine w="60%" className="h-8" /><SkLine w="90%" /><SkLine w="80%" /><SkLine w="70%" /></div> : (
        <>
          <div className="flex items-baseline gap-2">
            <span className={cx('num text-3xl font-semibold tracking-tight', up ? 'text-gain' : 'text-loss')}>{signed(b.day_change_rupees, rs)}</span>
            <span className={cx('num text-sm font-medium', up ? 'text-gain' : 'text-loss')}>{signed(b.day_change_pct, (n) => `${n}%`)}</span>
          </div>
          <p className="text-sm text-ink-2 mt-1.5">{b.headline}</p>
          {movers.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {movers.map((m) => (
                <li key={m.name} className="flex items-center gap-2.5 py-2.5 text-sm">
                  {m.change_rupees >= 0 ? <TrendingUp className="h-4 w-4 text-gain shrink-0" aria-label="up" /> : <TrendingDown className="h-4 w-4 text-loss shrink-0" aria-label="down" />}
                  <span className="flex-1 truncate" title={m.name}>{m.name}</span>
                  <span className="num font-semibold">{signed(m.change_rupees, rs)}</span>
                  <span className="num text-xs text-ink-3 w-14 text-right">{signed(m.change_pct, (n) => `${n}%`)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-2xs text-ink-3 mt-auto pt-3">Fund NAVs are published once a day, so fund moves are usually for the last trading day.</p>
        </>
      )}
    </Card>
  );
}

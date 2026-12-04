import { useState } from 'react';
import { Api, compactInr, inr, pct, when, type Holding, type Me } from '../api';
import { ASSET_LABEL, CHANNEL_ICON, Card, CardHead, Donut, PALETTE, Pill, Progress, Skeleton, cx, useLoad } from '../ui';

const value = (h: Holding) => h.quantity * (h.last_price_paise ?? h.avg_cost_paise);
const cost = (h: Holding) => h.quantity * h.avg_cost_paise;

export function Overview({ me }: { me: Me }) {
  const { data: s } = useLoad(Api.summary);
  const { data: hs } = useLoad(Api.holdings);
  const { data: goals } = useLoad(Api.goals);
  const { data: convs } = useLoad(() => Api.conversations());
  const { data: alerts } = useLoad(Api.alerts);
  const [filter, setFilter] = useState('all');
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const alloc = [...(s?.allocation ?? [])].sort((a, b) => b.value_paise - a.value_paise);
  const types = ['all', ...new Set((hs ?? []).map((h) => h.asset_type))];
  const rows = (hs ?? []).filter((h) => filter === 'all' || h.asset_type === filter).sort((a, b) => value(b) - value(a));
  const activeAlerts = (alerts ?? []).filter((a) => a.status === 'active');

  return (
    <div className="space-y-6">
      <header><p className="text-ink-2 text-sm">{greet}, {me.name.split(' ')[0]} 👋</p><h1 className="text-[26px] font-semibold tracking-tight">Your portfolio</h1></header>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {s ? (
          <Card className="bg-ink text-white border-ink relative overflow-hidden">
            <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-banana/10" />
            <p className="text-white/60 text-sm">Current value</p>
            <p className="num text-[40px] sm:text-[48px] font-semibold tracking-tight leading-tight mt-1">{inr(s.value_paise)}</p>
            <div className="flex flex-wrap items-center gap-3 mt-2">
              <span className={cx('num rounded-full px-2.5 py-1 text-sm font-medium', s.pnl_paise >= 0 ? 'bg-gain/25 text-[#7FE0A6]' : 'bg-loss/25 text-[#FF9C93]')}>
                {s.pnl_paise >= 0 ? '▲' : '▼'} {inr(Math.abs(s.pnl_paise))} · {pct(s.pnl_pct)}</span>
              <span className="text-white/50 text-sm">all-time returns</span>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-8 pt-5 border-t border-white/10">
              <Mini label="Invested" v={compactInr(s.invested_paise)} />
              <Mini label="Holdings" v={String(hs?.length ?? '—')} />
              <Mini label="Monthly SIPs" v={compactInr((goals ?? []).reduce((a, g) => a + (g.monthly_sip_paise ?? 0), 0))} />
            </div>
          </Card>
        ) : <Skeleton className="h-64" />}

        <Card>
          <CardHead title="Allocation" sub="By current value" />
          <div className="flex items-center gap-6">
            <Donut parts={alloc.map((a, i) => ({ value: a.value_paise, color: PALETTE[i % PALETTE.length] }))} size={140} label={`${alloc.length}`} sub="asset types" />
            <ul className="flex-1 space-y-2.5 min-w-0">
              {alloc.map((a, i) => (
                <li key={a.asset_type} className="flex items-center gap-2 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
                  <span className="flex-1 truncate text-ink-2">{ASSET_LABEL[a.asset_type] ?? a.asset_type}</span>
                  <span className="num font-medium">{a.weight_pct.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Card pad={false}>
        <div className="p-5 sm:p-6 pb-0 sm:pb-0">
          <CardHead title="Holdings" sub="Prices as of the last update" action={
            <div className="flex gap-1 overflow-x-auto -mr-2">{types.map((t) => (
              <button key={t} onClick={() => setFilter(t)} className={cx('rounded-full px-3 h-8 text-xs whitespace-nowrap', filter === t ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper')}>
                {t === 'all' ? 'All' : ASSET_LABEL[t] ?? t}</button>))}</div>} />
        </div>
        <ul className="sm:hidden divide-y divide-line border-t border-line">{rows.map((h) => {
          const pnl = value(h) - cost(h), p = cost(h) ? (pnl / cost(h)) * 100 : 0;
          return <li key={h.id} className="flex items-center gap-3 px-5 py-3.5"><span className="flex-1 min-w-0"><span className="block font-medium text-sm truncate">{h.name}</span><span className="text-xs text-ink-3">{ASSET_LABEL[h.asset_type]}</span></span>
            <span className="text-right"><span className="num block text-sm font-medium">{inr(value(h))}</span><span className={cx('num text-xs', pnl >= 0 ? 'text-gain' : 'text-loss')}>{pct(p)}</span></span></li>;
        })}</ul>
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="text-left text-xs text-ink-3 border-y border-line bg-paper/60">
              <th className="font-medium py-2.5 pl-6">Name</th><th className="font-medium text-right">Qty</th><th className="font-medium text-right">Avg cost</th>
              <th className="font-medium text-right">Price</th><th className="font-medium text-right">Value</th><th className="font-medium text-right pr-6">P&L</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((h) => {
                const pnl = value(h) - cost(h), p = cost(h) ? (pnl / cost(h)) * 100 : 0;
                return (
                  <tr key={h.id} className="hover:bg-paper/50">
                    <td className="py-3.5 pl-6"><p className="font-medium">{h.name}</p><p className="text-xs text-ink-3">{[h.symbol && isNaN(+h.symbol) ? h.symbol : null, h.exchange, ASSET_LABEL[h.asset_type]].filter(Boolean).join(' · ')}</p></td>
                    <td className="num text-right text-ink-2">{h.quantity.toLocaleString('en-IN')}</td>
                    <td className="num text-right text-ink-2">{inr(h.avg_cost_paise)}</td>
                    <td className="num text-right">{inr(h.last_price_paise ?? h.avg_cost_paise)}</td>
                    <td className="num text-right font-medium">{inr(value(h))}</td>
                    <td className={cx('num text-right pr-6', pnl >= 0 ? 'text-gain' : 'text-loss')}><p className="font-medium">{pnl >= 0 ? '+' : '−'}{inr(Math.abs(pnl))}</p><p className="text-xs">{pct(p)}</p></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHead title="Goals" action={<a href="#/goals" className="text-xs text-ink-2 hover:text-ink">See all →</a>} />
          <ul className="space-y-4">{(goals ?? []).slice(0, 3).map((g) => {
            const p = (g.current_paise / g.target_paise) * 100;
            return <li key={g.id}><div className="flex justify-between text-sm mb-1.5"><span className="font-medium">{g.name}</span><span className="num text-ink-3">{Math.round(p)}%</span></div><Progress value={p} /></li>;
          })}</ul>
        </Card>
        <Card>
          <CardHead title="Recent calls" action={<a href="#/calls" className="text-xs text-ink-2 hover:text-ink">History →</a>} />
          <ul className="space-y-3">{(convs ?? []).slice(0, 3).map((c) => (
            <li key={c.id}><a href={`#/calls/${c.id}`} className="flex gap-3 group"><span className="text-lg">{CHANNEL_ICON[c.channel]}</span>
              <span className="min-w-0"><span className="block text-sm line-clamp-2 group-hover:underline">{c.summary ?? 'No summary yet'}</span><span className="text-xs text-ink-3">{when(c.started_at)}</span></span></a></li>))}
          </ul>
        </Card>
        <Card>
          <CardHead title="Alerts" sub={`${activeAlerts.length} watching`} action={<a href="#/alerts" className="text-xs text-ink-2 hover:text-ink">Manage →</a>} />
          <ul className="space-y-2.5">{activeAlerts.slice(0, 4).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{a.title}</span><Pill>{a.channel}</Pill></li>))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

const Mini = ({ label, v }: { label: string; v: string }) => <div><p className="text-white/50 text-xs">{label}</p><p className="num font-semibold mt-0.5">{v}</p></div>;

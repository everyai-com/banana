import { useState } from 'react';
import { ArrowUpRight, Sparkles, Banknote, Bell, Bitcoin, Briefcase, CandlestickChart, Coins, Landmark, Layers, MessageCircle, Phone, PieChart, PiggyBank, ScrollText, Target, TrendingDown, TrendingUp, Umbrella, Wallet } from 'lucide-react';
import { Api, CHANNEL_LABEL, compactInr, convTitle, inr, pct, when, type Holding, type Me } from '../api';
import { PnlBars, SplitBar } from '../charts';
import { Insights } from '../insights/Insights';
import { InstallBanner } from '../InstallPrompt';
import { NudgeCard } from '../nudges/NudgeCard';
import { useVoice } from '../voice/VoiceProvider';
import { ASSET_LABEL, Button, Card, CardHead, Donut, Empty, LinkButton, Pill, Progress, Segmented, SkLine, Skeleton, assetColors, cx, useCountUp, useLoad } from '../ui';

const CHANNEL: Record<string, string> = { whatsapp: 'WhatsApp', web: 'In app', email: 'Email', sms: 'SMS', push: 'Push' };
const value = (h: Holding) => h.quantity * (h.last_price_paise ?? h.avg_cost_paise);
const cost = (h: Holding) => h.quantity * h.avg_cost_paise;

export function Overview({ me }: { me: Me }) {
  const { data: s } = useLoad(Api.summary);
  const { data: hs } = useLoad(Api.holdings);
  const { data: goals } = useLoad(Api.goals);
  const { data: convs } = useLoad(() => Api.conversations());
  const { data: alerts } = useLoad(Api.alerts);
  const [filter, setFilter] = useState('all');
  const [pnlMode, setPnlMode] = useState<'abs' | 'pct'>('abs');
  const [activeType, setActiveType] = useState<string | null>(null);
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const alloc = [...(s?.allocation ?? [])].sort((a, b) => b.value_paise - a.value_paise);
  const colors = assetColors(alloc.map((a) => a.asset_type));
  const types = ['all', ...new Set((hs ?? []).map((h) => h.asset_type))];
  const rows = (hs ?? []).filter((h) => filter === 'all' || h.asset_type === filter).sort((a, b) => value(b) - value(a));
  const activeAlerts = (alerts ?? []).filter((a) => a.status === 'active');
  const empty = hs && hs.length === 0;
  const active = activeType ? alloc.find((a) => a.asset_type === activeType) : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 animate-rise">
        <div><p className="text-ink-2 text-sm">{greet}, {me.name.split(' ')[0]}</p><h1 className="text-3xl sm:text-4xl display mt-0.5">Your portfolio</h1></div>
        <div className="flex gap-2">
          <span className="hidden sm:block"><LinkButton href="#/calls/new" variant="outline" className="rounded-full"><MessageCircle size={16} />Ask Banana</LinkButton></span>
          {!empty && <LinkButton href="#/wrapped" variant="banana" className="rounded-full h-10 shadow-[var(--shadow-glow)]"><Sparkles size={15} />Wrapped</LinkButton>}
        </div>
      </header>

      {/* What Banana noticed today (or the nudge a push notification opened, #/nudge/<id>). */}
      <NudgeCard />

      <InstallBanner />

      {empty ? <Onboard /> : (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1.45fr_1fr] stagger">
          {s ? <Hero s={s} holdings={hs?.length} sips={(goals ?? []).reduce((a, g) => a + (g.monthly_sip_paise ?? 0), 0)} /> : <Skeleton className="h-[280px]" />}

          <Card>
            <CardHead title="Allocation" sub="By current value" />
            {!s ? <div className="flex items-center gap-6"><Skeleton className="h-36 w-36 !rounded-full" /><div className="flex-1 space-y-3">{[80, 60, 70, 50].map((w) => <SkLine key={w} w={`${w}%`} />)}</div></div> : (
              <div className="flex items-center gap-5 sm:gap-6">
                <Donut parts={alloc.map((a) => ({ key: a.asset_type, value: a.value_paise, color: colors[a.asset_type] }))} size={156} className="!w-[120px] !h-[120px] sm:!w-[156px] sm:!h-[156px]" active={activeType} onHover={setActiveType}
                  label={<span className="num font-semibold text-base sm:text-lg">{active ? `${active.weight_pct.toFixed(1)}%` : compactInr(s.value_paise)}</span>}
                  sub={active ? ASSET_LABEL[active.asset_type] ?? active.asset_type : 'total'} />
                <ul className="w-full flex-1 min-w-0 space-y-0.5" onMouseLeave={() => setActiveType(null)}>
                  {alloc.map((a) => (
                    <li key={a.asset_type} onMouseEnter={() => setActiveType(a.asset_type)}
                      className={cx('flex items-center gap-2.5 text-sm rounded-lg px-2 -mx-2 h-8 transition-colors', activeType === a.asset_type && 'bg-sunken')}>
                      <span className="h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ background: colors[a.asset_type] }} />
                      <span className="flex-1 truncate text-ink-2">{ASSET_LABEL[a.asset_type] ?? a.asset_type}</span>
                      <span className="num text-ink-3 text-xs hidden 2xl:inline">{compactInr(a.value_paise)}</span>
                      <span className="num font-semibold w-12 text-right">{a.weight_pct.toFixed(1)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Portfolio intelligence cards render here (apps/web/src/insights). */}
      <Insights />

      {!empty && (
        <Card className="animate-rise">
          <CardHead title="Returns by holding" sub="Unrealised gain or loss since you bought"
            action={<Segmented size="sm" value={pnlMode} onChange={setPnlMode} options={[['abs', '₹'], ['pct', '%']] as const} />} />
          {!hs ? <div className="space-y-3">{[90, 70, 55, 40, 30].map((w) => <SkLine key={w} w={`${w}%`} className="h-4" />)}</div>
            : <PnlBars mode={pnlMode} rows={hs.map((h) => ({ id: h.id, name: h.name, invested: cost(h), value: value(h) }))} />}
        </Card>
      )}

      {!empty && (
        <Card pad={false} className="animate-rise overflow-hidden">
          <div className="p-5 sm:p-6 pb-4 sm:pb-4">
            <CardHead title="Holdings" sub="Prices as of the last update" />
            <Segmented size="sm" value={filter} onChange={setFilter} options={types.map((t) => [t, t === 'all' ? 'All' : ASSET_LABEL[t] ?? t] as const)} />
          </div>
          {!hs ? <div className="px-5 pb-5 space-y-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 !rounded-xl" />)}</div> : (<>
            <ul className="sm:hidden divide-y divide-line border-t border-line">{rows.map((h) => {
              const pnl = value(h) - cost(h), p = cost(h) ? (pnl / cost(h)) * 100 : 0;
              return (
                <li key={h.id} className="flex items-center gap-3 px-5 py-3.5">
                  <AssetMark type={h.asset_type} color={colors[h.asset_type]} />
                  <span className="flex-1 min-w-0"><span className="block font-medium text-sm truncate">{h.name}</span><span className="text-xs text-ink-3">{ASSET_LABEL[h.asset_type]}</span></span>
                  <span className="text-right"><span className="num block text-sm font-semibold">{inr(value(h))}</span><span className={cx('num text-xs font-medium', pnl >= 0 ? 'text-gain' : 'text-loss')}>{pct(p)}</span></span>
                </li>);
            })}</ul>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm min-w-[680px]">
                <thead><tr className="text-left text-xs text-ink-3 border-y border-line bg-sunken/60">
                  <th className="font-medium py-2.5 pl-6">Name</th><th className="font-medium text-right">Qty</th><th className="font-medium text-right">Avg cost</th>
                  <th className="font-medium text-right">Price</th><th className="font-medium text-right">Value</th><th className="font-medium text-right pr-6">P&L</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((h) => {
                    const pnl = value(h) - cost(h), p = cost(h) ? (pnl / cost(h)) * 100 : 0;
                    return (
                      <tr key={h.id} className="hover:bg-sunken/50 transition-colors">
                        <td className="py-3 pl-6"><div className="flex items-center gap-3"><AssetMark type={h.asset_type} color={colors[h.asset_type]} />
                          <div className="min-w-0"><p className="font-medium">{h.name}</p><p className="text-xs text-ink-3">{[h.symbol && isNaN(+h.symbol) ? h.symbol : null, h.exchange, ASSET_LABEL[h.asset_type]].filter(Boolean).join(' · ')}</p></div></div></td>
                        <td className="num text-right text-ink-2">{h.quantity.toLocaleString('en-IN')}</td>
                        <td className="num text-right text-ink-2">{inr(h.avg_cost_paise)}</td>
                        <td className="num text-right">{inr(h.last_price_paise ?? h.avg_cost_paise)}</td>
                        <td className="num text-right font-semibold">{inr(value(h))}</td>
                        <td className={cx('num text-right pr-6', pnl >= 0 ? 'text-gain' : 'text-loss')}><p className="font-semibold">{pnl >= 0 ? '+' : '−'}{inr(Math.abs(pnl))}</p><p className="text-xs">{pct(p)}</p></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>)}
        </Card>
      )}

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Card>
          <CardHead title="Goals" action={<SeeAll href="#/goals" />} />
          {!goals ? <ListSkeleton /> : !goals.length ? <Mini icon={<Target />} text="No goals yet. Tell Banana what you're saving for." /> : (
            <ul className="space-y-4">{goals.slice(0, 3).map((g) => {
              const p = g.target_paise ? (g.current_paise / g.target_paise) * 100 : 0;
              return <li key={g.id}><div className="flex justify-between text-sm mb-1.5"><span className="font-medium truncate">{g.name}</span><span className="num text-ink-3">{Math.round(p)}%</span></div><Progress value={p} tone={p >= 100 ? 'gain' : 'banana'} /></li>;
            })}</ul>)}
        </Card>
        <Card>
          <CardHead title="Recent conversations" action={<SeeAll href="#/calls" />} />
          {!convs ? <ListSkeleton /> : !convs.length ? <Mini icon={<Phone />} text="Your calls and chats with Banana show up here." /> : (
            <ul className="space-y-1 -mx-2">{convs.slice(0, 3).map((c) => (
              <li key={c.id}><a href={`#/calls/${c.id}`} className="press flex gap-3 rounded-xl p-2 hover:bg-sunken">
                <span className="grid place-items-center h-8 w-8 rounded-full bg-sunken shrink-0 text-ink-2">{c.channel === 'voice' ? <Phone size={15} /> : <MessageCircle size={15} />}</span>
                <span className="min-w-0"><span className="block text-sm line-clamp-2">{convTitle(c)}</span><span className="text-xs text-ink-3">{CHANNEL_LABEL[c.channel] ?? c.channel} · {when(c.started_at)}</span></span></a></li>))}
            </ul>)}
        </Card>
        <Card>
          <CardHead title="Alerts" sub={alerts ? `${activeAlerts.length} watching` : undefined} action={<SeeAll href="#/alerts" label="Manage" />} />
          {!alerts ? <ListSkeleton /> : !activeAlerts.length ? <Mini icon={<Bell />} text="Nothing on watch. Try “tell me if Infosys drops below ₹1,500”." /> : (
            <ul className="space-y-2.5">{activeAlerts.slice(0, 4).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{a.title}</span><Pill>{CHANNEL[a.channel] ?? a.channel}</Pill></li>))}
            </ul>)}
        </Card>
      </div>
    </div>
  );
}

function Hero({ s, holdings, sips }: { s: { value_paise: number; invested_paise: number; pnl_paise: number; pnl_pct: number }; holdings?: number; sips: number }) {
  const v = useCountUp(s.value_paise), up = s.pnl_paise >= 0;
  return (
    <section className="grain relative overflow-hidden rounded-[32px] bg-hero text-white p-6 sm:p-8 ring-1 ring-white/5 shadow-[var(--shadow-pop)]">
      <div aria-hidden className="absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(closest-side,rgba(255,212,59,.32),transparent)]" />
      <div aria-hidden className="absolute right-6 top-6 opacity-[.07] text-[120px] leading-none select-none hidden sm:block">₹</div>
      <div className="relative">
        <p className="text-white/55 text-sm">Current value</p>
        <p className="figure text-[44px] sm:text-[60px] leading-[1] mt-2">{inr(Math.round(v))}</p>
        <div className="flex flex-wrap items-center gap-2.5 mt-3">
          <span className={cx('num inline-flex items-center gap-1.5 rounded-full px-2.5 h-7 text-sm font-semibold', up ? 'bg-[#4ADE80]/15 text-[#7FE8A8]' : 'bg-[#FF6E62]/15 text-[#FF9C93]')}>
            {up ? <TrendingUp size={15} /> : <TrendingDown size={15} />}{up ? '+' : '−'}{inr(Math.abs(s.pnl_paise))} · {pct(s.pnl_pct)}</span>
          <span className="text-white/45 text-sm">all-time</span>
        </div>
        <div className="mt-7"><SplitBar invested={s.invested_paise} value={s.value_paise} />
          <div className="flex justify-between mt-2 text-2xs text-white/45"><span>Invested</span><span>{up ? 'Gain' : 'Loss'}</span></div></div>
        <div className="grid grid-cols-3 gap-4 mt-5 pt-5 border-t border-white/10">
          <Stat label="Invested" v={compactInr(s.invested_paise)} />
          <Stat label="Holdings" v={holdings != null ? String(holdings) : '—'} />
          <Stat label="Monthly SIPs" v={compactInr(sips)} />
        </div>
      </div>
    </section>
  );
}

function Onboard() {
  const v = useVoice();
  return (
    <section className="grain relative overflow-hidden rounded-[var(--radius-card)] bg-hero text-white p-7 sm:p-10 animate-rise">
      <div aria-hidden className="absolute -right-16 -bottom-24 h-80 w-80 rounded-full bg-[radial-gradient(closest-side,rgba(255,210,63,.3),transparent)]" />
      <img src="/banana.svg" alt="" aria-hidden className="absolute right-6 bottom-6 h-28 w-28 -rotate-12 opacity-90 hidden sm:block" />
      <div className="relative max-w-[46ch]">
        <h2 className="text-3xl sm:text-4xl display">Sab paisa, ek jagah.</h2>
        <p className="mt-2 text-white/60">Call Banana and just say what you hold: funds, stocks, FDs, PPF, gold. It builds your portfolio while you talk.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="banana" className="rounded-full" onClick={() => v.start('Main apne investments batana chahta hoon. Ek ek karke poochho.')}><Phone size={16} />Tell Banana on a call</Button>
          <LinkButton href="#/calls/new" className="bg-white/10 text-white hover:bg-white/15"><MessageCircle size={16} />Chat instead</LinkButton>
        </div>
      </div>
    </section>
  );
}

/** Tile marking an asset's type: its chart colour behind its initial, so rows read against the allocation donut. */
const ASSET_ICON: Record<string, typeof Target> = {
  equity: CandlestickChart, mutual_fund: PieChart, etf: Layers, bond: ScrollText, fd: Landmark, gold: Coins, ppf: PiggyBank, epf: Briefcase, nps: Umbrella, crypto: Bitcoin, cash: Banknote,
};
const AssetMark = ({ type, color }: { type: string; color?: string }) => {
  const I = ASSET_ICON[type] ?? Wallet;
  return (
    <span className="relative grid place-items-center h-9 w-9 shrink-0 rounded-xl text-ink overflow-hidden" title={ASSET_LABEL[type] ?? type}>
      <span className="absolute inset-0 opacity-[.18]" style={{ background: color ?? 'var(--color-c-other)' }} />
      <I size={16} className="relative" />
    </span>
  );
};
const Stat = ({ label, v }: { label: string; v: string }) => <div><p className="text-white/45 text-xs">{label}</p><p className="figure mt-1 text-lg">{v}</p></div>;
const SeeAll = ({ href, label = 'See all' }: { href: string; label?: string }) =>
  <a href={href} className="press inline-flex items-center gap-0.5 text-xs font-medium text-ink-2 hover:text-ink rounded-full px-2 h-7 -mr-2 hover:bg-sunken">{label}<ArrowUpRight size={13} /></a>;
const Mini = ({ icon, text }: { icon: React.ReactNode; text: string }) =>
  <div className="flex items-start gap-3 text-sm text-ink-3"><span className="grid place-items-center h-8 w-8 rounded-full bg-sunken shrink-0 [&>svg]:h-4 [&>svg]:w-4">{icon}</span><p className="pt-1.5">{text}</p></div>;
const ListSkeleton = () => <div className="space-y-3">{[85, 65, 75].map((w) => <SkLine key={w} w={`${w}%`} />)}</div>;

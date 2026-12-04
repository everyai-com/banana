import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { Api, Insights, canResearch, compactInr, convTitle, rsc, when, type Briefing, type GoalFull, type TaxView, type Xray, type Alert, type Me, type Summary } from '../api';
import { NudgeCard } from '../nudges/NudgeCard';
import { BadgeRow, StreakChip, badges, useStreak } from '../fun';
import { haptic } from '../haptics';
import { Skeleton, cx, useLoad } from '../ui';
import { BarsGlyph, OrbBall } from '../voice/Orb';
import { useVoice } from '../voice/VoiceProvider';

const SUGGEST = ['Aaj mera paisa kitna hila?', 'SIP badhaun ya nahi?', 'Mera emergency fund kaafi hai?', 'Tax bachane ka koi jugaad?'];

/** Home: voice first. A big orb to call Banana, today's pulse, a feed of things worth knowing, and small wins. */
export function Home({ me, nudgeId }: { me: Me; nudgeId?: string }) {
  const v = useVoice();
  const streak = useStreak();
  const { data: s } = useLoad(Api.summary);
  const { data: hs } = useLoad(Api.holdings);
  const { data: goals } = useLoad(Api.goals);
  const { data: convs } = useLoad(() => Api.conversations());
  const { data: alerts } = useLoad(Api.alerts);
  const { data: brief } = useLoad(Insights.briefing);
  const { data: xray } = useLoad(Insights.xray);
  const { data: tax } = useLoad(Insights.tax);
  const first = me.name.split(' ')[0];
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 17 ? 'Hey' : 'Good evening';
  const empty = hs && hs.length === 0 && goals && goals.length === 0;
  const feed = buildFeed({ s, brief, xray, tax, goals, alerts, research: canResearch(me) });
  const wins = badges({
    calls: (convs ?? []).filter((c) => c.channel === 'voice').length, chats: (convs ?? []).filter((c) => c.channel === 'chat').length,
    goals: goals?.length ?? 0, holdings: hs?.length ?? 0, streak: streak.run,
    directOnly: xray ? xray.direct_vs_regular.regular_plan_funds.length === 0 && xray.funds.length > 0 : null,
    diversified: xray ? xray.concentration.level !== 'high' : null, assetTypes: new Set((hs ?? []).map((h) => h.asset_type)).size,
  });

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex items-center justify-between gap-3 animate-rise">
        <div className="min-w-0">
          <p className="text-xs text-ink-3">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
          <h1 className="display text-[26px] leading-[1.05] sm:text-3xl">{greet}, {first} 👋</h1>
        </div>
        <StreakChip run={streak.run} />
      </header>

      {/* The one thing Banana noticed today (or the one a push opened, on #/nudge/<id>). */}
      <NudgeCard id={nudgeId} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-stretch">
        {/* The stage: always dark, in both themes. */}
        <section className="grain relative overflow-hidden rounded-[32px] bg-hero text-[#F6F4EE] px-5 pt-7 pb-6 sm:px-8 sm:pt-9 text-center animate-rise">
          <div aria-hidden className="halo absolute left-1/2 top-[48%] h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
          <p className="relative eyebrow text-banana">Voice-first · Hindi · English · Hinglish</p>
          <h2 className="relative display text-[34px] leading-[1] sm:text-[44px] mt-3">Paise ki baat?<br />Bas bol do.</h2>
          <button onClick={() => (v.live ? v.setOpen(true) : v.start())} aria-label="Talk to Banana"
            className="group relative mx-auto mt-7 grid place-items-center rounded-full outline-offset-8 transition-transform duration-300 ease-[var(--ease-spring)] active:scale-95">
            <OrbBall size={176} />
            <BarsGlyph className="absolute text-on-banana transition-transform duration-300 group-hover:scale-110" />
          </button>
          <p className="relative mt-6 font-bold">{v.live ? 'On a call · tap to go back' : 'Tap to talk'}</p>
          <p className="relative mt-1 text-xs text-white/50">Knows your portfolio. Can't move your money.</p>
          <div className="relative mt-5 flex gap-2 overflow-x-auto no-scrollbar justify-start sm:justify-center sm:flex-wrap -mx-5 px-5">
            {SUGGEST.map((q) => (
              <button key={q} onClick={() => { haptic.tap(); v.start(q); }}
                className="press shrink-0 h-9 px-3.5 rounded-full bg-white/[.08] ring-1 ring-white/10 text-[13px] font-semibold hover:bg-white/15">{q}</button>
            ))}
          </div>
        </section>

        <div className="space-y-5 min-w-0">
          <Pulse s={s} brief={brief} />
          <Recent convs={convs?.slice(0, 2)} />
          {empty && <SetupCard />}
          <WrappedTeaser ready={!!s && (hs?.length ?? 0) > 0} />
        </div>
      </div>

      <section className="animate-rise">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="display text-xl sm:text-2xl">For you</h2>
          {feed.length > 0 && <span className="text-xs text-ink-3">{feed.length} {feed.length === 1 ? 'thing' : 'things'} worth knowing</span>}
        </div>
        {!brief && !xray ? (
          <div className="flex gap-3 overflow-hidden">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-[188px] w-[280px] shrink-0" />)}</div>
        ) : !feed.length ? (
          <p className="text-sm text-ink-3">All quiet. Add holdings or goals and Banana starts spotting things for you.</p>
        ) : (
          <ul className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:overflow-visible stagger">
            {feed.map((f) => <FeedCard key={f.id} f={f} />)}
          </ul>
        )}
      </section>

      <section className="animate-rise"><BadgeRow list={wins} /></section>
      <p className="text-2xs text-ink-3">Banana explains and educates. It isn't SEBI-registered investment advice, and it can never move your money.</p>
    </div>
  );
}

/* ---------- Pulse: value and today's move ---------- */

function Pulse({ s, brief }: { s?: Summary; brief?: Briefing }) {
  if (!s) return <Skeleton className="h-[132px]" />;
  const up = (brief?.day_change_rupees ?? 0) >= 0, allUp = s.pnl_paise >= 0;
  return (
    <a href="#/overview" className="lift block rounded-[var(--radius-card)] bg-card border border-line p-5 animate-rise">
      <div className="flex items-start justify-between">
        <p className="text-sm text-ink-3 font-medium">Your money</p>
        <ArrowUpRight size={18} className="text-ink-3" />
      </div>
      <p className="figure text-[40px] leading-none mt-2">{compactInr(s.value_paise)}</p>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {brief && <span className={cx('num inline-flex items-center h-7 px-2.5 rounded-full text-[13px] font-bold', up ? 'bg-gain-soft text-gain' : 'bg-loss-soft text-loss')}>{up ? '▲' : '▼'} {rsc(Math.abs(brief.day_change_rupees))} today</span>}
        <span className={cx('num inline-flex items-center h-7 px-2.5 rounded-full text-[13px] font-bold bg-sunken', allUp ? 'text-gain' : 'text-loss')}>{allUp ? '+' : '−'}{Math.abs(s.pnl_pct).toFixed(1)}% all-time</span>
      </div>
    </a>
  );
}

function Recent({ convs }: { convs?: { id: string; channel: string; summary: string | null; preview?: string | null; started_at: string }[] }) {
  if (!convs?.length) return null;
  return (
    <div className="rounded-[var(--radius-card)] bg-card border border-line p-2 animate-rise">
      <p className="eyebrow text-ink-3 px-3 pt-2.5 pb-1">Pick up where you left off</p>
      {convs.map((c) => (
        <a key={c.id} href={`#/calls/${c.id}`} className="press flex items-center gap-3 rounded-2xl p-3 hover:bg-sunken">
          <span className="grid place-items-center h-9 w-9 rounded-full bg-banana-soft text-base shrink-0">{c.channel === 'voice' ? '📞' : '💬'}</span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{convTitle(c)}</span><span className="text-xs text-ink-3">{when(c.started_at)}</span></span>
          <ArrowRight size={16} className="text-ink-3 shrink-0" />
        </a>
      ))}
    </div>
  );
}

function SetupCard() {
  return (
    <a href="#/hello" className="lift block rounded-[var(--radius-card)] bg-banana text-on-banana p-5 animate-rise">
      <p className="eyebrow">2 minutes</p>
      <p className="display text-2xl mt-2">Let's set you up</p>
      <p className="text-sm mt-1 opacity-75">A quick vibe check and your first goal. No forms, promise.</p>
      <span className="inline-flex items-center gap-1 font-bold text-sm mt-3">Start <ArrowRight size={15} /></span>
    </a>
  );
}

function WrappedTeaser({ ready }: { ready: boolean }) {
  if (!ready) return null;
  return (
    <a href="#/wrapped" className="lift relative block overflow-hidden rounded-[var(--radius-card)] bg-pop-soft border border-pop/20 p-5 animate-rise">
      <span aria-hidden className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-pop/20" />
      <p className="eyebrow text-pop inline-flex items-center gap-1"><Sparkles size={12} />New</p>
      <p className="display text-xl mt-2">Your 2026 Wrapped is ready</p>
      <p className="text-sm text-ink-2 mt-1">Your year in money, as a story you can post.</p>
    </a>
  );
}

/* ---------- The feed ---------- */

type Feed = { id: string; tone: 'win' | 'warn' | 'pop' | 'neutral' | 'loss'; eyebrow: string; title: string; body: string; ask?: string; href?: string; cta?: string };

function buildFeed({ s, brief, xray, tax, goals, alerts, research }: { s?: Summary; brief?: Briefing; xray?: Xray; tax?: TaxView; goals?: GoalFull[]; alerts?: Alert[]; research: boolean }): Feed[] {
  const out: Feed[] = [];
  if (brief && brief.value_rupees > 0) {
    const up = brief.day_change_rupees >= 0, top = (up ? brief.top_gainers : brief.top_losers)[0];
    out.push({ id: 'today', tone: up ? 'win' : 'loss', eyebrow: `Today · ${up ? '+' : '−'}${rsc(Math.abs(brief.day_change_rupees))}`,
      title: up ? (top ? `Green day. ${short(top.name)} carried you.` : 'Green day for your money.') : (top ? `Red day. ${short(top.name)} dragged.` : 'A red day. Breathe.'),
      body: brief.headline, ask: 'Aaj mere portfolio mein kya hua? Short mein batao.', cta: 'Ask what moved' });
  }
  for (const a of (alerts ?? []).filter((x) => x.status === 'triggered').slice(0, 1))
    out.push({ id: `alert-${a.id}`, tone: 'warn', eyebrow: 'Alert fired', title: a.title, body: a.body ?? 'Something you asked Banana to watch just happened.', href: '#/alerts', cta: 'See alerts' });
  if (xray) {
    const gap = xray.direct_vs_regular;
    if (gap.regular_plan_funds.length) out.push({ id: 'fees', tone: 'warn', eyebrow: 'X-ray · fees',
      title: `${rsc(gap.annual_gap_rupees)}/yr on fees you could dodge`, body: `${gap.regular_plan_funds.length} ${gap.regular_plan_funds.length === 1 ? 'fund is' : 'funds are'} on a regular plan. Same fund, direct plan, lower cost: about ${rsc(gap.gap_over_10y_rupees)} over 10 years.`,
      ask: 'Mere regular plan funds ko direct mein switch karne ke baare mein samjhao. Exit load aur tax bhi batana.', cta: 'Ask Banana how' });
    const pair = [...xray.overlap.pairs].sort((a, b) => b.overlap_pct - a.overlap_pct)[0];
    if (pair && pair.overlap_pct >= 40) out.push({ id: 'overlap', tone: 'pop', eyebrow: 'X-ray · overlap', title: `Two funds, ${Math.round(pair.overlap_pct)}% the same`,
      body: `${short(pair.a)} and ${short(pair.b)} hold a lot of the same stocks. You may be paying twice for one bet.`, ask: `${pair.a} aur ${pair.b} mein overlap kyun hai, aur isse kya farak padta hai?`, cta: 'Ask why it matters' });
    const c = xray.concentration;
    if (c.top_holding && c.top_holding.weight_pct >= 15) out.push({ id: 'conc', tone: 'neutral', eyebrow: 'Concentration', title: `${short(c.top_holding.name)} is ${Math.round(c.top_holding.weight_pct)}% of your money`,
      body: 'One holding doing a lot of heavy lifting. Fine if it is on purpose.', ...(research ? { href: '#/thesis', cta: 'Research it' } : { ask: `${c.top_holding.name} mere portfolio ka ${Math.round(c.top_holding.weight_pct)}% hai. Kya yeh zyada hai?`, cta: 'Ask if that is too much' }) });
  }
  if (tax && tax.harvesting.gains.room_rupees > 1000) out.push({ id: 'ltcg', tone: 'win', eyebrow: `Tax · FY ${tax.financial_year}`,
    title: `${rsc(tax.harvesting.gains.room_rupees)} of gains you can book tax-free`, body: `You've used ${rsc(tax.ltcg_exemption.used_rupees)} of the ${rsc(tax.ltcg_exemption.limit_rupees)} long-term gains exemption this year.`,
    ask: 'Tax-free LTCG harvesting kya hota hai aur mere case mein kaise kaam karega?', cta: 'Ask how it works' });
  for (const g of (goals ?? []).slice(0, 3)) {
    const p = g.target_paise ? (g.current_paise / g.target_paise) * 100 : 0;
    const m = [100, 75, 50, 25].find((x) => p >= x);
    if (m) { out.push({ id: `goal-${g.id}`, tone: 'win', eyebrow: m === 100 ? 'Goal smashed 🎉' : `Milestone · ${m}%`, title: m === 100 ? `${g.name}: done!` : `${g.name} is ${m}% there`,
      body: `${compactInr(g.current_paise)} saved of ${compactInr(g.target_paise)}. ${m === 100 ? 'Take a bow.' : 'Keep the SIP going.'}`, href: '#/goals', cta: 'See goal' }); break; }
  }
  if (s && out.length < 2 && s.value_paise > 0) out.push({ id: 'checkup', tone: 'pop', eyebrow: 'Quick check-up', title: 'Is your money working hard enough?', body: 'A two-minute call: Banana reads your mix and tells you what stands out.', ask: 'Mera portfolio ek baar check karo. Kya theek hai, kya nahi?', cta: 'Start the check-up' });
  return out;
}

const short = (n: string) => n.replace(/\s*(Ltd\.?|Limited|Fund|Direct|Growth|Plan|-)\s*/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');

const TONE = { win: 'text-gain', loss: 'text-loss', warn: 'text-banana-deep', pop: 'text-pop', neutral: 'text-ink-3' };

function FeedCard({ f }: { f: Feed }) {
  const v = useVoice();
  const inner = (<>
    <p className={cx('eyebrow', TONE[f.tone])}>{f.eyebrow}</p>
    <h3 className="display text-[21px] leading-[1.15] mt-2.5">{f.title}</h3>
    <p className="text-sm text-ink-2 mt-1.5 leading-relaxed line-clamp-3">{f.body}</p>
    {f.cta && <span className="mt-auto pt-3 inline-flex items-center gap-1 text-sm font-bold">{f.ask && <span className="grid place-items-center h-6 w-6 rounded-full bg-banana text-on-banana mr-1"><BarsGlyph size={0.17} /></span>}{f.cta}<ArrowRight size={14} /></span>}
  </>);
  const cls = 'lift w-full flex flex-col h-full min-h-[188px] rounded-[var(--radius-card)] bg-card border border-line p-5 text-left';
  return (
    <li className="flex snap-start shrink-0 w-[80%] max-w-[320px] sm:w-auto sm:max-w-none min-w-0">
      {f.ask ? <button className={cls} onClick={() => { haptic.tap(); v.start(f.ask); }}>{inner}</button> : <a href={f.href} className={cls}>{inner}</a>}
    </li>
  );
}

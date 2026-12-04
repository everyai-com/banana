import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, Info, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import { Api, day } from '../api';
import { go } from '../App';
import { haptic } from '../haptics';
import { ThesisApi, type Fact, type HoldingThesis, type Point, type Thesis as T, type ThesisListItem } from '../thesis';
import { Button, Card, Empty, ErrorNote, PageHead, Skeleton, cx, useLoad } from '../ui';
import { OrbBall, BarsGlyph } from '../voice/Orb';
import { useVoice } from '../voice/VoiceProvider';

// Dev only: sample theses for screenshots until the engine is deployed (tree-shaken from production builds).
const fixture = import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('banana.fixture') === '1' ? () => import('../thesis.fixture') : null;

/* Theses arriving over the stream, by the id shown on screen: the draft first, then the summary, then the final version. */
const live = new Map<string, T>();
const subs = new Set<() => void>();
const put = (id: string, t: T) => { live.set(id, t); subs.forEach((f) => f()); };
function useLive(id: string) {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return live.get(id);
}

/** Research: a thesis per stock or fund. Bull and bear side by side, red flags first, every number footnoted to its source. */
export function Thesis({ id }: { id?: string }) {
  return id ? <Detail id={decodeURIComponent(id)} /> : <Index />;
}

/* ---------- Index: search, recent, why I hold this ---------- */

function Index() {
  const list = useLoad(() => fixture ? fixture().then((m) => m.LIST) : ThesisApi.list());
  const port = useLoad(() => fixture ? fixture().then((m) => m.PORTFOLIO) : ThesisApi.portfolio());
  const { data: hs } = useLoad(Api.holdings);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string>();
  const [stage, setStage] = useState<string>();
  const [err, setErr] = useState('');
  const picks = (hs ?? []).filter((h) => ['equity', 'mutual_fund', 'etf'].includes(h.asset_type)).slice(0, 6);

  async function run(query: string, kind?: T['kind']) {
    if (!query.trim()) return;
    haptic.tap(); setBusy(query); setErr(''); setStage(undefined);
    if (fixture) { const t = (await fixture()).THESIS; put(t.id, t); go(`thesis/${t.id}`); return; }
    // Show the draft the moment it lands (about a second), then let the stream fill in the summary and the final version.
    let shown = '', summary = '';
    try {
      await ThesisApi.stream(query.trim(), (e) => {
        if (e.type === 'status') setStage(e.stage);
        if (e.type === 'draft' || e.type === 'thesis') {
          const t = summary && e.type === 'draft' ? { ...e.thesis, summary } : e.thesis;
          if (!shown) { shown = t.id; haptic.success(); go(`thesis/${encodeURIComponent(t.id)}`); }
          put(shown, t);
        }
        if (e.type === 'summary' && shown) { summary = summary ? `${summary} ${e.text}` : e.text; const cur = live.get(shown); if (cur && cur.stage !== 'final') put(shown, { ...cur, summary }); }
      }, { kind });
    } catch (e) {
      if (shown) return; // the draft is on screen; the detail view re-fetches the rest
      haptic.error(); setErr((e as Error).message === 'Not Found' ? 'Research is switching on soon. Try again in a bit.' : (e as Error).message); setBusy(undefined);
    }
  }

  if (busy) return <Generating query={busy} stage={stage} />;
  return (
    <div className="space-y-7">
      <PageHead eyebrow={<span className="eyebrow text-pop inline-flex items-center gap-1"><Sparkles size={12} />Research</span>} title="Do your own research, faster"
        sub="Bull case, bear case and how it fits you. Every number links to its source. No tips, no hype." />
      <form onSubmit={(e) => { e.preventDefault(); run(q); }} className="relative animate-rise">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="A stock or fund: RELIANCE, Parag Parikh Flexi Cap…" aria-label="Search a stock or fund"
          className="w-full h-14 rounded-full border border-line-strong bg-card pl-11 pr-32 text-base outline-none transition placeholder:text-ink-3/80 focus:border-ink focus:ring-4 focus:ring-banana/30" />
        <Button type="submit" variant="banana" disabled={!q.trim()} className="absolute right-1.5 top-1.5 h-11 rounded-full px-5">Research</Button>
      </form>
      <ErrorNote msg={err} />
      {picks.length > 0 && (
        <div className="animate-rise"><p className="eyebrow text-ink-3 mb-2.5">From your portfolio</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
            {picks.map((h) => <button key={h.id} onClick={() => run(h.symbol && isNaN(+h.symbol) ? h.symbol : h.name, h.asset_type === 'equity' ? 'stock' : 'fund')}
              className="press shrink-0 h-10 px-4 rounded-full bg-sunken text-sm font-semibold hover:bg-line">{h.name}</button>)}
          </div></div>
      )}

      <section className="animate-rise">
        <h2 className="display text-xl mb-3">Recent research</h2>
        {list.error ? <ErrorNote msg={list.error} /> : !list.data ? <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
          : !list.data.length ? <Card><Empty icon={<Sparkles />} title="Nothing researched yet" sub="Search a stock or fund above, or tap one you already hold." /></Card> : (
          <ul className="grid gap-3 sm:grid-cols-2 stagger">{list.data.map((t) => <ListCard key={t.id} t={t} />)}</ul>
        )}
      </section>

      {port.data && port.data.holdings.length > 0 && <WhyIHold data={port.data.holdings} onSaved={port.reload} />}
      <p className="text-2xs text-ink-3">Research and education, not investment advice. Banana isn't SEBI-registered and never tells you to buy or sell.</p>
    </div>
  );
}

function ListCard({ t }: { t: ThesisListItem }) {
  return (
    <li><a href={`#/thesis/${encodeURIComponent(t.id)}`} className="lift flex flex-col h-full rounded-[var(--radius-card)] bg-card border border-line p-5">
      <div className="flex items-center gap-2"><span className="eyebrow text-pop">{t.kind}</span>{t.holds_already && <span className="text-2xs font-bold rounded-full bg-sunken px-2 h-5 grid place-items-center">You hold it</span>}
        {t.red_flags > 0 && <span className="ml-auto inline-flex items-center gap-1 text-2xs font-bold text-banana-deep"><AlertTriangle size={12} />{t.red_flags} flag{t.red_flags > 1 ? 's' : ''}</span>}</div>
      <p className="display text-xl mt-2">{t.instrument.name}</p>
      <p className="text-sm text-ink-2 mt-1 line-clamp-2">{t.summary}</p>
      <p className="text-2xs text-ink-3 mt-auto pt-3">Updated {day(t.updated_at)}</p>
    </a></li>
  );
}

const STEPS = ['Finding it', 'Pulling the numbers and sources', 'Writing the bull and bear case', 'Checking every claim'];
const STAGE_STEP: Record<string, number> = { resolving: 0, sources: 1, writing: 2, reviewing: 3 };
function Generating({ query, stage }: { query: string; stage?: string }) {
  const i = stage ? STAGE_STEP[stage] ?? 0 : 0;
  return (
    <div className="min-h-[70dvh] grid place-items-center text-center animate-fade" aria-live="polite" aria-busy>
      <div>
        <div className="relative mx-auto grid place-items-center w-fit"><OrbBall size={120} /><BarsGlyph size={0.6} className="absolute text-on-banana animate-pulse" /></div>
        <p className="eyebrow text-pop mt-8">Researching</p>
        <p className="display text-3xl mt-2">{query}</p>
        <ol className="mt-6 space-y-2 text-sm text-left w-fit mx-auto">
          {STEPS.map((s, k) => <li key={s} className={cx('flex items-center gap-2 transition-opacity duration-500', k > i ? 'opacity-25' : 'opacity-100')}>
            <span className={cx('h-4 w-4 rounded-full grid place-items-center text-[10px]', k < i ? 'bg-gain text-white' : k === i ? 'bg-banana animate-pulse' : 'bg-sunken')}>{k < i ? '✓' : ''}</span>{s}</li>)}
        </ol>
        <p className="text-xs text-ink-3 mt-6">The first look lands in a few seconds; the checked version follows.</p>
      </div>
    </div>
  );
}

const DRIFT: Record<HoldingThesis['drift']['status'], [string, string]> = {
  no_thesis: ['Add your why', 'text-ink-3 bg-sunken'], on_track: ['On track', 'text-gain bg-gain-soft'], drifting: ['Drifting', 'text-loss bg-loss-soft'], review_due: ['Review due', 'text-banana-deep bg-banana-soft'],
};
function WhyIHold({ data, onSaved }: { data: HoldingThesis[]; onSaved: () => void }) {
  const [edit, setEdit] = useState<string>();
  const [text, setText] = useState('');
  return (
    <section className="animate-rise">
      <h2 className="display text-xl">Why I hold this</h2>
      <p className="text-sm text-ink-3 mt-1 mb-3">One line on why you bought it. Banana checks back if the story changes.</p>
      <Card pad={false}><ul className="divide-y divide-line">{data.map((h) => {
        const [label, tone] = DRIFT[h.drift.status];
        return (
          <li key={h.holding_id} className="p-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate">{h.name}</p>
                <p className="text-xs text-ink-3 truncate">{h.reason ? `“${h.reason}”` : `${h.weight_pct.toFixed(1)}% of your money`}</p></div>
              <span className={cx('text-2xs font-bold rounded-full px-2.5 h-6 grid place-items-center whitespace-nowrap', tone)}>{label}</span>
              {h.reason && h.review_due && <Button variant="outline" className="h-8 px-3" onClick={async () => { await ThesisApi.reviewed(h.holding_id).catch(() => {}); haptic.success(); onSaved(); }}>Still holds</Button>}
              <Button variant="ghost" className="h-8 px-3" onClick={() => { setEdit(h.holding_id); setText(h.reason ?? ''); }}>{h.reason ? 'Edit' : 'Add'}</Button>
            </div>
            {h.drift.signals.length > 0 && <ul className="mt-2 space-y-1">{h.drift.signals.map((s, i) => <li key={i} className="text-xs text-ink-2 flex gap-1.5"><Info size={12} className="mt-0.5 shrink-0" />{s.text}</li>)}</ul>}
            {edit === h.holding_id && (
              <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); await ThesisApi.why(h.holding_id, text.trim()).catch(() => {}); haptic.success(); setEdit(undefined); onSaved(); }}>
                <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={280} placeholder="e.g. India's banking leader, holding for 10 years"
                  className="flex-1 min-w-0 h-11 rounded-full border border-line-strong bg-card px-4 text-sm outline-none focus:border-ink" />
                <Button disabled={text.trim().length < 3} className="rounded-full">Save</Button>
                {h.reason && <Button type="button" variant="danger" className="rounded-full" onClick={async () => { await ThesisApi.forgetWhy(h.holding_id).catch(() => {}); setEdit(undefined); onSaved(); }}>Remove</Button>}
              </form>
            )}
          </li>);
      })}</ul></Card>
    </section>
  );
}

/* ---------- Detail ---------- */

function Detail({ id }: { id: string }) {
  const v = useVoice();
  const streamed = useLive(id);
  const [n, setN] = useState(0);
  const { data: fetched, error } = useLoad(() => fixture ? fixture().then((m) => m.THESIS) : streamed && n === 0 ? Promise.resolve(streamed) : ThesisApi.get(id), [id, n]);
  const t = streamed && (!fetched || rank(streamed) >= rank(fetched)) ? streamed : fetched;
  // A thesis saved by a call or chat may still be under review: look again until it's final.
  useEffect(() => {
    if (!t || t.stage === 'final' || n > 6) return;
    const tm = setTimeout(() => setN((x) => x + 1), 4000); return () => clearTimeout(tm);
  }, [t?.stage, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const [fact, setFact] = useState<Fact | null>(null);
  const [allSources, setAllSources] = useState(false);
  const facts = useMemo(() => Object.fromEntries((t?.facts ?? []).map((f) => [f.id, f])), [t]);
  const Fn = ({ ids }: { ids: string[] }) => <>{ids.map((f) => facts[f] && (
    <button key={f} onClick={() => { haptic.tap(); setFact(facts[f]); }} aria-label={`Source ${f}: ${facts[f].label}`}
      className="press inline-grid place-items-center min-w-[22px] h-[18px] px-1 ml-1 rounded-md bg-sunken text-ink-2 text-[10px] font-bold align-[2px] hover:bg-ink hover:text-paper">{f}</button>))}</>;
  const P = ({ p }: { p: Point }) => <>{p.text}<Fn ids={p.facts} /></>;

  if (error) return <div className="space-y-4"><Back /><Card><Empty icon={<Info />} title="Couldn't open this research" sub={error} /></Card></div>;
  if (!t) return <div className="space-y-4"><Back /><Skeleton className="h-40" /><div className="grid grid-cols-2 gap-3"><Skeleton className="h-56" /><Skeleton className="h-56" /></div></div>;
  const where = [t.kind, t.instrument.exchange ?? t.instrument.category].filter(Boolean).join(' · ');
  const sc = t.scenarios?.items ?? [], lo = Math.min(...sc.map((s) => s.return_pct), 0), hi = Math.max(...sc.map((s) => s.return_pct), 0);
  const pos = (x: number) => `${((x - lo) / (hi - lo || 1)) * 100}%`;

  return (
    <div className="space-y-5 max-w-[880px]">
      <Back />
      <header className="animate-rise">
        <p className="eyebrow text-pop">Thesis · {where}</p>
        <h1 className="display text-[34px] sm:text-[44px] leading-[1] mt-2.5">{t.instrument.name}</h1>
        <p className="text-[15px] text-ink-2 leading-relaxed mt-3 max-w-[62ch]">{t.summary}</p>
        <div className="flex flex-wrap gap-1.5 mt-3.5">
          {t.fit.holds_already && <Tag>You hold {t.fit.weight_pct != null ? `${t.fit.weight_pct.toFixed(1)}%` : 'it'}</Tag>}
          {t.instrument.sector && <Tag>{t.instrument.sector}</Tag>}
          {t.price_data_as_of && <Tag muted>Valuations and returns as of {day(t.price_data_as_of)}</Tag>}
          {t.stage === 'final'
            ? <Tag muted>✓ {t.verification.checked} claims checked against sources</Tag>
            : <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-pop-soft text-pop text-xs font-bold"><span className="h-1.5 w-1.5 rounded-full bg-pop animate-[pulse_1.2s_ease-in-out_infinite]" />Checking every claim…</span>}
        </div>
      </header>

      {t.red_flags.length > 0 && (
        <section className="space-y-2 animate-rise" aria-label="Red flags">{t.red_flags.map((f, i) => (
          <div key={i} className={cx('flex gap-3 rounded-2xl px-4 py-3 border text-sm font-medium', f.severity === 'high' ? 'bg-loss-soft border-loss/30' : f.severity === 'medium' ? 'bg-banana-soft border-banana/40' : 'bg-sunken border-line')}>
            {f.severity === 'high' ? <ShieldAlert size={18} className="text-loss shrink-0 mt-px" /> : <AlertTriangle size={18} className="text-banana-deep shrink-0 mt-px" />}
            <p className="leading-snug">{f.text}<Fn ids={f.facts} /></p>
          </div>))}
        </section>
      )}

      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 animate-rise">
        <CaseCol tone="gain" title="Bull case" points={t.bull_case} P={P} />
        <CaseCol tone="loss" title="Bear case" points={t.bear_case} P={P} />
      </section>

      {sc.length > 0 && (
        <Card className="animate-rise">
          <p className="eyebrow text-ink-3">If history repeats · 1 year</p>
          <div className="relative h-12 mt-5 rounded-2xl" style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--color-loss) 45%, transparent), var(--color-sunken) 45% 55%, color-mix(in oklab, var(--color-gain) 45%, transparent))' }}>
            <span className="absolute top-0 bottom-0 w-px bg-ink/40" style={{ left: pos(0) }} />
            {sc.map((s) => <span key={s.label} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-ink ring-4 ring-card" style={{ left: pos(s.return_pct) }} />)}
          </div>
          <div className="grid grid-cols-3 mt-3 text-sm">{sc.map((s, i) => (
            <div key={s.label} className={cx(i === 1 && 'text-center', i === 2 && 'text-right')}>
              <p className={cx('figure text-xl', s.return_pct >= 0 ? 'text-gain' : 'text-loss')}>{s.return_pct >= 0 ? '+' : '−'}{Math.abs(s.return_pct).toFixed(0)}%</p>
              <p className="text-xs text-ink-3">{s.label}</p></div>))}</div>
          <p className="text-xs text-ink-3 mt-3">{t.scenarios?.basis}. {t.scenarios?.note}</p>
        </Card>
      )}

      {t.fit.points.length > 0 && (
        <Card className="animate-rise bg-pop-soft border-pop/20">
          <p className="eyebrow text-pop">How it fits you</p>
          <ul className="mt-3 space-y-2 text-[15px]">{t.fit.points.map((p, i) => <li key={i} className="flex gap-2"><span className="text-pop">●</span><span><P p={p} /></span></li>)}</ul>
          {t.fit.holdings_affected.length > 0 && <p className="text-xs text-ink-2 mt-3">Touches: {t.fit.holdings_affected.join(', ')}</p>}
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {t.catalysts.length > 0 && <ListCardBox title="What to watch" points={t.catalysts} P={P} />}
        {t.risks.length > 0 && <ListCardBox title="Risks" points={t.risks} P={P} />}
      </div>

      {t.fundamentals.length > 0 && (
        <Card pad={false} className="animate-rise overflow-hidden">
          {t.fundamentals.map((f, i) => (
            <details key={f.label} className={cx('group', i > 0 && 'border-t border-line')} open={i === 0}>
              <summary className="flex items-center justify-between cursor-pointer list-none px-5 sm:px-6 h-14 font-bold">{f.label}<ArrowRight size={16} className="text-ink-3 transition-transform group-open:rotate-90" /></summary>
              <ul className="px-5 sm:px-6 pb-5 space-y-2 text-sm text-ink-2">{f.points.map((p, k) => <li key={k}><P p={p} /></li>)}</ul>
            </details>))}
        </Card>
      )}

      <section className="animate-rise">
        <h2 className="display text-xl mb-3">Sources <span className="text-ink-3 text-base font-sans font-semibold">{t.facts.filter((f) => !f.quote_only).length}</span></h2>
        <ol className="space-y-1.5 text-sm">{t.facts.filter((f) => !f.quote_only).slice(0, allSources ? undefined : 6).map((f) => (
          <li key={f.id}><a href={f.source.url} target="_blank" rel="noreferrer" className="press flex items-baseline gap-3 rounded-xl px-3 py-2 -mx-3 hover:bg-sunken">
            <span className="text-2xs font-bold text-ink-3 w-7 shrink-0">{f.id}</span><span className="flex-1 min-w-0"><span className="font-medium">{f.label}: </span><span className="num">{f.display}</span>
              <span className="block text-xs text-ink-3">{f.source.name}{f.as_of ? ` · as of ${day(f.as_of)}` : ''}</span></span><ExternalLink size={13} className="text-ink-3 shrink-0" /></a></li>))}</ol>
        {!allSources && t.facts.filter((f) => !f.quote_only).length > 6 && (
          <button onClick={() => setAllSources(true)} className="press mt-2 h-10 px-4 rounded-full bg-sunken text-sm font-bold">Show all {t.facts.filter((f) => !f.quote_only).length} sources</button>
        )}
        {t.facts.some((f) => f.quote_only) && (
          <div className="mt-4 rounded-2xl bg-sunken p-4">
            <p className="eyebrow text-ink-3">Today's quote · not part of the view</p>
            <ul className="mt-2 space-y-1 text-sm">{t.facts.filter((f) => f.quote_only).map((f) => (
              <li key={f.id} className="flex justify-between gap-3"><span className="text-ink-2">{f.label}</span><span className="num font-semibold">{f.display}<span className="text-ink-3 font-normal text-xs"> · {f.source.name}{f.as_of ? `, ${day(f.as_of)}` : ''}</span></span></li>))}</ul>
          </div>
        )}
      </section>

      <div className="rounded-2xl bg-sunken p-4 text-xs text-ink-2 space-y-1.5"><p className="font-semibold text-ink">{t.legal_note}</p><p>{t.disclaimer}</p></div>
      <div className="h-20 lg:hidden" />
      <div className="fixed lg:static inset-x-0 bottom-[var(--bottom-nav-h)] z-20 px-4 pb-3 pt-6 lg:p-0 bg-gradient-to-t from-paper via-paper/90 to-transparent lg:bg-none">
        <button onClick={() => v.start(`${t.instrument.name} ka thesis samjhao: bull case aur bear case dono, simple words mein.`)}
          className="press w-full lg:w-auto h-14 px-7 rounded-full bg-banana text-on-banana font-extrabold inline-flex items-center justify-center gap-2.5 shadow-[var(--shadow-glow)]">
          <BarsGlyph size={0.24} />Talk it through with Banana</button>
      </div>
      {fact && <FactSheet f={fact} onClose={() => setFact(null)} />}
    </div>
  );
}

const Back = () => <a href="#/thesis" className="press inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink h-9 -ml-1 px-1"><ArrowLeft size={16} />Research</a>;
const Tag = ({ children, muted }: { children: ReactNode; muted?: boolean }) => <span className={cx('inline-flex items-center h-7 px-3 rounded-full bg-sunken text-xs font-bold', muted && 'text-ink-3 font-semibold')}>{children}</span>;

function CaseCol({ tone, title, points, P }: { tone: 'gain' | 'loss'; title: string; points: Point[]; P: (x: { p: Point }) => ReactNode }) {
  return (
    <div className="rounded-[22px] bg-card border border-line p-3.5 sm:p-5 min-w-0">
      <p className={cx('eyebrow', tone === 'gain' ? 'text-gain' : 'text-loss')}>{tone === 'gain' ? '▲ ' : '▼ '}{title}</p>
      <ul className="mt-3 space-y-3 text-[13px] sm:text-sm leading-snug">{points.map((p, i) => <li key={i}><P p={p} /></li>)}</ul>
    </div>
  );
}

function ListCardBox({ title, points, P }: { title: string; points: Point[]; P: (x: { p: Point }) => ReactNode }) {
  return (
    <Card className="animate-rise"><p className="eyebrow text-ink-3">{title}</p>
      <ul className="mt-3 space-y-2.5 text-sm">{points.map((p, i) => <li key={i} className="flex gap-2"><span className="text-ink-3">→</span><span><P p={p} /></span></li>)}</ul></Card>
  );
}

/** Tapping a footnote: what the number is, where it came from, and when. */
function FactSheet({ f, onClose }: { f: Fact; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid items-end sm:place-items-center bg-black/50 backdrop-blur-[2px] animate-fade" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Source ${f.id}`}>
      <div className="w-full sm:w-[420px] rounded-t-[28px] sm:rounded-[28px] bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] animate-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><span className="eyebrow text-ink-3">Source {f.id}</span>
          <button onClick={onClose} aria-label="Close" className="press grid place-items-center h-9 w-9 rounded-full hover:bg-sunken"><X size={18} /></button></div>
        <p className="text-sm text-ink-2 mt-2">{f.label}</p>
        <p className="figure text-4xl mt-1">{f.display}</p>
        <p className="text-sm mt-4">{f.source.name}{f.as_of && <span className="text-ink-3"> · as of {day(f.as_of)}</span>}</p>
        <a href={f.source.url} target="_blank" rel="noreferrer" className="press mt-5 h-12 w-full rounded-full bg-ink text-paper font-bold inline-flex items-center justify-center gap-2">Open source<ExternalLink size={15} /></a>
      </div>
    </div>
  );
}

/** Which version is further along, so a late fetch never replaces a newer streamed one. */
const rank = (t: T) => ({ data: 0, draft: 1, final: 2 })[t.stage ?? 'final'];

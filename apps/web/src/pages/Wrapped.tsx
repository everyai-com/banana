import { useMemo, useState } from 'react';
import { ArrowLeft, Download, Share2 } from 'lucide-react';
import { Api, compactInr, type Holding, type Me } from '../api';
import { Confetti } from '../fun';
import { haptic } from '../haptics';
import { cx, useLoad } from '../ui';

type Stat = { label: string; value: string };
type Wrap = { headline: [string, string]; stats: Stat[]; personality: string; vibe: string };

const value = (h: Holding) => h.quantity * (h.last_price_paise ?? h.avg_cost_paise);
const cost = (h: Holding) => h.quantity * h.avg_cost_paise;

/** Everything on the card comes from the account: no made-up history. */
function wrap(sum: { pnl_pct: number; value_paise: number; allocation: { asset_type: string; weight_pct: number }[] }, hs: Holding[], sips: number, talks: number, risk?: string): Wrap {
  const best = [...hs].filter((h) => cost(h) > 0).sort((a, b) => value(b) / cost(b) - value(a) / cost(a))[0];
  const w = Object.fromEntries(sum.allocation.map((a) => [a.asset_type, a.weight_pct]));
  const growth = (w.equity ?? 0) + (w.mutual_fund ?? 0) + (w.etf ?? 0);
  const safe = (w.fd ?? 0) + (w.ppf ?? 0) + (w.epf ?? 0) + (w.bond ?? 0);
  const [personality, vibe] =
    sum.allocation.length >= 5 ? ['The Thali Investor', 'A little bit of everything, perfectly balanced.']
    : safe >= 45 ? ['The Safe Player', 'Sleeps well. Probably has a backup charger too.']
    : growth >= 75 ? ['The Equity Enjoyer', 'Main character energy, long-term edition.']
    : sips > 0 ? ['The Steady SIP-per', 'Shows up every month. No drama.']
    : risk === 'aggressive' ? ['The Bold One', 'Goes big, thinks long.'] : ['The Balanced One', 'Not too hot, not too cold.'];
  const up = sum.pnl_pct >= 0;
  return {
    headline: [up ? 'My money' : 'My money', up ? `grew ${Math.abs(sum.pnl_pct).toFixed(0)}%.` : `dipped ${Math.abs(sum.pnl_pct).toFixed(0)}%.`],
    stats: [
      ...(best ? [{ label: 'Top performer', value: `${best.name.split(' ').slice(0, 2).join(' ')} 🚀` }] : []),
      { label: 'Going in monthly', value: sips > 0 ? `${compactInr(sips)} 🔁` : 'Starting soon 🌱' },
      { label: 'Chats with Banana', value: `${talks} 🍌` },
    ],
    personality, vibe,
  };
}

/** "Banana Wrapped": your money year as a 9:16 story card you can post. */
export function Wrapped({ me }: { me: Me }) {
  const { data: s } = useLoad(Api.summary);
  const { data: hs } = useLoad(Api.holdings);
  const { data: goals } = useLoad(Api.goals);
  const { data: convs } = useLoad(() => Api.conversations());
  const { data: profile } = useLoad(Api.profile);
  const [slide, setSlide] = useState(0);
  const [busy, setBusy] = useState(false);
  const w = useMemo(() => s && hs && goals && convs ? wrap(s, hs, goals.reduce((a, g) => a + (g.monthly_sip_paise ?? 0), 0), convs.length, profile?.risk_profile) : null, [s, hs, goals, convs, profile]);
  const year = new Date().getFullYear();

  async function share() {
    if (!w) return;
    setBusy(true); haptic.tap();
    try {
      const blob = await drawCard(w, year);
      const file = new File([blob], `banana-wrapped-${year}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'My Banana Wrapped', text: `${w.headline.join(' ')} 🍌` });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
      haptic.success();
    } catch { /* share sheet closed */ } finally { setBusy(false); }
  }

  const slides = w ? [
    <div key="0" className="animate-rise"><p className="display text-[56px] leading-[.92] tracking-[-0.05em]">{w.headline[0]}<br />{w.headline[1]}</p><p className="mt-4 text-base font-semibold opacity-70">Since I started. Not bad, {me.name.split(' ')[0]}. 😌</p></div>,
    <div key="1" className="space-y-2.5 animate-rise">{w.stats.map((x) => (
      <div key={x.label} className="rounded-[20px] bg-[#141310] text-[#F6F4EE] px-4 py-3.5 flex items-center justify-between gap-3"><span className="text-[13px] font-semibold text-white/60">{x.label}</span><span className="display text-lg text-right">{x.value}</span></div>))}</div>,
    <div key="2" className="animate-rise"><p className="eyebrow opacity-70">Your money personality</p><p className="display text-[44px] leading-[.95] tracking-[-0.04em] mt-3">{w.personality}</p><p className="mt-3 text-base font-semibold opacity-75">{w.vibe}</p></div>,
  ] : [];

  return (
    <div className="min-h-dvh bg-hero text-[#F6F4EE] flex flex-col items-center px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="w-full max-w-[420px] flex items-center justify-between h-14">
        <a href="#/home" aria-label="Back" className="press grid place-items-center h-10 w-10 rounded-full bg-white/[.08]"><ArrowLeft size={18} /></a>
        <p className="eyebrow text-white/60">Banana Wrapped · {year}</p>
        <span className="w-10" />
      </header>
      {/* Story progress, tap the card to advance. */}
      <div className="w-full max-w-[420px] flex gap-1.5 mt-2">{[0, 1, 2].map((i) => <span key={i} className={cx('h-1 flex-1 rounded-full transition-colors duration-300', i <= slide ? 'bg-banana' : 'bg-white/15')} />)}</div>
      <button onClick={() => { haptic.tap(); setSlide((x) => (x + 1) % 3); }} aria-label="Next slide"
        className="relative mt-4 w-full max-w-[420px] aspect-[9/16] max-h-[68dvh] rounded-[32px] bg-banana text-on-banana p-7 text-left overflow-hidden shadow-[0_40px_100px_-30px_rgba(255,212,59,.5)] active:scale-[.985] transition-transform">
        <span aria-hidden className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/35" />
        <span aria-hidden className="absolute -left-10 bottom-24 h-32 w-32 rounded-full bg-white/20" />
        <p className="relative eyebrow">Banana Wrapped · {year}</p>
        <div className="relative mt-8">{w ? slides[slide] : <div className="space-y-3"><div className="h-14 w-3/4 rounded-2xl bg-black/10 animate-pulse" /><div className="h-14 w-1/2 rounded-2xl bg-black/10 animate-pulse" /></div>}</div>
        {w && slide === 0 && <Confetti />}
        <p className="absolute left-7 bottom-6 display text-[15px]">🍌 banana · call your money</p>
      </button>
      <div className="w-full max-w-[420px] grid grid-cols-[1fr_auto] gap-2.5 mt-5">
        <button onClick={share} disabled={!w || busy} className="press h-14 rounded-full bg-banana text-on-banana font-extrabold inline-flex items-center justify-center gap-2 shadow-[var(--shadow-glow)] disabled:opacity-50">
          <Share2 size={18} />{busy ? 'Making your card…' : 'Share to story'}</button>
        <button onClick={share} disabled={!w || busy} aria-label="Download image" className="press h-14 w-14 rounded-full bg-white/[.08] grid place-items-center disabled:opacity-50"><Download size={18} /></button>
      </div>
      <p className="text-[11px] text-white/40 mt-3 text-center max-w-[36ch]">The card shows percentages and names only, never your account details. Past returns don't promise future ones.</p>
    </div>
  );
}

/** Paints the story card at 1080×1920 for sharing. */
async function drawCard(w: Wrap, year: number): Promise<Blob> {
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const display = '"Bricolage Grotesque Variable", "Inter Variable", sans-serif', sans = '"Inter Variable", sans-serif';
  await Promise.all([document.fonts.load(`800 120px ${display}`), document.fonts.load(`700 40px ${sans}`)]).catch(() => {});
  g.fillStyle = '#FFD43B'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(W - 120, 140, 380, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(80, 1300, 200, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#141310';
  g.font = `800 36px ${sans}`; (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '6px'; g.fillText(`BANANA WRAPPED · ${year}`, 90, 170);
  (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-6px';
  g.font = `800 168px ${display}`; g.fillText(w.headline[0], 84, 420); g.fillText(w.headline[1], 84, 580);
  g.font = `600 40px ${sans}`; g.globalAlpha = 0.7; g.fillText('since I started', 90, 650); g.globalAlpha = 1;
  (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  let y = 720;
  for (const s of w.stats) {
    g.fillStyle = '#141310'; g.beginPath(); g.roundRect(84, y, W - 168, 150, 56); g.fill();
    g.fillStyle = 'rgba(246,244,238,.6)'; g.font = `600 38px ${sans}`; g.fillText(s.label, 130, y + 90);
    g.fillStyle = '#F6F4EE'; g.font = `800 50px ${display}`; const tw = g.measureText(s.value).width; g.fillText(s.value, W - 130 - tw, y + 94);
    y += 180;
  }
  g.fillStyle = '#141310'; g.font = `800 34px ${sans}`; g.fillText('MY MONEY PERSONALITY', 90, y + 90);
  g.font = `800 104px ${display}`; g.fillText(w.personality, 84, y + 210);
  g.font = `600 42px ${sans}`; g.globalAlpha = 0.75; g.fillText(w.vibe, 90, y + 290); g.globalAlpha = 1;
  g.font = `800 44px ${display}`; g.fillText('🍌 banana · call your money', 90, H - 110);
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
}

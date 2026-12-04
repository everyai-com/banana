import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, BellRing, Brain, Check, EyeOff, FileLock2, Languages, LineChart, Lock, MessageCircle, Phone, PhoneOff, ScrollText, ShieldCheck, Target, Trash2, Wallet } from 'lucide-react';
import { Api } from '../api';
import { Logo } from '../brand';
import { ThemeSwitch } from '../ThemeSwitch';
import { Eyebrow, LinkButton, cx } from '../ui';

/** Public landing page with request-access. Shown to signed-out visitors on any route other than #/login and #/signup. */
export function Landing() {
  return (
    <div className="min-h-dvh bg-paper">
      <Nav />
      <Hero />
      <Languages3 />
      <Story />
      <Bento />
      <Trust />
      <Faq />
      <FinalCta />
      <Footer />
    </div>
  );
}

function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => { const f = () => setSolid(scrollY > 24); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  return (
    <header className={cx('fixed top-0 inset-x-0 z-30 transition-colors duration-300 pt-[env(safe-area-inset-top)]', solid ? 'bg-hero/85 backdrop-blur-xl border-b border-white/5' : 'bg-transparent')}>
      <div className="max-w-[1160px] mx-auto px-5 sm:px-8 h-16 flex items-center gap-6 text-white">
        <a href="#" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex items-center gap-2.5 font-semibold text-lg tracking-[-0.02em]"><Logo size={32} />Banana</a>
        <nav className="hidden md:flex items-center gap-6 text-sm text-white/65 ml-4">
          <a href="#how" onClick={jump('how')} className="hover:text-white transition">How it works</a>
          <a href="#trust" onClick={jump('trust')} className="hover:text-white transition">Trust & safety</a>
          <a href="#faq" onClick={jump('faq')} className="hover:text-white transition">FAQ</a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:block text-white/70 [&_button]:text-white/70 [&_button:hover]:bg-white/10 [&_button:hover]:text-white"><ThemeSwitch compact /></span>
          <a href="#/login" className="press text-sm font-medium text-white/80 hover:text-white px-3 h-9 grid place-items-center rounded-full">Sign in</a>
          <LinkButton variant="banana" href="#access" onClick={jump('access')} className="h-9 rounded-full px-4">Request access</LinkButton>
        </div>
      </div>
    </header>
  );
}

/** In-page anchors without touching the hash router. */
const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

function Hero() {
  return (
    <section className="grain relative overflow-hidden bg-hero text-white pt-28 sm:pt-36 pb-20 sm:pb-28">
      <div aria-hidden className="absolute -top-40 left-1/2 -translate-x-1/2 h-[640px] w-[900px] rounded-full bg-[radial-gradient(closest-side,rgba(255,210,63,.22),rgba(255,210,63,0))]" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      <div className="relative max-w-[1160px] mx-auto px-5 sm:px-8 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1.1fr_1fr] gap-14 lg:gap-10 items-center">
        <div className="stagger">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 pl-1.5 pr-3 h-8 text-xs text-white/75">
            <span className="rounded-full bg-banana text-[#1A1813] px-2 h-5 grid place-items-center font-semibold text-2xs">INVITE ONLY</span>Made in India, for Indian investors
          </p>
          <h1 className="mt-6 text-[52px] leading-[0.98] sm:text-[76px] sm:leading-[0.95] font-semibold tracking-[-0.045em]">
            Call your<br /><span className="font-serif italic font-normal tracking-[-0.02em] text-banana">money.</span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-white/65 max-w-[34ch] leading-relaxed">
            Banana is a money companion you can actually talk to. It knows your funds, stocks and goals, and explains them in Hindi, English or Hinglish.
          </p>
          <div className="mt-8 max-w-[440px]"><AccessForm dark /></div>
          <p className="mt-4 text-xs text-white/40">No PAN, Aadhaar or bank logins, ever</p>
        </div>
        <PhoneCall />
      </div>
    </section>
  );
}

/** The phone mockup: a live call with a moving waveform and a Hinglish transcript. */
function PhoneCall() {
  const [n, setN] = useState(0);
  useEffect(() => { const id = setInterval(() => setN((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const t = 134 + n, lines = Math.min(3, 1 + Math.floor(n / 2));
  return (
    <div className="relative mx-auto w-full max-w-[340px] animate-pop [animation-delay:200ms]">
      <div aria-hidden className="absolute -inset-10 rounded-[64px] bg-[radial-gradient(closest-side,rgba(255,210,63,.18),transparent)]" />
      <div className="relative rounded-[46px] p-[10px] bg-gradient-to-b from-[#3A352A] to-[#1E1B14] shadow-[0_40px_80px_-20px_rgba(0,0,0,.8),inset_0_1px_0_rgba(255,255,255,.12)]">
        <div className="rounded-[38px] overflow-hidden bg-[#0F0E0A] ring-1 ring-white/5">
          <div className="flex justify-center pt-3"><span className="h-6 w-24 rounded-full bg-black" /></div>
          <div className="px-6 pt-6 pb-7 text-center">
            <div className="mx-auto relative h-20 w-20">
              <span className="absolute inset-0 rounded-full bg-banana/25 animate-ping [animation-duration:2.2s]" />
              <span className="relative grid place-items-center h-20 w-20 rounded-full bg-banana shadow-[0_0_40px_rgba(255,210,63,.45)]"><img src="/banana.svg" alt="" className="h-11 w-11 -rotate-[8deg]" /></span>
            </div>
            <p className="mt-4 font-semibold text-lg">Banana</p>
            <p className="num text-sm text-white/50">{String(Math.floor(t / 60)).padStart(2, '0')}:{String(t % 60).padStart(2, '0')} · on call</p>
            <Wave />
          </div>
          <div className="px-4 pb-4 space-y-2 min-h-[212px]">
            <Bubble me show={lines >= 1}>Market gir raha hai. Should I pause my SIPs?</Bubble>
            <Bubble show={lines >= 2}>Your flat goal is 4 years out and your SIPs are ₹40,000 a month. Pausing for 6 months would leave about ₹2.4 L of the plan unfunded.</Bubble>
            <Bubble show={lines >= 3}>Want me to show what that does to your target date?</Bubble>
          </div>
          <div className="flex justify-center gap-5 pb-7">
            <span className="grid place-items-center h-12 w-12 rounded-full bg-white/10"><MessageCircle size={20} /></span>
            <span className="grid place-items-center h-12 w-12 rounded-full bg-[#E5483B]"><PhoneOff size={20} /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Wave() {
  return (
    <div aria-hidden className="mt-5 flex items-center justify-center gap-[3px] h-8">
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className="w-[3px] rounded-full bg-banana/80 origin-center"
          style={{ height: `${30 + 70 * Math.abs(Math.sin(i * 0.7))}%`, animation: `wave 1.1s ease-in-out ${(i % 7) * 0.09}s infinite alternate` }} />
      ))}
      <style>{'@keyframes wave{from{transform:scaleY(.25)}to{transform:scaleY(1)}}'}</style>
    </div>
  );
}

const Bubble = ({ me, show, children }: { me?: boolean; show: boolean; children: ReactNode }) => (
  <p className={cx('text-[13px] leading-snug rounded-2xl px-3.5 py-2.5 max-w-[88%] transition-all duration-500 ease-[var(--ease-out)]',
    me ? 'ml-auto bg-white/10 rounded-br-md' : 'bg-banana/15 text-[#FFE9A3] rounded-bl-md', show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2')}>{children}</p>
);

function Languages3() {
  const items = ['“Mera portfolio theek hai?”', '“How far is my flat goal?”', '“Tell me if Infosys drops below ₹1,500”', '“SIP badhana chahiye?”', '“What did we talk about last week?”', '“Is this tip on WhatsApp a scam?”'];
  return (
    <div className="border-b border-line overflow-hidden py-5 bg-card" aria-label="Things people ask Banana">
      <div className="flex gap-10 w-max animate-[marquee_38s_linear_infinite] hover:[animation-play-state:paused] text-ink-2 text-[15px] whitespace-nowrap">
        {[...items, ...items].map((s, i) => <span key={i} className="flex items-center gap-10">{s}<span className="text-banana-deep">✦</span></span>)}
      </div>
      <style>{'@keyframes marquee{to{transform:translateX(-50%)}}'}</style>
    </div>
  );
}

function Section({ id, eyebrow, title, sub, children, className = '' }: { id?: string; eyebrow: string; title: ReactNode; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cx('scroll-mt-16 py-20 sm:py-28', className)}>
      <div className="max-w-[1160px] mx-auto px-5 sm:px-8">
        <Eyebrow className="text-banana-deep">{eyebrow}</Eyebrow>
        <h2 className="mt-3 text-[34px] leading-[1.05] sm:text-[48px] font-semibold tracking-[-0.04em] max-w-[18ch]">{title}</h2>
        {sub && <p className="mt-4 text-lg text-ink-2 max-w-[52ch]">{sub}</p>}
        <div className="mt-12">{children}</div>
      </div>
    </section>
  );
}

function Story() {
  const steps = [
    { Icon: Wallet, title: 'Tell it what you own', body: 'Say it on a call, or import your CAS statement. Mutual funds, stocks, FDs, PPF, gold: one picture of your money.',
      art: <div className="space-y-2">{[['UTI Nifty 50 Index', '+18.3%', 'gain'], ['HDFC Bank', '+14.1%', 'gain'], ['SBI FD 7.1%', '+7.1%', 'gain']].map(([n, p]) => (
        <div key={n} className="flex items-center justify-between rounded-xl bg-card ring-1 ring-line px-3 h-10 text-sm"><span>{n}</span><span className="num text-gain font-semibold">{p}</span></div>))}</div> },
    { Icon: Phone, title: 'Call it, any time', body: 'Ask the question you would ask a friend who knows money. Banana answers with your numbers, not generic tips.',
      art: <div className="space-y-2 text-sm"><p className="ml-auto w-fit rounded-2xl rounded-br-md bg-ink text-paper px-3 py-2">Am I on track for Goa in March?</p>
        <p className="w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-banana-soft px-3 py-2">You have ₹62,000 of ₹80,000. ₹6,000 a month gets you there.</p></div> },
    { Icon: BellRing, title: 'It remembers and watches', body: 'Goals, preferences and life events stay with it. It nudges you on WhatsApp when a price, a SIP date or a goal needs you.',
      art: <div className="space-y-2">{[['📈', 'Infosys below ₹1,500', 'Watching'], ['🗓️', 'SIP due on the 5th', 'Tomorrow']].map(([i, t, s]) => (
        <div key={t} className="flex items-center gap-3 rounded-xl bg-card ring-1 ring-line px-3 h-11 text-sm"><span>{i}</span><span className="flex-1 truncate">{t}</span><span className="text-xs text-ink-3">{s}</span></div>))}</div> },
  ];
  return (
    <Section id="how" eyebrow="How it works" title={<>Your money, <span className="font-serif italic font-normal">on the phone.</span></>}
      sub="No dashboards to learn and no jargon. You pick up the phone, and Banana already knows the context.">
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map(({ Icon, title, body, art }, i) => (
          <li key={title} className="group rounded-[var(--radius-card)] bg-sunken/70 ring-1 ring-line p-6 flex flex-col transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)] duration-300">
            <div className="flex items-center gap-3"><span className="grid place-items-center h-10 w-10 rounded-xl bg-card ring-1 ring-line"><Icon size={18} /></span><span className="num text-sm text-ink-3">0{i + 1}</span></div>
            <h3 className="mt-5 text-xl font-semibold tracking-[-0.02em]">{title}</h3>
            <p className="mt-2 text-ink-2 text-[15px] leading-relaxed flex-1">{body}</p>
            <div className="mt-6 pointer-events-none">{art}</div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Bento() {
  return (
    <section className="pb-20 sm:pb-28">
      <div className="max-w-[1160px] mx-auto px-5 sm:px-8 grid gap-4 md:grid-cols-6">
        <Tile className="md:col-span-4" Icon={LineChart} title="Knows your numbers" body="Answers come from your portfolio and live market data. A chat reply that states a figure no source returned is caught before you see it.">
          <div className="flex items-end gap-1.5 h-24 mt-6" aria-hidden>
            {[38, 52, 44, 61, 58, 72, 66, 80, 77, 92, 86, 100].map((h, i) => (
              <span key={i} className="flex-1 rounded-t-[4px] bg-banana/80 origin-bottom" style={{ height: `${h}%`, animation: `var(--animate-rise)`, animationDelay: `${i * 40}ms` }} />))}
          </div>
        </Tile>
        <Tile className="md:col-span-2" Icon={Languages} title="Speaks like you do" body="Hindi, English or Hinglish, switching mid-sentence the way you do.">
          <p className="mt-6 text-3xl font-serif italic text-banana-deep">“Thoda samjhao”</p>
        </Tile>
        <Tile className="md:col-span-2" Icon={Target} title="Goals with a plan" body="A house, a wedding, retirement. See what each needs a month, with no rosy return assumptions." />
        <Tile className="md:col-span-2" Icon={MessageCircle} title="Call, chat or WhatsApp" body="Same Banana, same memory, on whichever channel is closest." />
        <Tile className="md:col-span-2" Icon={Brain} title="Memory you control" body="See everything it remembers about you. Forget any of it with one tap." />
      </div>
    </section>
  );
}

const Tile = ({ Icon, title, body, children, className = '' }: { Icon: typeof Lock; title: string; body: string; children?: ReactNode; className?: string }) => (
  <div className={cx('rounded-[var(--radius-card)] bg-card ring-1 ring-line shadow-[var(--shadow-card)] p-6 sm:p-7 overflow-hidden', className)}>
    <Icon size={20} className="text-ink-2" />
    <h3 className="mt-4 text-lg font-semibold tracking-[-0.02em]">{title}</h3>
    <p className="mt-1.5 text-ink-2 text-[15px] leading-relaxed max-w-[48ch]">{body}</p>
    {children}
  </div>
);

function Trust() {
  const items = [
    { Icon: EyeOff, title: 'Never asks for your identifiers', body: 'No PAN, Aadhaar, bank or card numbers, OTPs or passwords. If one slips into a chat, Banana refuses to store it and redacts it from transcripts.' },
    { Icon: Lock, title: 'A Vault, encrypted', body: 'Nominee details and policy numbers are sealed with AES-256-GCM. Opening an item is written to your activity log.' },
    { Icon: Wallet, title: 'Can’t move your money', body: 'Banana reads your holdings. It cannot place orders, withdraw or transfer, and imports are read-only.' },
    { Icon: ShieldCheck, title: 'Education, never tips', body: 'No buy or sell calls and no promised returns. Chat replies are checked for unsourced figures, scam stocks and look-alike tickers before you see it.' },
    { Icon: ScrollText, title: 'Consent you can read', body: 'Recording, memory and WhatsApp are separate switches. Every change lands in an append-only consent history.' },
    { Icon: Trash2, title: 'Leave any time', body: 'Delete your account and every piece of personal data goes with it, in one step.' },
  ];
  return (
    <section id="trust" className="scroll-mt-16 grain bg-hero text-white py-20 sm:py-28 relative overflow-hidden">
      <div aria-hidden className="absolute -right-40 top-10 h-[480px] w-[480px] rounded-full bg-[radial-gradient(closest-side,rgba(255,210,63,.12),transparent)]" />
      <div className="relative max-w-[1160px] mx-auto px-5 sm:px-8">
        <div className="grid lg:grid-cols-[1fr_1.4fr] gap-12">
          <div>
            <Eyebrow className="text-banana">Trust & safety</Eyebrow>
            <h2 className="mt-3 text-[34px] leading-[1.05] sm:text-[48px] font-semibold tracking-[-0.04em]">Built to be trusted with <span className="font-serif italic font-normal text-banana">money talk.</span></h2>
            <p className="mt-4 text-lg text-white/60 max-w-[40ch]">The rules are written into the product, not a policy page. Banana is an educational companion, not a SEBI-registered investment adviser.</p>
            <div className="mt-8 inline-flex items-center gap-3 rounded-2xl bg-white/5 ring-1 ring-white/10 px-4 py-3 text-sm text-white/75"><FileLock2 size={18} className="text-banana" />Every agent read and every write is audit-logged.</div>
          </div>
          <ul className="grid sm:grid-cols-2 gap-px rounded-[var(--radius-card)] overflow-hidden bg-white/10 ring-1 ring-white/10">
            {items.map(({ Icon, title, body }) => (
              <li key={title} className="bg-hero p-6">
                <Icon size={20} className="text-banana" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-white/55 leading-relaxed">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const qs = [
    ['Is Banana an investment adviser?', 'No. Banana explains your own portfolio and the trade-offs of a decision so you can make it. It does not tell you what to buy or sell and is not SEBI-registered investment advice.'],
    ['Do I need to link my bank or broker?', 'No. Tell Banana what you hold, or import a CAS statement. It never asks for logins, and it cannot move money.'],
    ['Which languages does it speak?', 'Hindi, English and Hinglish today, on voice and in chat.'],
    ['Who can read my calls?', 'You can. Transcripts are kept only if you allow recording, identifiers are redacted, and you can switch recording off or delete everything.'],
  ];
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions, answered.">
      <div className="divide-y divide-line border-y border-line max-w-[820px]">
        {qs.map(([q, a]) => (
          <details key={q} className="group py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium [&::-webkit-details-marker]:hidden">
              {q}<span className="grid place-items-center h-8 w-8 shrink-0 rounded-full bg-sunken text-ink-2 transition-transform duration-300 group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 text-ink-2 leading-relaxed max-w-[64ch] animate-fade">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

function FinalCta() {
  return (
    <section id="access" className="scroll-mt-16 px-5 sm:px-8 pb-20 sm:pb-28">
      <div className="grain relative overflow-hidden max-w-[1160px] mx-auto rounded-[32px] bg-banana text-[#1A1813] px-6 py-14 sm:px-14 sm:py-20">
        <img src="/banana.svg" alt="" aria-hidden className="absolute -right-10 -bottom-16 h-72 w-72 rotate-12 opacity-90 sm:h-96 sm:w-96" />
        <div className="relative max-w-[520px]">
          <h2 className="text-[34px] leading-[1.05] sm:text-[52px] font-semibold tracking-[-0.04em]">Get your invite.</h2>
          <p className="mt-3 text-lg text-[#1A1813]/70">We're letting people in a few at a time. Leave your email and we'll send yours when it's ready.</p>
          <div className="mt-8"><AccessForm /></div>
        </div>
      </div>
    </section>
  );
}

/** Request access: POST /v1/waitlist. */
function AccessForm({ dark = false }: { dark?: boolean }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [err, setErr] = useState('');
  if (state === 'done') return (
    <div role="status" className={cx('flex items-center gap-3 rounded-2xl px-4 h-14 animate-pop', dark ? 'bg-white/10 ring-1 ring-white/15' : 'bg-[#1A1813] text-white')}>
      <span className="grid place-items-center h-7 w-7 rounded-full bg-gain text-white"><Check size={16} strokeWidth={3} /></span>
      <span className="text-[15px]">You're on the list. We'll email <b className="font-semibold">{email}</b>.</span>
    </div>
  );
  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault(); setState('busy'); setErr('');
      try { await Api.joinWaitlist({ email, source: 'landing' }); setState('done'); }
      catch (e) { setErr((e as Error).message || 'Something went wrong. Try again?'); setState('error'); }
    }}>
      <div className={cx('flex gap-1.5 rounded-2xl p-1.5 transition focus-within:ring-4',
        dark ? 'bg-white/[.07] ring-1 ring-white/15 focus-within:ring-banana/30' : 'bg-white ring-1 ring-black/10 shadow-[0_8px_24px_-12px_rgba(0,0,0,.3)] focus-within:ring-[#1A1813]/15')}>
        <label className="sr-only" htmlFor={dark ? 'email-hero' : 'email-cta'}>Email</label>
        <input id={dark ? 'email-hero' : 'email-cta'} type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
          className={cx('w-0 min-w-0 flex-1 bg-transparent px-3 text-base outline-none', dark ? 'text-white placeholder:text-white/35' : 'text-[#1A1813] placeholder:text-[#1A1813]/40')} />
        <button disabled={state === 'busy'} className={cx('press shrink-0 inline-flex items-center gap-1.5 rounded-xl h-11 px-4 text-sm font-semibold disabled:opacity-60',
          dark ? 'bg-banana text-[#1A1813] hover:brightness-105' : 'bg-[#1A1813] text-white hover:opacity-90')}>
          {state === 'busy' ? 'Sending…' : <>Request access <ArrowRight size={16} /></>}
        </button>
      </div>
      {state === 'error' && <p role="alert" className={cx('text-sm px-1', dark ? 'text-[#FF9C93]' : 'text-[#9B1C12]')}>{err}</p>}
    </form>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="max-w-[1160px] mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row gap-6 sm:items-center justify-between text-sm text-ink-3">
        <div className="flex items-center gap-2.5 text-ink font-semibold"><Logo size={28} />Banana</div>
        <p className="max-w-[60ch]">Banana provides financial education, not SEBI-registered investment advice. Investments are subject to market risks.</p>
        <p>© {new Date().getFullYear()} Banana</p>
      </div>
    </footer>
  );
}

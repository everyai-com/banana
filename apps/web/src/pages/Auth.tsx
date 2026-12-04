import { useState } from 'react';
import { EyeOff, Lock, Wallet } from 'lucide-react';
import { Api } from '../api';
import { Logo } from '../brand';
import { Button, ErrorNote, Field, Toggle, cx } from '../ui';

const OPTIONAL = [
  { id: 'call_recording', title: 'Record my calls', body: 'Banana keeps a transcript so you can read back what was said. Identifiers are redacted.' },
  { id: 'memory', title: 'Remember what I tell it', body: 'Goals, preferences and life events, so you never repeat yourself. You can forget any fact.' },
  { id: 'whatsapp_messages', title: 'WhatsApp nudges', body: 'Alerts and SIP reminders on WhatsApp.' },
];

export function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>(location.hash.includes('signup') ? 'signup' : 'login');
  return (
    <div className="min-h-dvh grid lg:grid-cols-[1.05fr_1fr]">
      <section className="grain hidden lg:flex flex-col justify-between bg-hero text-white p-12 relative overflow-hidden">
        <a href="#" className="relative z-[1] flex items-center gap-2.5 w-fit"><Logo size={40} /><span className="font-semibold text-xl tracking-[-0.02em]">Banana</span></a>
        <div aria-hidden className="absolute -right-32 -bottom-32 h-[520px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(255,210,63,.25),transparent)]" />
        <img src="/banana.svg" alt="" aria-hidden className="absolute right-12 bottom-24 h-56 w-56 -rotate-12 opacity-95 drop-shadow-[0_30px_40px_rgba(0,0,0,.5)]" />
        <div className="relative z-[1] max-w-md">
          <h1 className="text-[56px] leading-[0.98] font-semibold tracking-[-0.045em]">Money advice that <span className="font-serif italic font-normal tracking-[-0.02em] text-banana">talks back.</span></h1>
          <p className="text-white/60 mt-5 text-lg leading-relaxed">Call, chat or WhatsApp. Banana knows your portfolio and your goals, and explains them in the language you think in.</p>
        </div>
        <ul className="relative z-[1] flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/55">
          <li className="flex items-center gap-2"><Lock size={15} className="text-banana" />Vault encrypted</li>
          <li className="flex items-center gap-2"><EyeOff size={15} className="text-banana" />No PAN or Aadhaar, ever</li>
          <li className="flex items-center gap-2"><Wallet size={15} className="text-banana" />Can't move your money</li>
        </ul>
      </section>
      <section className="grid place-items-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <div className="w-full max-w-[400px] animate-rise">
          <a href="#" className="lg:hidden flex flex-col items-center mb-10"><Logo size={64} /><p className="font-semibold text-xl mt-3 tracking-[-0.02em]">Banana</p></a>
          {mode === 'login' ? <Login onDone={onDone} /> : <Signup onDone={onDone} />}
          <p className="text-sm text-ink-2 text-center mt-6">
            {mode === 'login' ? 'New to Banana? ' : 'Have an account? '}
            <button className="font-semibold text-ink underline underline-offset-4 decoration-banana decoration-2 hover:decoration-ink transition" onClick={() => { const m = mode === 'login' ? 'signup' : 'login'; history.replaceState(null, '', `#/${m}`); setMode(m); }}>
              {mode === 'login' ? 'Create an account' : 'Sign in'}</button>
          </p>
        </div>
      </section>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr('');
      try { await Api.login(email, password); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
    }}>
      <div className="mb-6"><h2 className="text-3xl display">Welcome back</h2><p className="text-ink-2 text-sm mt-1">Sign in to see your money.</p></div>
      <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <ErrorNote msg={err} />
      <Button className="w-full h-12" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}

function Signup({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [terms, setTerms] = useState(false);
  const [opt, setOpt] = useState<Record<string, boolean>>({ call_recording: true, memory: true, whatsapp_messages: false });
  const [risk, setRisk] = useState('moderate');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const steps = ['Account', 'Consent', 'About you'];

  async function create() {
    setBusy(true); setErr('');
    try {
      await Api.signup(f);
      await Promise.all(Object.entries(opt).map(([p, g]) => Api.setConsent(p, g)));
      setStep(2);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <ol className="flex gap-2 mb-8">
        {steps.map((s, i) => (
          <li key={s} className="flex-1"><div className={cx('h-1 rounded-full transition-colors duration-500', i <= step ? 'bg-ink' : 'bg-line')} />
            <p className={cx('text-xs mt-2', i === step ? 'text-ink font-medium' : 'text-ink-3')}>{i + 1}. {s}</p></li>
        ))}
      </ol>
      {step === 0 && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setStep(1); }}>
          <h2 className="text-3xl display mb-4">Create your account</h2>
          <Field label="Your name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Field label="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Field label="Password" type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} hint="At least 8 characters" />
          <Button className="w-full h-12">Continue</Button>
        </form>
      )}
      {step === 1 && (
        <div className="space-y-4">
          <div><h2 className="text-3xl display">You're in control</h2><p className="text-ink-2 text-sm mt-1">Choose what Banana may do. Change any of this later in Settings.</p></div>
          <div className="rounded-2xl border border-line bg-card divide-y divide-line">
            {OPTIONAL.map((o) => (
              <div key={o.id} className="flex gap-4 p-4"><div className="flex-1"><p className="text-sm font-medium">{o.title}</p><p className="text-xs text-ink-3 mt-0.5">{o.body}</p></div>
                <Toggle label={o.title} on={opt[o.id]} onChange={(v) => setOpt({ ...opt, [o.id]: v })} /></div>
            ))}
          </div>
          <label className="flex items-start gap-3 text-sm text-ink-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            <span>I agree to the <a className="underline" href="#">Terms</a> and <a className="underline" href="#">Privacy policy</a>. Banana gives education, not SEBI-registered investment advice.</span></label>
          <ErrorNote msg={err} />
          <div className="flex gap-2"><Button variant="outline" onClick={() => setStep(0)}>Back</Button><Button className="flex-1" disabled={!terms || busy} onClick={create}>{busy ? 'Creating…' : 'Agree and continue'}</Button></div>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-4">
          <div><h2 className="text-3xl display">How do you feel about risk?</h2><p className="text-ink-2 text-sm mt-1">This shapes how Banana talks about ups and downs.</p></div>
          {[['conservative', '🛡️', 'Keep it safe', 'A dip would keep me up at night'], ['moderate', '⚖️', 'Balanced', 'Some ups and downs are fine'], ['aggressive', '🚀', 'Growth first', 'I can ride out big swings']].map(([id, icon, t, s]) => (
            <button key={id} onClick={() => setRisk(id)} className={cx('press w-full text-left flex items-center gap-4 rounded-2xl border p-4', risk === id ? 'border-ink bg-banana-soft' : 'border-line bg-card hover:border-ink-3')}>
              <span className="text-2xl">{icon}</span><span><span className="block text-sm font-medium">{t}</span><span className="block text-xs text-ink-3">{s}</span></span>
            </button>
          ))}
          <Button className="w-full h-12" onClick={async () => { await Api.updateProfile({ risk_profile: risk }).catch(() => {}); onDone(); }}>Go to my dashboard</Button>
        </div>
      )}
    </div>
  );
}

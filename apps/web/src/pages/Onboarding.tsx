import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Api, type Me } from '../api';
import { go } from '../App';
import { Confetti } from '../fun';
import { haptic } from '../haptics';
import { cx } from '../ui';
import { useVoice } from '../voice/VoiceProvider';

type Msg = { from: 'bot' | 'me'; text: ReactNode };
type Choice = { label: string; value: string };
type Step = { key: string; say: (a: Answers, me: Me) => ReactNode[]; choices: (a: Answers) => Choice[] };
type Answers = Record<string, string>;

const GOALS: Record<string, { name: string; category: string; amounts: [string, number][] }> = {
  travel: { name: 'Goa trip', category: 'travel', amounts: [['₹30k', 30000], ['₹50k', 50000], ['₹1L', 100000]] },
  emergency: { name: 'Emergency fund', category: 'emergency', amounts: [['₹1L', 100000], ['₹3L', 300000], ['₹6L', 600000]] },
  house: { name: 'Apna ghar', category: 'house', amounts: [['₹10L', 1000000], ['₹25L', 2500000], ['₹50L', 5000000]] },
  phone: { name: 'New phone', category: 'other', amounts: [['₹40k', 40000], ['₹80k', 80000], ['₹1.5L', 150000]] },
  retire: { name: 'Retire early', category: 'retirement', amounts: [['₹1 Cr', 10000000], ['₹3 Cr', 30000000], ['₹5 Cr', 50000000]] },
};
const WHEN: [string, number][] = [['6 months', 6], ['1 year', 12], ['3 years', 36], ['10 years', 120]];

const STEPS: Step[] = [
  { key: 'risk',
    say: (_, me) => [<>Arre {me.name.split(' ')[0]}! Main Banana 🍌 Your money buddy, minus the boring bank vibes.</>, 'Quick vibe check: market 20% gir jaaye, toh tum kya karoge?'],
    choices: () => [{ label: 'Sab bech dunga 😰', value: 'conservative' }, { label: 'Kuch nahi, chill 😌', value: 'moderate' }, { label: 'Aur khareed lunga 😎', value: 'aggressive' }] },
  { key: 'goal',
    say: (a) => [{ conservative: <>Safety first. Respect. Noted: <b>keep it safe</b> 🛡️</>, moderate: <>Balanced king/queen energy. Noted: <b>balanced</b> ⚖️</>, aggressive: <>Risk-taker energy! Noted: <b>growth first</b> 🚀</> }[a.risk], 'Ab batao, abhi kis cheez ke liye save kar rahe ho?'],
    choices: () => [{ label: '✈️ Goa trip', value: 'travel' }, { label: '🛟 Emergency fund', value: 'emergency' }, { label: '🏠 Apna ghar', value: 'house' }, { label: '📱 New phone', value: 'phone' }, { label: '🌴 Retire early', value: 'retire' }, { label: 'Abhi kuch nahi', value: 'none' }] },
  { key: 'amount',
    say: (a) => a.goal === 'none' ? [] : [`${GOALS[a.goal].name}, nice. Roughly kitna chahiye?`],
    choices: (a) => a.goal === 'none' ? [] : GOALS[a.goal].amounts.map(([label, v]) => ({ label, value: String(v) })) },
  { key: 'when',
    say: (a) => a.goal === 'none' ? [] : ['Aur kab tak?'],
    choices: (a) => a.goal === 'none' ? [] : WHEN.map(([label, v]) => ({ label, value: String(v) })) },
  { key: 'bring',
    say: (a) => [a.goal === 'none' ? 'No stress, goals can wait. 😌' : <>Done! <b>{GOALS[a.goal].name}</b> is on your goals board 🎯</>, 'Last one: what do you invest in already? Banana can read it all for you.'],
    choices: () => [{ label: '📄 Upload my CAS', value: 'cas' }, { label: '📞 Tell Banana on a call', value: 'call' }, { label: 'Baad mein', value: 'later' }] },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));

/** Conversational onboarding: Banana asks, you tap a reply. Saves your risk profile and first goal. */
export function Onboarding({ me }: { me: Me }) {
  const v = useVoice();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [step, setStep] = useState(0);
  const [typing, setTyping] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [done, setDone] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const ran = useRef(-1);

  // Banana "types" each line of the current step.
  useEffect(() => {
    if (ran.current === step || step >= STEPS.length) return;
    ran.current = step;
    const lines = STEPS[step].say(answers, me);
    if (!lines.length) { setStep((s) => s + 1); return; }
    (async () => {
      for (const l of lines) { setTyping(true); await wait(650 + Math.min(900, String(l).length * 8)); setTyping(false); setMsgs((m) => [...m, { from: 'bot', text: l }]); await wait(150); }
    })();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, typing]);

  async function pick(c: Choice) {
    haptic.tap();
    const key = STEPS[step].key, a = { ...answers, [key]: c.value };
    setAnswers(a); setMsgs((m) => [...m, { from: 'me', text: c.label }]);
    if (key === 'risk') Api.updateProfile({ risk_profile: c.value }).catch(() => {});
    if (key === 'when' && a.goal !== 'none') {
      const g = GOALS[a.goal], d = new Date(); d.setMonth(d.getMonth() + Number(c.value));
      Api.addGoal({ name: g.name, category: g.category, target_paise: Number(a.amount) * 100, target_date: d.toISOString().slice(0, 10) }).then(() => haptic.success()).catch(() => {});
    }
    if (key === 'bring') {
      localStorage.setItem('banana.onboarded', '1');
      setDone(true); haptic.success();
      await wait(1400);
      if (c.value === 'cas') go('overview'); else { go('home'); if (c.value === 'call') v.start('Main apne investments batana chahta hoon. Ek ek karke poochho.'); }
      return;
    }
    setStep((s) => s + 1);
  }

  const visible = step < STEPS.length && !typing && msgs.length > 0 && msgs[msgs.length - 1].from === 'bot' && ran.current === step;
  const choices = visible ? STEPS[step].choices(answers) : [];
  const progress = Math.min(100, ((step + (done ? 1 : 0)) / STEPS.length) * 100);

  return (
    <div className="min-h-dvh flex flex-col max-w-[560px] mx-auto">
      <header className="sticky top-0 z-10 bg-paper/85 backdrop-blur-xl flex items-center gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <div className="flex-1 h-1.5 rounded-full bg-sunken overflow-hidden" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-banana transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${Math.max(6, progress)}%` }} />
        </div>
        <span className="text-xs font-bold text-ink-3 num w-8 text-right">{Math.min(STEPS.length, step + 1)}/{STEPS.length}</span>
        <button onClick={() => { localStorage.setItem('banana.onboarded', '1'); go('home'); }} aria-label="Skip setup" className="press grid place-items-center h-9 w-9 rounded-full text-ink-3 hover:bg-sunken"><X size={18} /></button>
      </header>

      <div className="flex-1 px-5 pt-4 pb-56 space-y-2.5" aria-live="polite">
        <div className="flex items-center gap-2 mb-1"><span className="grid place-items-center h-7 w-7 rounded-full bg-banana text-sm">🍌</span><span className="text-sm font-bold text-ink-2">Banana</span></div>
        {msgs.map((m, i) => (
          <p key={i} className={cx('max-w-[80%] w-fit px-4 py-3 rounded-[20px] text-[15px] leading-snug animate-pop origin-bottom-left',
            m.from === 'bot' ? 'bg-card border border-line rounded-bl-md' : 'ml-auto bg-banana text-on-banana font-bold rounded-br-md origin-bottom-right')}>{m.text}</p>
        ))}
        {typing && <p className="w-fit px-4 py-3.5 rounded-[20px] rounded-bl-md bg-card border border-line flex gap-1" aria-label="Banana is typing">
          {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 rounded-full bg-ink-3 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}</p>}
        {done && <div className="relative grid place-items-center pt-10"><Confetti count={36} /><p className="display text-3xl animate-pop">You're in! 🎉</p></div>}
        <div ref={end} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10">
        <div className="max-w-[560px] mx-auto px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-paper via-paper to-transparent">
          {choices.length > 0 && (<>
            <p className="eyebrow text-ink-3 mb-2.5">Tap one</p>
            <div className="flex flex-wrap gap-2 stagger">
              {choices.map((c) => <button key={c.value} onClick={() => pick(c)} className="press h-11 px-4 rounded-full bg-card border border-line-strong text-[15px] font-semibold hover:border-ink">{c.label}</button>)}
            </div>
            <p className="mt-4 text-center text-sm text-ink-3">or{' '}
              <button onClick={() => v.start('Mujhe Banana set up karna hai. Mere goals aur investments ke baare mein poochho.')} className="font-semibold text-ink underline underline-offset-4 decoration-banana decoration-2">just say it out loud</button></p>
          </>)}
        </div>
      </div>
    </div>
  );
}

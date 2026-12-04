import { useEffect, useState } from 'react';
import { api, inr, session, type Conversation, type Goal, type Summary } from './api';
import { CallButton } from './CallButton';

export default function App() {
  const [authed, setAuthed] = useState(!!session.get());
  return authed ? <Home onLogout={() => { session.clear(); setAuthed(false); }} /> : <Login onDone={() => setAuthed(true)} />;
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('priya@banana.dev');
  const [password, setPassword] = useState('banana123');
  const [err, setErr] = useState('');
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <form
        className="w-full max-w-sm bg-white rounded-2xl shadow p-8 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api<{ token: string }>('/v1/auth/login', { method: 'POST', json: { email, password } });
            session.set(r.token); onDone();
          } catch (e) { setErr((e as Error).message); }
        }}
      >
        <div className="text-center"><div className="text-5xl">🍌</div><h1 className="text-2xl font-bold mt-2">Banana</h1>
          <p className="text-stone-500 text-sm">Your money companion</p></div>
        <input className="w-full border rounded-lg px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
        <input className="w-full border rounded-lg px-3 py-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
        {err && <p className="text-red-600 text-sm">{err}</p>}
        <button className="w-full bg-yellow-400 hover:bg-yellow-300 font-semibold rounded-lg py-2">Sign in</button>
      </form>
    </main>
  );
}

// Placeholder home. The full dashboard (portfolio, P&L, goals, call history, alerts) replaces this.
function Home({ onLogout }: { onLogout: () => void }) {
  const [s, setS] = useState<Summary>();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  useEffect(() => {
    api<Summary>('/v1/portfolio/summary').then(setS).catch(onLogout);
    api<{ items: Goal[] }>('/v1/goals').then((r) => setGoals(r.items));
    api<{ items: Conversation[] }>('/v1/conversations').then((r) => setConvs(r.items));
  }, []);
  return (
    <main className="max-w-3xl mx-auto p-6 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">🍌 Banana</h1>
        <button className="text-sm text-stone-500" onClick={onLogout}>Sign out</button>
      </header>
      <CallButton />
      {s && (
        <section className="grid grid-cols-3 gap-4">
          <Stat label="Current value" value={inr(s.value_paise)} />
          <Stat label="Invested" value={inr(s.invested_paise)} />
          <Stat label="P&L" value={`${inr(s.pnl_paise)} (${s.pnl_pct}%)`} tone={s.pnl_paise >= 0 ? 'text-green-700' : 'text-red-700'} />
        </section>
      )}
      <section className="bg-white rounded-2xl shadow p-5">
        <h2 className="font-semibold mb-3">Goals</h2>
        {goals.map((g) => {
          const pct = Math.min(100, Math.round((g.current_paise / g.target_paise) * 100));
          return (
            <div key={g.id} className="mb-3">
              <div className="flex justify-between text-sm"><span>{g.name}</span><span>{inr(g.current_paise)} / {inr(g.target_paise)}</span></div>
              <div className="h-2 bg-amber-100 rounded"><div className="h-2 bg-yellow-400 rounded" style={{ width: `${pct}%` }} /></div>
            </div>
          );
        })}
      </section>
      <section className="bg-white rounded-2xl shadow p-5">
        <h2 className="font-semibold mb-3">Recent calls and chats</h2>
        {convs.map((c) => (
          <p key={c.id} className="text-sm mb-2"><span className="uppercase text-xs text-stone-400 mr-2">{c.channel}</span>{c.summary ?? 'No summary yet'}</p>
        ))}
      </section>
    </main>
  );
}

function Stat({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="bg-white rounded-2xl shadow p-4">
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`text-lg font-semibold ${tone}`}>{value}</div>
    </div>
  );
}

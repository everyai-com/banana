import { useEffect, useState, type ReactNode } from 'react';
import { Api, session, type Me } from './api';
import { cx } from './ui';
import { CallButton } from './CallButton';
import { Auth } from './pages/Auth';
import { Overview } from './pages/Overview';
import { Goals } from './pages/Goals';
import { Calls } from './pages/Calls';
import { Alerts } from './pages/Alerts';
import { Apps } from './pages/Apps';
import { Settings } from './pages/Settings';
import { Admin } from './pages/Admin';

/** Tiny hash router: #/goals, #/calls/cnv_123, #/admin/waitlist … */
export function useRoute() {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'overview').split('/');
  const [r, setR] = useState(read);
  useEffect(() => { const f = () => setR(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export const go = (path: string) => { location.hash = `/${path}`; };

const NAV = [
  { id: 'overview', label: 'Portfolio', icon: '◐' },
  { id: 'goals', label: 'Goals', icon: '◎' },
  { id: 'calls', label: 'Calls', icon: '☏' },
  { id: 'alerts', label: 'Alerts', icon: '◔' },
  { id: 'apps', label: 'Connected apps', icon: '⧉' },
  { id: 'settings', label: 'Vault & settings', icon: '⚙' },
];

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(session.get() ? undefined : null);
  useEffect(() => { if (me === undefined) Api.me().then(setMe).catch(() => { session.clear(); setMe(null); }); }, [me]);
  if (me === undefined) return <div className="min-h-screen grid place-items-center text-4xl animate-pulse">🍌</div>;
  if (!me) return <Auth onDone={() => setMe(undefined)} />;
  return <Shell me={me} onLogout={async () => { await Api.logout().catch(() => {}); session.clear(); setMe(null); }} />;
}

function Shell({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [page, ...rest] = useRoute();
  const nav = me.role === 'admin' ? [...NAV, { id: 'admin', label: 'Admin', icon: '⌘' }] : NAV;
  const body: Record<string, ReactNode> = {
    overview: <Overview me={me} />, goals: <Goals />, calls: <Calls id={rest[0]} />, alerts: <Alerts />, apps: <Apps />,
    settings: <Settings me={me} onLogout={onLogout} />, admin: me.role === 'admin' ? <Admin tab={rest[0]} id={rest[1]} /> : null,
  };
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden lg:flex flex-col sticky top-0 h-screen border-r border-line px-4 py-6">
        <a href="#/overview" className="flex items-center gap-2.5 px-2 mb-8">
          <span className="grid place-items-center h-9 w-9 rounded-xl bg-banana text-xl">🍌</span>
          <span className="font-semibold text-lg tracking-tight">Banana</span>
        </a>
        <nav className="space-y-0.5">
          {nav.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={cx('flex items-center gap-3 rounded-xl px-3 h-10 text-sm transition',
              page === n.id ? 'bg-ink text-white font-medium' : 'text-ink-2 hover:bg-card')}>
              <span className={cx('w-4 text-center', page === n.id ? 'text-banana' : 'text-ink-3')}>{n.icon}</span>{n.label}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-2xl bg-banana-soft p-4"><CallButton /></div>
          <div className="flex items-center gap-3 px-2">
            <span className="grid place-items-center h-8 w-8 rounded-full bg-ink text-white text-xs font-semibold">{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
            <div className="min-w-0"><p className="text-sm font-medium truncate">{me.name}</p><p className="text-xs text-ink-3 truncate">{me.email}</p></div>
          </div>
        </div>
      </aside>
      <header className="lg:hidden sticky top-0 z-10 flex items-center justify-between bg-paper/90 backdrop-blur border-b border-line px-4 h-14">
        <span className="flex items-center gap-2 font-semibold"><span className="grid place-items-center h-8 w-8 rounded-lg bg-banana">🍌</span>Banana</span>
        <a href="#/calls" className="rounded-full bg-ink text-white text-sm font-medium h-9 px-4 grid place-items-center">📞 Talk</a>
      </header>
      <main className="px-4 sm:px-8 py-6 sm:py-10 pb-28 lg:pb-10 max-w-[1200px] w-full">{body[page] ?? body.overview}</main>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-10 bg-card border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        {nav.filter((n) => n.id !== 'apps' && n.id !== 'admin').map((n) => (
          <a key={n.id} href={`#/${n.id}`} className={cx('flex flex-col items-center gap-0.5 py-2 text-[10px]', page === n.id ? 'text-ink font-semibold' : 'text-ink-3')}>
            <span className="text-base">{n.icon}</span>{n.label.split(' ')[0]}
          </a>
        ))}
      </nav>
    </div>
  );
}

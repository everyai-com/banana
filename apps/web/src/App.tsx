import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Bell, Blocks, LayoutDashboard, Lock, MessageCircle, Phone, Shield, Target } from 'lucide-react';
import { Api, session, type Me } from './api';
import { cx, SkLine, Skeleton } from './ui';
import { CallButton } from './CallButton';
import { ThemeSwitch } from './ThemeSwitch';
import { Logo } from './brand';

// Each screen is its own chunk: a signed-out visitor downloads only the landing page.
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })));
const Landing = lazy(() => import('./pages/Landing').then((m) => ({ default: m.Landing })));
const Overview = lazy(() => import('./pages/Overview').then((m) => ({ default: m.Overview })));
const Goals = lazy(() => import('./pages/Goals').then((m) => ({ default: m.Goals })));
const Calls = lazy(() => import('./pages/Calls').then((m) => ({ default: m.Calls })));
const Alerts = lazy(() => import('./pages/Alerts').then((m) => ({ default: m.Alerts })));
const Apps = lazy(() => import('./pages/Apps').then((m) => ({ default: m.Apps })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Admin = lazy(() => import('./pages/Admin').then((m) => ({ default: m.Admin })));

export { Logo }; // kept for older imports; new code imports from ./brand

/** Tiny hash router: #/goals, #/calls/cnv_123, #/admin/waitlist … */
export function useRoute() {
  const read = () => (location.hash.replace(/^#\/?/, '') || '').split('/');
  const [r, setR] = useState(read);
  useEffect(() => {
    const f = () => { setR(read()); scrollTo({ top: 0 }); };
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}
export const go = (path: string) => { location.hash = `/${path}`; };

const NAV = [
  { id: 'overview', label: 'Portfolio', short: 'Portfolio', Icon: LayoutDashboard },
  { id: 'goals', label: 'Goals', short: 'Goals', Icon: Target },
  { id: 'calls', label: 'Calls & chats', short: 'Talk', Icon: MessageCircle },
  { id: 'alerts', label: 'Alerts', short: 'Alerts', Icon: Bell },
  { id: 'apps', label: 'Connected apps', short: 'Apps', Icon: Blocks },
  { id: 'settings', label: 'Vault & settings', short: 'Vault', Icon: Lock },
];

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(session.get() ? undefined : null);
  const [route] = useRoute();
  useEffect(() => { if (me === undefined) Api.me().then(setMe).catch(() => { session.clear(); setMe(null); }); }, [me]);
  const splash = <div className="min-h-dvh grid place-items-center"><span className="animate-pulse"><Logo size={56} /></span></div>;
  if (me === undefined) return splash;
  if (!me) return (
    <Suspense fallback={splash}>
      {route === 'login' || route === 'signup' ? <Auth key={route} onDone={() => { go('overview'); setMe(undefined); }} /> : <Landing />}
    </Suspense>
  );
  return <Shell me={me} onLogout={async () => { await Api.logout().catch(() => {}); session.clear(); location.hash = ''; setMe(null); }} />;
}

function Shell({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [route, ...rest] = useRoute();
  const page = !route || route === 'login' || route === 'signup' ? 'overview' : route;
  const nav = me.role === 'admin' ? [...NAV, { id: 'admin', label: 'Admin', short: 'Admin', Icon: Shield }] : NAV;
  const body: Record<string, ReactNode> = {
    overview: <Overview me={me} />, goals: <Goals />, calls: <Calls id={rest[0]} />, alerts: <Alerts />, apps: <Apps />,
    settings: <Settings me={me} onLogout={onLogout} />, admin: me.role === 'admin' ? <Admin tab={rest[0]} id={rest[1]} /> : null,
  };
  const initials = me.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  const mobileNav = nav.filter((n) => ['overview', 'goals', 'calls', 'alerts', 'settings'].includes(n.id));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="hidden lg:flex flex-col sticky top-0 h-dvh border-r border-line px-4 py-6">
        <a href="#/overview" className="flex items-center gap-2.5 px-2 mb-8">
          <Logo /><span className="font-semibold text-lg tracking-[-0.02em]">Banana</span>
        </a>
        <nav className="space-y-0.5">
          {nav.map(({ id, label, Icon }) => (
            <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}
              className={cx('press group flex items-center gap-3 rounded-xl px-3 h-10 text-sm',
                page === id ? 'bg-card text-ink font-semibold shadow-[var(--shadow-card)] ring-1 ring-line' : 'text-ink-2 hover:bg-sunken hover:text-ink')}>
              <Icon size={17} strokeWidth={page === id ? 2.2 : 1.8} className={page === id ? 'text-ink' : 'text-ink-3 group-hover:text-ink-2'} />{label}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-4">
          <div className="rounded-2xl bg-banana-soft p-4 ring-1 ring-banana/30"><CallButton /></div>
          <div className="flex items-center gap-3 px-1">
            <span className="grid place-items-center h-9 w-9 rounded-full bg-ink text-paper text-xs font-semibold shrink-0">{initials}</span>
            <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{me.name}</p><p className="text-xs text-ink-3 truncate">{me.email}</p></div>
            <ThemeSwitch compact />
          </div>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between bg-paper/80 backdrop-blur-xl backdrop-saturate-150 border-b border-line/70 px-4 h-14 pt-[env(safe-area-inset-top)] box-content">
        <a href="#/overview" className="flex items-center gap-2 font-semibold tracking-[-0.02em]"><Logo size={30} />Banana</a>
        <div className="flex items-center gap-1.5">
          <ThemeSwitch compact />
          <a href="#/calls" className="press inline-flex items-center gap-1.5 rounded-full bg-ink text-paper text-sm font-semibold h-9 px-4"><Phone size={15} />Talk</a>
        </div>
      </header>

      <main className="min-w-0 px-4 sm:px-8 lg:px-10 py-6 sm:py-10 pb-32 lg:pb-12 max-w-[1240px] w-full">
        <Suspense fallback={<PageSkeleton />}><div key={page}>{body[page] ?? body.overview}</div></Suspense>
      </main>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-card/85 backdrop-blur-xl backdrop-saturate-150 border-t border-line/70 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 max-w-md mx-auto">
          {mobileNav.map(({ id, short, Icon }) => {
            const on = page === id;
            return (
              <a key={id} href={`#/${id}`} aria-current={on ? 'page' : undefined} className={cx('press flex flex-col items-center gap-1 pt-2.5 pb-2 text-2xs', on ? 'text-ink font-semibold' : 'text-ink-3')}>
                <span className={cx('grid place-items-center h-7 w-12 rounded-full transition-colors', on && 'bg-banana-soft')}>
                  <Icon size={19} strokeWidth={on ? 2.2 : 1.8} className={on ? 'text-ink' : ''} />
                </span>{short}
              </a>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

const PageSkeleton = () => (
  <div className="space-y-5" aria-busy>
    <div className="space-y-2"><SkLine w="120px" /><SkLine w="260px" className="h-8" /></div>
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]"><Skeleton className="h-[280px]" /><Skeleton className="h-[280px]" /></div>
    <Skeleton className="h-64" />
  </div>
);

import { lazy, Suspense, type ReactNode } from 'react';
import { Bell, Blocks, Home as HomeIcon, Lightbulb, LineChart, MessageCircle, Shield, Target, User } from 'lucide-react';
import { canResearch, type Me } from './api';
import { useRoute } from './App';
import { cx, SkLine, Skeleton } from './ui';
import { CallButton } from './CallButton';
import { ThemeSwitch } from './ThemeSwitch';
import { Logo } from './brand';
import { haptic } from './haptics';
import { VoiceProvider, useVoice } from './voice/VoiceProvider';
import { CallOverlay } from './voice/CallOverlay';
import { BarsGlyph } from './voice/Orb';

const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })));
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })));
const Wrapped = lazy(() => import('./pages/Wrapped').then((m) => ({ default: m.Wrapped })));
const Thesis = lazy(() => import('./pages/Thesis').then((m) => ({ default: m.Thesis })));
const Overview = lazy(() => import('./pages/Overview').then((m) => ({ default: m.Overview })));
const Goals = lazy(() => import('./pages/Goals').then((m) => ({ default: m.Goals })));
const Calls = lazy(() => import('./pages/Calls').then((m) => ({ default: m.Calls })));
const Alerts = lazy(() => import('./pages/Alerts').then((m) => ({ default: m.Alerts })));
const Apps = lazy(() => import('./pages/Apps').then((m) => ({ default: m.Apps })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Admin = lazy(() => import('./pages/Admin').then((m) => ({ default: m.Admin })));

/** The signed-in app: nav, screens, and the one voice call they share. Its own chunk, so the landing page never loads it. */
export default function SignedIn({ me, onLogout }: { me: Me; onLogout: () => void }) {
  return (
    <VoiceProvider>
      <Shell me={me} onLogout={onLogout} />
      <CallOverlay />
    </VoiceProvider>
  );
}

const NAV = [
  { id: 'home', label: 'Home', short: 'Home', Icon: HomeIcon },
  { id: 'overview', label: 'Money', short: 'Money', Icon: LineChart },
  { id: 'thesis', label: 'Research', short: 'Research', Icon: Lightbulb },
  { id: 'goals', label: 'Goals', short: 'Goals', Icon: Target },
  { id: 'calls', label: 'Calls & chats', short: 'Talk', Icon: MessageCircle },
  { id: 'alerts', label: 'Alerts', short: 'Alerts', Icon: Bell },
  { id: 'apps', label: 'Connected apps', short: 'Apps', Icon: Blocks },
  { id: 'settings', label: 'Me & vault', short: 'Me', Icon: User },
];
/** Screens that take the whole viewport, without the nav. */
const FULL = ['hello', 'wrapped'];

function Shell({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [route, ...rest] = useRoute();
  const page = !route || route === 'login' || route === 'signup' ? 'home' : route;
  const research = canResearch(me);
  const base = research ? NAV : NAV.filter((n) => n.id !== 'thesis');
  const nav = me.role === 'admin' ? [...base, { id: 'admin', label: 'Admin', short: 'Admin', Icon: Shield }] : base;
  const body: Record<string, ReactNode> = {
    home: <Home me={me} />, nudge: <Home me={me} nudgeId={rest[0]} />, overview: <Overview me={me} />, thesis: research ? <Thesis id={rest[0]} /> : <Home me={me} />, goals: <Goals />, calls: <Calls id={rest[0]} />, alerts: <Alerts />, apps: <Apps />,
    settings: <Settings me={me} onLogout={onLogout} />, admin: me.role === 'admin' ? <Admin tab={rest[0]} id={rest[1]} /> : null,
    hello: <Onboarding me={me} />, wrapped: <Wrapped me={me} />,
  };
  const initials = me.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  if (FULL.includes(page)) return <Suspense fallback={<div className="min-h-dvh" />}><div key={page} data-ph-route={page}>{body[page]}</div></Suspense>;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="hidden lg:flex flex-col sticky top-0 h-dvh border-r border-line px-4 py-6">
        <a href="#/home" className="flex items-center gap-2.5 px-2 mb-8">
          <Logo /><span className="display text-xl">banana</span>
        </a>
        <nav className="space-y-0.5">
          {nav.map(({ id, label, Icon }) => (
            <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined} onClick={haptic.tap}
              className={cx('press group flex items-center gap-3 rounded-full px-3.5 h-10 text-sm',
                page === id ? 'bg-ink text-paper font-bold' : 'text-ink-2 hover:bg-sunken hover:text-ink')}>
              <Icon size={17} strokeWidth={page === id ? 2.4 : 1.8} className={page === id ? '' : 'text-ink-3 group-hover:text-ink-2'} />{label}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-4">
          <div className="rounded-[22px] bg-card p-3.5 ring-1 ring-line"><CallButton /></div>
          <div className="flex items-center gap-3 px-1" data-ph-block>
            <a href="#/settings" className="grid place-items-center h-9 w-9 rounded-full bg-banana text-on-banana text-xs font-extrabold shrink-0">{initials}</a>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold truncate">{me.name}</p><p className="text-xs text-ink-3 truncate">{me.email}</p></div>
            <ThemeSwitch compact />
          </div>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between bg-paper/80 backdrop-blur-xl backdrop-saturate-150 px-4 h-14 pt-[env(safe-area-inset-top)] box-content">
        <a href="#/home" className="flex items-center gap-2"><Logo size={30} /><span className="display text-lg">banana</span></a>
        <div className="flex items-center gap-1">
          {research && <a href="#/thesis" aria-label="Research" className="press grid place-items-center h-10 w-10 rounded-full text-ink-2 hover:bg-sunken"><Lightbulb size={19} /></a>}
          <a href="#/calls" aria-label="Calls and chats" className="press grid place-items-center h-10 w-10 rounded-full text-ink-2 hover:bg-sunken"><MessageCircle size={19} /></a>
          <a href="#/alerts" aria-label="Alerts" className="press grid place-items-center h-10 w-10 rounded-full text-ink-2 hover:bg-sunken"><Bell size={19} /></a>
        </div>
      </header>

      <main className="min-w-0 px-4 sm:px-8 lg:px-10 py-5 sm:py-10 pb-36 lg:pb-12 max-w-[1240px] w-full">
        <Suspense fallback={<PageSkeleton />}><div key={page} data-ph-route={page} className="animate-fade">{body[page] ?? body.overview}</div></Suspense>
      </main>

      <TabBar page={page} />
    </div>
  );
}

/** Phone nav: four tabs and the call orb in the middle, raised like a FAB. */
function TabBar({ page }: { page: string }) {
  const v = useVoice();
  const tabs = [NAV[0], NAV[1], null, NAV[3], NAV[7]];
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-card/85 backdrop-blur-xl backdrop-saturate-150 border-t border-line/70 pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 max-w-md mx-auto items-end h-[62px]">
        {tabs.map((t) => {
          if (!t) return (
            <button key="orb" onClick={() => v.live ? v.setOpen(true) : v.start()} aria-label={v.live ? 'Return to call' : 'Talk to Banana'}
              className="press justify-self-center -translate-y-4 grid place-items-center h-[60px] w-[60px] rounded-full bg-banana text-on-banana shadow-[var(--shadow-glow),0_0_0_6px_var(--color-paper)]">
              <BarsGlyph size={0.36} className={v.live ? 'animate-pulse' : ''} />
            </button>
          );
          const on = page === t.id || (t.id === 'settings' && ['apps', 'admin'].includes(page)) || (t.id === 'home' && page === 'nudge');
          return (
            <a key={t.id} href={`#/${t.id}`} aria-current={on ? 'page' : undefined} onClick={haptic.tap} className={cx('press flex flex-col items-center gap-1 pb-2.5 text-[11px]', on ? 'text-ink font-bold' : 'text-ink-3 font-medium')}>
              <t.Icon size={22} strokeWidth={on ? 2.4 : 1.8} />{t.short}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
const PageSkeleton = () => (
  <div className="space-y-5" aria-busy>
    <div className="space-y-2"><SkLine w="120px" /><SkLine w="260px" className="h-8" /></div>
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]"><Skeleton className="h-[280px]" /><Skeleton className="h-[280px]" /></div>
    <Skeleton className="h-64" />
  </div>
);

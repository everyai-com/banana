import { lazy, Suspense, useEffect, useState } from 'react';
import { Api, session, type Me } from './api';
import { identifyUser, resetUser } from './analytics';
import { Logo } from './brand';

// Each screen is its own chunk: a signed-out visitor downloads only the landing page.
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })));
const Landing = lazy(() => import('./pages/Landing').then((m) => ({ default: m.Landing })));
const SignedIn = lazy(() => import('./Shell'));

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

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(session.get() ? undefined : null);
  const [route] = useRoute();
  useEffect(() => { if (me === undefined) Api.me().then((m) => { identifyUser(m.id); setMe(m); }).catch(() => { session.clear(); setMe(null); }); }, [me]);
  const splash = <div className="min-h-dvh grid place-items-center"><span className="animate-pulse"><Logo size={56} /></span></div>;
  if (me === undefined) return splash;
  if (!me) return (
    <Suspense fallback={splash}>
      {route === 'login' || route === 'signup' ? <Auth key={route} onDone={(to) => { go(to ?? 'home'); setMe(undefined); }} /> : <Landing />}
    </Suspense>
  );
  return (
    <Suspense fallback={splash}>
      <SignedIn me={me} onLogout={async () => { await Api.logout().catch(() => {}); session.clear(); resetUser(); location.hash = ''; setMe(null); }} />
    </Suspense>
  );
}


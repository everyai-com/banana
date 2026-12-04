import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { Button } from './ui';

/** Chrome/Edge/Android fire beforeinstallprompt; iOS Safari needs Share → Add to Home Screen. */
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: BIP | null = null;
const subs = new Set<() => void>();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIP; subs.forEach((f) => f()); });
addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });

// The iOS app (apps/mobile) is already installed: never invite it to the home screen.
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  || document.documentElement.classList.contains('native');
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);

export function useInstall() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const kind: 'prompt' | 'ios' | null = standalone() ? null : deferred ? 'prompt' : isIos() ? 'ios' : null;
  return {
    kind,
    install: async () => { if (!deferred) return; await deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; tick((n) => n + 1); },
  };
}

const DISMISS = 'banana.install.dismissed';

/** A dismissible card on phones inviting the user to add Banana to the home screen. */
export function InstallBanner() {
  const { kind, install } = useInstall();
  const [gone, setGone] = useState(() => localStorage.getItem(DISMISS) === '1');
  if (!kind || gone) return null;
  return (
    <div className="lg:hidden flex items-center gap-3 rounded-2xl bg-card ring-1 ring-line p-3 pr-2 shadow-[var(--shadow-card)] animate-rise">
      <img src="/icons/icon-192.png" alt="" className="h-11 w-11 rounded-[11px]" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">Put Banana on your home screen</p>
        <p className="text-xs text-ink-3">{kind === 'ios' ? <>Tap <Share size={12} className="inline -mt-0.5" /> then “Add to Home Screen”.</> : 'One tap to call your money.'}</p>
      </div>
      {kind === 'prompt' && <Button className="h-9 px-3" onClick={install}><Download size={15} />Install</Button>}
      <button aria-label="Dismiss" className="press grid place-items-center h-9 w-9 rounded-full text-ink-3 hover:bg-sunken" onClick={() => { localStorage.setItem(DISMISS, '1'); setGone(true); }}><X size={16} /></button>
    </div>
  );
}

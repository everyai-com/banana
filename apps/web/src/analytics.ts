// Posthorse product analytics (https://posthorse.everyai-com.workers.dev).
// Loaded lazily from the Posthorse host so it stays out of the main bundle.
// Privacy: users are identified by their opaque user id only (never email or
// name). Recordings mask all text and inputs (SDK default), and anything
// holding money, profile or conversation data is blocked outright, so it
// never leaves the device.

export const POSTHORSE_HOST = 'https://posthorse.everyai-com.workers.dev';
const KEY = 'phi_f1a910be5dbb7e7b6d5cfe33a21ede4d';

type Props = Record<string, string | number | boolean | null | undefined>;
interface Posthorse {
  init(o: Record<string, unknown>): void;
  identify(id: string, traits?: Props): void;
  track(name: string, props?: Props): void;
  reset(): void;
}

// Every signed-in screen is about the user's own money, goals or calls, so its
// body is blocked whole (only 'apps' stays visible). Forms, tables, dialogs,
// live captions, charts and the account chip are blocked on any screen.
export const BLOCK_SELECTOR = [
  'form,input,select,textarea,table,[role=dialog],[role=grid]',
  '[role=log]',
  'svg',
  '[data-ph-block]',
  '[data-ph-route]:not([data-ph-route=apps])',
].join(',');

let ph: Posthorse | null = null;
const queue: Array<(p: Posthorse) => void> = [];
const run = (f: (p: Posthorse) => void) => (ph ? f(ph) : queue.push(f));

export function initAnalytics(): void {
  if (typeof document === 'undefined') return;
  const w = window as unknown as { __posthorseLoading?: boolean; posthorse?: Posthorse };
  if (w.__posthorseLoading) return;
  w.__posthorseLoading = true;
  const s = document.createElement('script');
  s.src = `${POSTHORSE_HOST}/sdk/posthorse.min.js`;
  s.async = true;
  s.onload = () => {
    const p = w.posthorse;
    if (!p) return;
    p.init({ host: POSTHORSE_HOST, key: KEY, record: { blockSelector: BLOCK_SELECTOR } });
    ph = p;
    queue.splice(0).forEach((f) => f(p));
  };
  document.head.appendChild(s);
}

/** Identify by opaque user id only. */
export const identifyUser = (id: string) => run((p) => p.identify(id));
export const resetUser = () => run((p) => p.reset());
export const track = (name: string, props?: Props) => run((p) => p.track(name, props));

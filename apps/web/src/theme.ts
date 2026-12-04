import { useEffect, useSyncExternalStore } from 'react';

/** Light, dark, or follow the OS. Dark unless chosen otherwise (round 2 is dark-first). The resolved theme lives on <html data-theme>; index.html sets it before first paint. */
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'banana.theme';
const media = () => matchMedia('(prefers-color-scheme: dark)');
const subs = new Set<() => void>();

export const getThemePref = (): ThemePref => (localStorage.getItem(KEY) as ThemePref) || 'dark';

export function applyTheme(pref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B0B0D' : '#FBF8F1');
}

export function setThemePref(p: ThemePref) {
  localStorage.setItem(KEY, p);
  applyTheme(p); subs.forEach((f) => f());
}

/** Shared across every switch on the page, and follows the OS while the choice is "system". */
export function useTheme() {
  const pref = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getThemePref);
  useEffect(() => {
    if (pref !== 'system') return;
    const m = media(), f = () => applyTheme('system');
    m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, [pref]);
  return { pref, set: setThemePref };
}

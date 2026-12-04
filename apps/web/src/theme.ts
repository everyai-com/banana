import { useEffect, useState } from 'react';

/** Light, dark, or follow the OS. The resolved theme lives on <html data-theme>; index.html sets it before first paint. */
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'banana.theme';
const media = () => matchMedia('(prefers-color-scheme: dark)');

export const getThemePref = (): ThemePref => (localStorage.getItem(KEY) as ThemePref) || 'system';

export function applyTheme(pref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0D0C09' : '#FBF8F1');
}

export function useTheme() {
  const [pref, setPref] = useState(getThemePref);
  useEffect(() => {
    applyTheme(pref);
    if (pref !== 'system') return;
    const m = media(), f = () => applyTheme('system');
    m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, [pref]);
  return {
    pref,
    set: (p: ThemePref) => { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); setPref(p); },
  };
}

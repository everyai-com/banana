/**
 * Haptic-feeling feedback. Android browsers buzz through the Vibration API; iOS Safari has none,
 * so every tap also gets a visual squish from the `press` utility. Off when the OS asks for reduced motion.
 */
const can = () => typeof navigator !== 'undefined' && 'vibrate' in navigator && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = (p: number | number[]) => { try { if (can()) navigator.vibrate(p); } catch { /* not allowed before a gesture */ } };
/** The iOS app (apps/mobile) sets this to play real Taptic Engine haptics instead. */
const native = (kind: string) => (window as { bananaHaptic?: (k: string) => boolean }).bananaHaptic?.(kind) === true;

export const haptic = {
  /** A light tick: taps on chips, tabs, toggles. */
  tap: () => native('tap') || buzz(8),
  /** A firmer thunk: starting or ending a call. */
  thunk: () => native('thunk') || buzz(18),
  /** Two quick pulses: a small win, a goal saved. */
  success: () => native('success') || buzz([12, 50, 22]),
  /** Something went wrong. */
  error: () => native('error') || buzz([30, 40, 30]),
};

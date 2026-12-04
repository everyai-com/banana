/**
 * Haptic-feeling feedback. Android browsers buzz through the Vibration API; iOS Safari has none,
 * so every tap also gets a visual squish from the `press` utility. Off when the OS asks for reduced motion.
 */
const can = () => typeof navigator !== 'undefined' && 'vibrate' in navigator && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = (p: number | number[]) => { try { if (can()) navigator.vibrate(p); } catch { /* not allowed before a gesture */ } };

export const haptic = {
  /** A light tick: taps on chips, tabs, toggles. */
  tap: () => buzz(8),
  /** A firmer thunk: starting or ending a call. */
  thunk: () => buzz(18),
  /** Two quick pulses: a small win, a goal saved. */
  success: () => buzz([12, 50, 22]),
  /** Something went wrong. */
  error: () => buzz([30, 40, 30]),
};

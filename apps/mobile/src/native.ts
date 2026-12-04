/**
 * What the iOS shell adds around the web app, without changing it:
 * - starts signed-out users on sign-in (no marketing page or install prompt in the app)
 * - Face ID lock, offered once after sign-in, and a cover in the app switcher
 * - push notifications (APNs) registered with POST /v1/push/devices, opened at their route
 * - light haptics on taps, a status bar that follows the theme, and the splash screen
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Dialog } from '@capacitor/dialog';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { api, session } from '../../web/src/api';

const LOCK = 'banana.lock'; // 'on' | 'off'; unset until the user is asked
const PUSH_ASKED = 'banana.push.asked';
const RELOCK_AFTER_MS = 60_000;

const pref = async (key: string) => (await Preferences.get({ key })).value;
const setPref = (key: string, value: string) => Preferences.set({ key, value });

export async function installNative() {
  if (!Capacitor.isNativePlatform()) return;
  document.documentElement.classList.add('native', `native-${Capacitor.getPlatform()}`);

  startOnSignIn();
  addEventListener('hashchange', startOnSignIn);
  followTheme();
  hapticTaps();
  hideSplashOnFirstPaint();
  wrapSignOut();
  listenForPush();

  if (session.get() && (await pref(LOCK)) === 'on') await lock();
  watchAppState();
  watchSignIn();
}

/** Signed out with no route: show sign-in rather than the website's landing page. */
function startOnSignIn() {
  if (!session.get() && !location.hash.replace(/^#\/?/, '')) history.replaceState(null, '', '#/login');
}

/** Light status bar text on the dark theme, dark text on the light one. */
function followTheme() {
  const apply = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
  };
  apply();
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

/** A light tick on every tap, and the web's haptic.thunk/success/error (apps/web/src/haptics.ts) on the Taptic Engine. */
function hapticTaps() {
  let last = 0;
  const tick = () => { last = Date.now(); Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); };
  addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest('button:not(:disabled), [role="button"], a.press, [role="switch"], [role="tab"]');
    if (el && Date.now() - last > 60) tick();
  }, { capture: true, passive: true });
  (window as { bananaHaptic?: (k: string) => boolean }).bananaHaptic = (kind) => {
    if (kind === 'tap') { if (Date.now() - last > 60) tick(); }
    else if (kind === 'thunk') Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    else if (kind === 'success') Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    else if (kind === 'error') Haptics.notification({ type: NotificationType.Error }).catch(() => {});
    else return false;
    return true;
  };
}

function hideSplashOnFirstPaint() {
  const root = document.getElementById('root')!;
  const hide = () => { obs.disconnect(); requestAnimationFrame(() => SplashScreen.hide().catch(() => {})); };
  const obs = new MutationObserver(() => { if (root.childElementCount) hide(); });
  obs.observe(root, { childList: true });
  setTimeout(hide, 4000);
}

// ---- Face ID lock ----

let cover: HTMLDivElement | null = null;
let unlocking = false;

function showCover(withButtons: boolean) {
  if (!cover) {
    cover = document.createElement('div');
    cover.setAttribute('role', 'dialog');
    cover.setAttribute('aria-label', 'Banana is locked');
    cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:var(--color-paper,#0B0B0D);color:var(--color-ink,#F5F2EA);font-family:inherit';
    document.body.appendChild(cover);
  }
  cover.innerHTML = `<img src="/favicon.svg" alt="" width="72" height="72">${withButtons ? `
    <button data-act="unlock" style="height:48px;padding:0 28px;border-radius:999px;border:0;background:var(--color-ink,#F5F2EA);color:var(--color-paper,#0B0B0D);font:600 16px/1 inherit">Unlock Banana</button>
    <button data-act="signout" style="background:none;border:0;color:inherit;opacity:.6;font:500 14px/1 inherit;padding:12px">Sign out instead</button>` : ''}`;
  cover.onclick = (e) => {
    const act = (e.target as HTMLElement).dataset.act;
    if (act === 'unlock') void lock();
    if (act === 'signout') void signOut();
  };
}
const hideCover = () => { cover?.remove(); cover = null; };

async function signOut() {
  await api('/v1/auth/sign-out', { method: 'POST', json: {} }).catch(() => {}); // also drops the push token (wrapSignOut)
  session.clear();
  history.replaceState(null, '', '#/login');
  location.reload();
}

/** Covers the app until Face ID (or the passcode) succeeds. */
async function lock() {
  if (unlocking) return;
  unlocking = true;
  showCover(false);
  try {
    await NativeBiometric.verifyIdentity({ reason: 'Unlock Banana', title: 'Unlock Banana', useFallback: true });
    hideCover();
  } catch {
    showCover(true);
  } finally {
    unlocking = false;
  }
}

function watchAppState() {
  let hiddenAt = 0;
  App.addListener('appStateChange', async ({ isActive }) => {
    const on = !!session.get() && (await pref(LOCK)) === 'on';
    if (!isActive) {
      hiddenAt = Date.now();
      if (on && !cover) showCover(false); // keep balances out of the app switcher
      return;
    }
    if (on && Date.now() - hiddenAt > RELOCK_AFTER_MS) await lock();
    else if (!unlocking && cover && !cover.querySelector('button')) hideCover();
  });
}

/** After each sign-in: offer Face ID once, then ask for notifications once. */
function watchSignIn() {
  let seen = session.get();
  const check = async () => {
    const t = session.get();
    if (t === seen) return;
    seen = t;
    if (t) await afterSignIn();
  };
  addEventListener('hashchange', check);
  if (seen) void afterSignIn();
}

async function afterSignIn() {
  if ((await pref(LOCK)) == null) {
    const bio = await NativeBiometric.isAvailable({ useFallback: true }).catch(() => null);
    if (bio?.isAvailable) {
      const name = bio.biometryType === BiometryType.FACE_ID ? 'Face ID' : bio.biometryType === BiometryType.TOUCH_ID ? 'Touch ID' : 'your passcode';
      const { value } = await Dialog.confirm({
        title: `Lock Banana with ${name}?`,
        message: `Your portfolio stays private: Banana asks for ${name} when you open it.`,
        okButtonTitle: `Use ${name}`, cancelButtonTitle: 'Not now',
      });
      await setPref(LOCK, value ? 'on' : 'off');
    }
  }
  await registerPush();
}

// ---- Push notifications ----

let pushToken: string | null = null;

function listenForPush() {
  PushNotifications.addListener('registration', ({ value }) => {
    pushToken = value;
    api('/v1/push/devices', { method: 'POST', json: { token: value, platform: Capacitor.getPlatform(), provider: 'apns', app_version: __APP_VERSION__ } }).catch(() => {});
  }).catch(() => {});
  PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const route = (notification.data as { route?: string } | undefined)?.route;
    if (route?.startsWith('#/')) location.hash = route;
  }).catch(() => {});
}

async function registerPush() {
  let { receive } = await PushNotifications.checkPermissions();
  if (receive === 'prompt' && !(await pref(PUSH_ASKED))) {
    await setPref(PUSH_ASKED, '1');
    receive = (await PushNotifications.requestPermissions()).receive;
  }
  if (receive === 'granted') await PushNotifications.register();
}

/** Unregister this device's push token before the session ends, while the request can still authenticate. */
function wrapSignOut() {
  const orig = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (pushToken && url.includes('/v1/auth/sign-out')) {
      await api('/v1/push/devices', { method: 'DELETE', json: { token: pushToken } }).catch(() => {});
      pushToken = null;
    }
    return orig(input, init);
  };
}

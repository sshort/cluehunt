// Installing the apps (PWA). One origin, three installable apps, each with its
// own manifest (public/*.webmanifest) and icons (public/icons/):
//   Player        /play.webmanifest   scope /        (so /g/<slug>/t/<CODE> tag links open in it)
//   Builder       /build.webmanifest  scope /build
//   Games Master  /gm.webmanifest     scope /gm
// The <link rel="manifest"> is switched to match the current route, so each
// app's Install button installs that app.
//
// Chrome/Edge/Samsung (Android and desktop) fire `beforeinstallprompt`; we keep
// it and show our own Install button. iOS/iPadOS Safari and macOS Safari have no
// prompt, so the button shows how to do it from the browser's menu instead.
import { useSyncExternalStore } from 'react';

export type AppId = 'play' | 'build' | 'gm';

const APPS: Record<AppId, { title: string; theme: string }> = {
  play: { title: 'Cluehunt', theme: '#2F6B4F' },
  build: { title: 'Builder', theme: '#2F6B4F' },
  gm: { title: 'Games Master', theme: '#1F2A24' },
};

export function appFor(pathname: string): AppId {
  if (pathname === '/build' || pathname.startsWith('/build/')) return 'build';
  if (pathname === '/gm' || pathname.startsWith('/gm/')) return 'gm';
  return 'play';
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let current: AppId | null = null;
let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function head<T extends HTMLElement>(selector: string, create: () => T): T {
  let el = document.head.querySelector<T>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

const link = (rel: string) => () => Object.assign(document.createElement('link'), { rel });
const meta = (name: string) => () => Object.assign(document.createElement('meta'), { name });

/** Point the page at the manifest (and home-screen icon and title) for the app this route belongs to. */
export function setApp(app: AppId) {
  if (app === current) return;
  const first = current === null;
  current = app;
  head('link[rel="manifest"]', link('manifest')).href = `/${app}.webmanifest`;
  head('link[rel="apple-touch-icon"]', link('apple-touch-icon')).href = `/icons/${app}-180.png`;
  head('meta[name="apple-mobile-web-app-title"]', meta('apple-mobile-web-app-title')).content = APPS[app].title;
  head('meta[name="theme-color"]', meta('theme-color')).content = APPS[app].theme;
  // A kept prompt belongs to the previous app's manifest. The browser fires a
  // new one for the new manifest if that app can be installed.
  if (!first && deferred) {
    deferred = null;
    emit();
  }
}

/** Call once at startup, before rendering, so an early prompt isn't missed. */
export function initInstall() {
  setApp(appFor(location.pathname));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    justInstalled = true;
    emit();
  });
  matchMedia('(display-mode: standalone)').addEventListener?.('change', emit);
}

export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export type Platform = 'ios' | 'mac-safari' | 'android' | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // iPadOS reports as a Mac
  if (/iPhone|iPad|iPod/.test(ua) || touchMac) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'mac-safari';
  return 'desktop';
}

/**
 * - `installed`: running as the installed app, or just installed
 * - `prompt`: the browser offered to install; `install()` shows its dialog
 * - `manual`: no prompt (Safari, Firefox, or the browser hasn't offered yet); show instructions
 */
export type InstallState = 'installed' | 'prompt' | 'manual';

function snapshot(): InstallState {
  if (justInstalled || isStandalone()) return 'installed';
  return deferred ? 'prompt' : 'manual';
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useInstall(): { state: InstallState; install: () => Promise<boolean> } {
  const state = useSyncExternalStore(subscribe, snapshot);
  const install = async () => {
    const e = deferred;
    if (!e) return false;
    await e.prompt();
    const { outcome } = await e.userChoice;
    deferred = null; // a prompt can only be used once
    emit();
    return outcome === 'accepted';
  };
  return { state, install };
}

/** Steps for browsers without an install prompt. */
export function manualSteps(p: Platform = platform()): string[] {
  switch (p) {
    case 'ios':
      if (/CriOS/.test(navigator.userAgent)) return ['Tap the Share button (the square with an arrow) at the right of Chrome’s address bar.', 'Tap “Add to Home Screen” (scroll down or tap “More” if it isn’t shown).', 'Tap “Add”. Open the hunt from your home screen from now on.'];
      if (/FxiOS|EdgiOS/.test(navigator.userAgent)) return ['Open the browser’s menu and tap Share.', 'Tap “Add to Home Screen”.', 'Tap “Add”. Open the hunt from your home screen from now on.'];
      return ['Tap the Share button (the square with an arrow) in Safari’s toolbar.', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”. Open the hunt from your home screen from now on.'];
    case 'mac-safari':
      return ['In Safari’s menu bar, choose File → Add to Dock.', 'Click “Add”.'];
    case 'android':
      return ['Open your browser’s menu (⋮).', 'Tap “Install app” or “Add to Home screen”.'];
    default:
      return ['In Chrome or Edge, click the install icon at the right of the address bar, or open the browser menu and choose “Install”.', 'Firefox on a computer can’t install apps: open this page in Chrome or Edge.'];
  }
}

export const appTitle = (app: AppId) => APPS[app].title;

/**
 * Whether to offer installing this app: everywhere it isn't already installed.
 * On iPhone/iPad the home-screen app keeps its own storage, apart from the
 * browser, and codes scanned with the Camera app or tapped NFC tags open in the
 * browser, so the install steps tell players to scan from inside the app
 * (`IOS_PLAY_NOTE`).
 */
export function offersInstall(_app: AppId, state: InstallState): boolean {
  return state !== 'installed';
}

/** For iPhone players: what the separate home-screen app means for scanning. */
export const IOS_PLAY_NOTE = 'On iPhone the installed app is separate from your browser: join the hunt in the app, and scan checkpoint codes with its Scan tab. Codes scanned with the Camera app, and tapped tags, open in the browser, where you haven’t joined.';

/** `offersInstall` for the app the current page belongs to, kept up to date. */
export function useOffersInstall(app: AppId): boolean {
  return offersInstall(app, useInstall().state);
}

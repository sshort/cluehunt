// The look of players' phones: the hunt's choice (Outdoor, Indoor, Automatic), which a player can
// change for their own phone on the About tab. Resolved to 'outdoor' or 'indoor' for the phone frame.
import { useSyncExternalStore } from 'react';
import * as E from '../shared/engine';
import type { Hunt, PlayerTheme } from '../shared/types';

const KEY = 'cluehunt.playerTheme';
export type ThemeChoice = PlayerTheme | 'hunt';

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', cb);
  return () => { listeners.delete(cb); mq?.removeEventListener?.('change', cb); };
};
const read = (): ThemeChoice => {
  const v = localStorage.getItem(KEY);
  return v === 'outdoor' || v === 'indoor' || v === 'auto' ? v : 'hunt';
};
const dark = () => !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** This phone's own choice ('hunt': whatever the hunt says). */
export function useThemeChoice(): [ThemeChoice, (v: ThemeChoice) => void] {
  const v = useSyncExternalStore(subscribe, read);
  return [v, (next) => { if (next === 'hunt') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); listeners.forEach((l) => l()); }];
}

/** The look to show now: this phone's choice, else the hunt's, with Automatic following the phone. */
export function usePlayerTheme(hunt: Hunt | null | undefined): 'outdoor' | 'indoor' {
  const [choice] = useThemeChoice();
  const sysDark = useSyncExternalStore(subscribe, dark);
  const t = choice !== 'hunt' ? choice : hunt ? E.playerThemeOf(hunt) : 'outdoor';
  return t === 'auto' ? (sysDark ? 'indoor' : 'outdoor') : t;
}

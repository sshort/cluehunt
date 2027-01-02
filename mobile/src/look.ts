// How this phone looks: the hunt's choice, or the player's own from the About tab.
import { useSyncExternalStore } from 'react';
import { store } from './game';
import { E } from './shared';

const KEY = 'cluehunt.playerTheme';
export type Look = (typeof E.PLAYER_THEMES)[number][0] | 'hunt';

const listeners = new Set<() => void>();
const read = (): Look => E.PLAYER_THEMES.find(([v]) => v === store.get(KEY))?.[0] ?? 'hunt';
export const useLook = (): Look => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), read);
export function setLook(v: Look) {
  if (v === 'hunt') store.remove(KEY);
  else store.set(KEY, v);
  listeners.forEach((l) => l());
}

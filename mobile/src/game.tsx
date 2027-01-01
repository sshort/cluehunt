// The hunt open on this phone, for the screens: one Play per hunt, kept in step while the app is in front.
import Storage from 'expo-sqlite/kv-store';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { playApi } from './core/api';
import { Play, type OpenResult, type Store } from './core/play';

/** The hunt server. EXPO_PUBLIC_SITE points a test build at another one. */
export const SITE = process.env.EXPO_PUBLIC_SITE ?? 'https://hunt.shortcentral.com';
const LAST = 'cluehunt.last';
const SYNC_MS = 4000;

export const store: Store = {
  get: (k) => Storage.getItemSync(k),
  set: (k, v) => Storage.setItemSync(k, v),
  remove: (k) => void Storage.removeItemSync(k),
};

const open = new Map<string, Play>();
export function playFor(slug: string): Play {
  let p = open.get(slug);
  if (!p) open.set(slug, (p = new Play(slug, store, playApi(SITE))));
  return p;
}

/** The hunt this phone last joined, if it's still playing it. */
export function lastPlay(): Play | null {
  const slug = store.get(LAST);
  const p = slug ? playFor(slug) : null;
  return p?.view.live.me ? p : null;
}
export const rememberLast = (slug: string) => store.set(LAST, slug);

/** A checkpoint's code opened before joining: kept, and opened once they have. */
const tagKey = (slug: string) => `cluehunt.pendingTag.${slug}`;
export const pendingTag = {
  keep: (slug: string, code: string) => store.set(tagKey(slug), code),
  take: (slug: string) => {
    const code = store.get(tagKey(slug));
    store.remove(tagKey(slug));
    return code;
  },
};

const GameContext = createContext<Play | null>(null);

export function GameProvider({ play, children }: { play: Play; children: ReactNode }) {
  return <GameContext.Provider value={play}>{children}</GameContext.Provider>;
}

/** The open hunt. The screen draws again whenever anything in it changes. */
export function useGame(): Play {
  const play = useContext(GameContext);
  if (!play) throw new Error('No hunt open');
  useSyncExternalStore(play.subscribe, () => play.view);
  return play;
}

/** Fetch the hunt, then keep it in step every few seconds while the app is in front. */
export function useOpenGame(play: Play): OpenResult | 'loading' {
  const [result, setResult] = useState<OpenResult | 'loading'>('loading');
  useEffect(() => {
    let on = true;
    const load = () => void play.open().then((r) => on && setResult(r));
    load();
    const tick = () => {
      if (AppState.currentState === 'active' && play.view.live.me) void play.sync();
    };
    const timer = setInterval(tick, SYNC_MS);
    const back = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (play.view.live.me) tick();
      else load();
    });
    return () => {
      on = false;
      clearInterval(timer);
      back.remove();
    };
  }, [play]);
  return result;
}

export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

// The Workshop's puzzles in this tab: loaded once from the hunt server, then kept here. Edits show
// at once and are saved to the server shortly after the last change (one puzzle at a time).
import { useEffect, useSyncExternalStore } from 'react';
import { api, type WorkshopPuzzle } from '../shared/api';
import type { MadePuzzle } from '../shared/puzzles';

type State = { puzzles: WorkshopPuzzle[] | null; error: string; saving: boolean };
let state: State = { puzzles: null, error: '', saving: false };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
let loading: Promise<void> | null = null;

export function loadWorkshop(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = api.workshop().then(
    (r) => set({ puzzles: r.puzzles, error: '' }),
    (e) => set({ error: e instanceof Error ? e.message : 'Couldn’t load the Workshop.' }),
  );
  return loading;
}

/** The Workshop's puzzles (null while loading), loading them on first use. */
export function useWorkshop(): State {
  useEffect(() => void loadWorkshop(), []);
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}

const replace = (item: WorkshopPuzzle) => set({ puzzles: (state.puzzles ?? []).map((x) => (x.id === item.id ? item : x)) });

export async function addToWorkshop(puzzle: MadePuzzle): Promise<WorkshopPuzzle> {
  const { libraryId: _l, libraryAt: _a, teamAnswers: _t, playedBy: _p, ...rest } = puzzle;
  const item = await api.addWorkshopPuzzle({ ...rest, stopId: '' } as MadePuzzle);
  set({ puzzles: [item, ...(state.puzzles ?? [])] });
  return item;
}

/**
 * Save a hunt's changed copy back over its Workshop puzzle (yours only), now: the copy then matches it,
 * and other hunts using it are offered the update.
 */
export async function saveCopyToWorkshop(id: string, copy: MadePuzzle): Promise<WorkshopPuzzle> {
  const item = state.puzzles?.find((x) => x.id === id);
  if (!item?.mine) throw new Error('Only its owner can change a Workshop puzzle.');
  const { libraryId: _l, libraryAt: _a, teamAnswers: _t, playedBy: _p, ...rest } = copy;
  const puzzle = { ...rest, id: item.puzzle.id, stopId: '' } as MadePuzzle;
  clearTimeout(timers.get(id));
  pending.delete(id);
  const saved = await api.saveWorkshopPuzzle(id, puzzle);
  replace(saved);
  return saved;
}

const timers = new Map<string, number>();
const pending = new Map<string, MadePuzzle>();
/** Change one of your puzzles: shown now, saved after a pause in typing. */
export function editWorkshopPuzzle(id: string, fn: (p: MadePuzzle) => void) {
  const item = state.puzzles?.find((x) => x.id === id);
  if (!item?.mine) return;
  const puzzle = structuredClone(item.puzzle);
  fn(puzzle);
  replace({ ...item, puzzle });
  pending.set(id, puzzle);
  clearTimeout(timers.get(id));
  timers.set(id, window.setTimeout(() => void flush(id), 700));
}

async function flush(id: string) {
  const puzzle = pending.get(id);
  if (!puzzle) return;
  pending.delete(id);
  set({ saving: true });
  try {
    const saved = await api.saveWorkshopPuzzle(id, puzzle);
    // Typed again while saving: keep the newer edit on screen; it saves next.
    if (!pending.has(id)) replace(saved);
    else { const cur = state.puzzles?.find((x) => x.id === id); if (cur) replace({ ...cur, updatedAt: saved.updatedAt }); }
    set({ error: '' });
  } catch (e) {
    set({ error: e instanceof Error ? `Couldn’t save: ${e.message}` : 'Couldn’t save.' });
  } finally {
    set({ saving: pending.size > 0 });
  }
}

/** Save anything waiting (before leaving the page). */
export function flushWorkshop() {
  for (const id of [...pending.keys()]) { clearTimeout(timers.get(id)); void flush(id); }
}

export async function removeFromWorkshop(id: string) {
  await api.removeWorkshopPuzzle(id);
  pending.delete(id);
  set({ puzzles: (state.puzzles ?? []).filter((x) => x.id !== id) });
}

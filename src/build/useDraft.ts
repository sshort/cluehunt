import { liftPuzzleTeams } from '../shared/puzzles';
import { saveDraft, useDB } from '../shared/store';
import type { Hunt } from '../shared/types';
import { useLiftedDraft } from './Puzzles';

/** The open game's draft, and a way to change it: `set` edits a copy and saves it. */
export function useDraft() {
  const db = useDB();
  const hunt = useLiftedDraft(db.draft);
  const set = (fn: (h: Hunt) => void) => {
    const next = liftPuzzleTeams(structuredClone(hunt));
    fn(next);
    saveDraft(next);
  };
  return { db, hunt, set };
}

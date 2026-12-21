// Checkpoint stickers: one for each puzzle each team gets (or, at a checkpoint without one, one for
// each team), saying whose it is and where it goes, so what's packed reaches the right table and
// checkpoint. Each checkpoint has them on or off (Stop.stickers). Printed on Avery J8160 (L7160 for laser):
// A4, 21 labels of 63.5 × 38.1 mm, 3 across and 7 down.
import { stopLabel } from './engine';
import { playedVersions, puzzleName, puzzlesAt, puzzleVariants } from './puzzles';
import { teamMark } from './clueSets';
import type { ClueSet, Hunt, Stop, Team, TeamMark } from './types';

export interface Sticker {
  team: string; // whose it is: a team, a Builder team or a table kit ('' to write in)
  also?: string; // the live team's own name, when it plays a Builder team with another name
  mark: TeamMark;
  checkpoint: string; // "4 · The Conservatory"
  puzzle?: string; // "Jigsaw"; missing: no puzzle at this checkpoint
}

/** Avery J8160 / L7160, mm. */
export const J8160 = { perSheet: 21, cols: 3, w: 63.5, h: 38.1, top: 15.15, left: 7.25, gapX: 2.54 } as const;

/** Whether a checkpoint gets stickers: its own setting, else on when a puzzle is placed there. */
export function stickersOn(hunt: Hunt, stop: Stop): boolean {
  return stop.stickers ?? puzzlesAt(hunt, stop.id).length > 0;
}

/** Turn a checkpoint's stickers on or off, keeping only a choice that differs from the default. */
export function setStickers(hunt: Hunt, stopId: string, on: boolean): void {
  const stop = hunt.stops.find((s) => s.id === stopId);
  if (!stop) return;
  delete stop.stickers;
  if (stickersOn(hunt, stop) !== on) stop.stickers = on;
}

/**
 * The stickers for every checkpoint that has them on, in checkpoint order: one for each puzzle
 * there for each team that plays it or, with no puzzle there, one for each team.
 * A Builder team's version: one for each of `teams` that plays it (at least one, named after the
 * Builder team). The default version: one per team that plays the defaults, or one to write a name
 * on when there are no teams yet. A letter grid's table kits: one per kit.
 */
export function checkpointStickers(hunt: Hunt, teams: Team[]): Sticker[] {
  const out: Sticker[] = [];
  const sets = hunt.clueSets ?? [];
  const add = (base: Pick<Sticker, 'checkpoint' | 'puzzle'>, v: { key: string; name: string; team?: ClueSet }) => {
    if (v.team) {
      const team = v.team;
      const mark = { ...(team.symbol ? { symbol: team.symbol } : {}), ...(team.logo ? { logo: team.logo } : {}) };
      const playing = teams.filter((t) => t.clueSetId === team.id);
      if (!playing.length) out.push({ ...base, team: v.name, mark });
      for (const t of playing) out.push({ ...base, team: v.name, mark, ...(t.name.trim() && t.name.trim() !== v.name ? { also: t.name.trim() } : {}) });
    } else if (v.key === '') {
      const playing = teams.filter((t) => !t.clueSetId || !sets.some((s) => s.id === t.clueSetId));
      if (!playing.length) out.push({ ...base, team: '', mark: {} });
      for (const t of playing) out.push({ ...base, team: t.name, mark: teamMark(hunt, t) });
    } else out.push({ ...base, team: v.name, mark: {} }); // a table kit: Kit A, Kit B…
  };
  hunt.stops.forEach((stop, i) => {
    if (!stickersOn(hunt, stop)) return;
    const checkpoint = `${stopLabel(hunt, i)} · ${stop.name}`;
    const here = puzzlesAt(hunt, stop.id);
    for (const p of here) for (const v of puzzleVariants(p, hunt)) add({ checkpoint, puzzle: puzzleName(p) }, v);
    if (!here.length) for (const v of playedVersions(hunt)) add({ checkpoint }, v);
  });
  return out;
}

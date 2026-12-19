// Puzzle stickers: one for each puzzle each team gets, saying whose it is and where it goes, so
// packed puzzles reach the right table and checkpoint. Printed on Avery J8160 (L7160 for laser):
// A4, 21 labels of 63.5 × 38.1 mm, 3 across and 7 down.
import { stopLabel } from './engine';
import { puzzleName, puzzlePlaced, puzzleVariants } from './puzzles';
import { teamMark } from './clueSets';
import type { Hunt, Team, TeamMark } from './types';

export interface PuzzleSticker {
  team: string; // whose puzzle: a team, a Builder team or a table kit ('' to write in)
  also?: string; // the live team's own name, when it plays a Builder team with another name
  mark: TeamMark;
  checkpoint: string; // "4 · The Conservatory"
  puzzle: string; // "Jigsaw"
}

/** Avery J8160 / L7160, mm. */
export const J8160 = { perSheet: 21, cols: 3, w: 63.5, h: 38.1, top: 15.15, left: 7.25, gapX: 2.54 } as const;

/**
 * A sticker for each puzzle at a checkpoint, for each team that plays it, in checkpoint order.
 * A Builder team's version: one for each of `teams` that plays it (at least one, named after the
 * Builder team). The default version: one per team that plays the defaults, or one to write a name
 * on when there are no teams yet. A letter grid's table kits: one per kit.
 */
export function puzzleStickers(hunt: Hunt, teams: Team[]): PuzzleSticker[] {
  const out: PuzzleSticker[] = [];
  const sets = hunt.clueSets ?? [];
  const placed = (hunt.puzzles ?? []).filter((p) => puzzlePlaced(p, hunt))
    .map((p) => ({ p, i: hunt.stops.findIndex((s) => s.id === p.stopId) }))
    .sort((a, b) => a.i - b.i);
  for (const { p, i } of placed) {
    const base = { checkpoint: `${stopLabel(hunt, i)} · ${hunt.stops[i].name}`, puzzle: puzzleName(p) };
    for (const v of puzzleVariants(p, hunt)) {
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
    }
  }
  return out;
}

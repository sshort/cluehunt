// Stickers. For checkpoints: one for each puzzle each team gets (or, at a checkpoint without one, one
// for each team), saying whose it is and where it goes, so what's packed reaches the right table and
// checkpoint. For teams: just the team, for whatever's theirs (a bag, a table, a badge). Print →
// Stickers picks them, how many of each, and the label to start at on a part-used sheet. Printed on Avery J8160 (L7160 for laser): A4,
// 21 labels of 63.5 × 38.1 mm, 3 across and 7 down.
import { stopLabel } from './engine';
import { playedVersions, puzzleName, puzzlesAt, puzzleVariants } from './puzzles';
import { stopVersion, teamMark } from './clueSets';
import type { ClueSet, Hunt, Stop, Team, TeamMark } from './types';

export interface Sticker {
  team: string; // whose it is: a team, a Builder team or a table kit ('' to write in)
  also?: string; // the live team's own name, when it plays a Builder team with another name
  mark: TeamMark;
  checkpoint?: string; // "4 · The Conservatory"; missing: a team sticker, for no checkpoint in particular
  puzzle?: string; // "Jigsaw"; missing: no puzzle at this checkpoint
}

/** Avery J8160 / L7160, mm. */
export const J8160 = { perSheet: 21, cols: 3, rows: 7, w: 63.5, h: 38.1, top: 15.15, left: 7.25, gapX: 2.54 } as const;

/** Labels to leave blank to start at a row and column of a part-used sheet (both from 1). */
export const labelsBefore = (row: number, col: number) => (row - 1) * J8160.cols + (col - 1);

/** How many sheets a number of stickers takes, the first of them with labels already used. */
export const stickerSheets = (n: number, used = 0) => (n ? Math.ceil((n + used) / J8160.perSheet) : 0);

/** The first unused label after printing: where to start next time. Undefined: the last sheet is full. */
export function nextLabel(n: number, used = 0): { row: number; col: number } | undefined {
  const at = (n + used) % J8160.perSheet;
  return at ? { row: Math.floor(at / J8160.cols) + 1, col: (at % J8160.cols) + 1 } : undefined;
}

/** The most copies of one sticker in one go. */
export const MAX_COPIES = 99;
const times = <T>(list: T[], n: number): T[] => list.flatMap((x) => Array.from({ length: Math.max(0, Math.min(MAX_COPIES, Math.round(n) || 0)) }, () => x));

/** What a checkpoint has players do, for picking checkpoints by type. One can be several. */
export type CheckpointKind = 'puzzle' | 'activity' | 'game' | 'question' | 'other';

export const CHECKPOINT_KINDS: { kind: CheckpointKind; label: string }[] = [
  { kind: 'puzzle', label: 'Puzzles' },
  { kind: 'activity', label: 'Activities' },
  { kind: 'game', label: 'Phone games' },
  { kind: 'question', label: 'Questions' },
  { kind: 'other', label: 'Other' },
];

/** A checkpoint's kinds, counting what any Builder team does there: 'other' when it's none of the rest. */
export function checkpointKinds(hunt: Hunt, stop: Stop): CheckpointKind[] {
  const versions = [stop, ...(hunt.clueSets ?? []).map((s) => stopVersion(hunt, stop, s.id))];
  const out: CheckpointKind[] = [];
  if (puzzlesAt(hunt, stop.id).length) out.push('puzzle');
  if (versions.some((s) => s.challenge?.kind === 'activity')) out.push('activity');
  if (versions.some((s) => s.challenge && s.challenge.kind !== 'activity')) out.push('game');
  if (versions.some((s) => s.answer)) out.push('question');
  return out.length ? out : ['other'];
}

type Who = Pick<Sticker, 'team' | 'also' | 'mark'>;

/** Whose stickers one version of the hunt takes: the teams playing it, or one for the version itself if none are yet. */
function whoPlays(hunt: Hunt, teams: Team[], v: { key: string; name: string; team?: ClueSet }): Who[] {
  const sets = hunt.clueSets ?? [];
  if (v.team) {
    const team = v.team;
    const mark = { ...(team.symbol ? { symbol: team.symbol } : {}), ...(team.logo ? { logo: team.logo } : {}) };
    const playing = teams.filter((t) => t.clueSetId === team.id);
    return playing.length ? playing.map((t) => ({ team: v.name, mark, ...(t.name.trim() && t.name.trim() !== v.name ? { also: t.name.trim() } : {}) })) : [{ team: v.name, mark }];
  }
  if (v.key === '') {
    const playing = teams.filter((t) => !t.clueSetId || !sets.some((s) => s.id === t.clueSetId));
    return playing.length ? playing.map((t) => ({ team: t.name, mark: teamMark(hunt, t) })) : [{ team: '', mark: {} }];
  }
  return [{ team: v.name, mark: {} }]; // a table kit: Kit A, Kit B…
}

/** Every team there can be a team sticker for, each with a key of its own ('' for its name: one to write on). */
export function stickerTeams(hunt: Hunt, teams: Team[]): (Who & { key: string })[] {
  return playedVersions(hunt).flatMap((v) => whoPlays(hunt, teams, v).map((w, i) => ({ ...w, key: `${v.key}:${i}` })));
}

/** Team stickers, for no checkpoint: as many for each team as `copies` says by its key. */
export function teamStickers(hunt: Hunt, teams: Team[], copies: Record<string, number>): Sticker[] {
  return stickerTeams(hunt, teams).flatMap(({ key, ...who }) => times<Sticker>([who], copies[key] ?? 0));
}

/**
 * The stickers for the checkpoints picked (`stopIds`), in checkpoint order: one for each puzzle
 * there for each team that plays it or, with no puzzle there, one for each team.
 * A Builder team's version: one for each of `teams` that plays it (at least one, named after the
 * Builder team). The default version: one per team that plays the defaults, or one to write a name
 * on when there are no teams yet. A letter grid's table kits: one per kit. `copies`: how many of
 * each at a checkpoint, next to each other so they're peeled together.
 */
export function checkpointStickers(hunt: Hunt, teams: Team[], stopIds: string[], copies: (stopId: string) => number = () => 1): Sticker[] {
  const out: Sticker[] = [];
  hunt.stops.forEach((stop, i) => {
    if (!stopIds.includes(stop.id)) return;
    const checkpoint = `${stopLabel(hunt, i)} · ${stop.name}`;
    const here = puzzlesAt(hunt, stop.id);
    const add = (base: Pick<Sticker, 'checkpoint' | 'puzzle'>, v: { key: string; name: string; team?: ClueSet }) => {
      out.push(...times(whoPlays(hunt, teams, v).map((who) => ({ ...base, ...who })), copies(stop.id)));
    };
    for (const p of here) for (const v of puzzleVariants(p, hunt)) add({ checkpoint, puzzle: puzzleName(p) }, v);
    if (!here.length) for (const v of playedVersions(hunt)) add({ checkpoint }, v);
  });
  return out;
}

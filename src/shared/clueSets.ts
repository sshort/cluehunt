import { normalizeCode } from './engine';
import { mysteryWordProblem } from './mysteryWord';
import { checkpointPuzzlesProblem, puzzlePlaced, puzzleProblem } from './puzzles';
import type { ClueSet, Hunt, JoinCode, PhotoRef, Stop, Team, TeamMark } from './types';

export const MAX_CLUE_SETS = 6;
export const MAX_JOIN_CODES = 60;
/** Printed join codes must be hard to guess, as the Games Master's team codes are. */
export const MIN_JOIN_CODE = 12;

/** A new random join code: up to four letters of the card's name and eight random characters. */
/** A join code's first four letters, from the name on its card: "Team Red" → RED, but "Team 1" → TEAM rather than XXXX. */
export function joinCodePrefix(label: string): string {
  const letters = (t: string) => t.replace(/[^a-z]/gi, '');
  return (letters(label.replace(/^team\s+/i, '')) || letters(label) || 'TEAM').slice(0, 4).toUpperCase().padEnd(4, 'X');
}

export function newJoinCode(label: string): string {
  const prefix = joinCodePrefix(label);
  return `${prefix}-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('')}`;
}

/** The printed join code a typed code matches, if any. */
export function printedJoinCode(hunt: Hunt, typed: string): JoinCode | undefined {
  const code = normalizeCode(typed);
  return code ? hunt.joinCodes?.find((c) => normalizeCode(c.code) === code) : undefined;
}

/** Stand-in teams for printing join cards from the Builder: never stored, never live. */
export function joinCodeCards(hunt: Hunt): Team[] {
  return (hunt.joinCodes ?? []).map((c, i): Team => ({ id: `print-${i}`, name: c.label, code: c.code, wave: 1, session: 'live', ...(c.clueSetId ? { clueSetId: c.clueSetId } : {}) }));
}

export function clueSetForTeam(hunt: Hunt, team: Team): ClueSet | undefined {
  return hunt.clueSets?.find((set) => set.id === team.clueSetId);
}

/** One version of a checkpoint: the default's (key '') or a Builder team's, with its own clue, answer and pictures. */
export function stopVersion(hunt: Hunt, stop: Stop, key: string): Stop {
  const override = key ? hunt.clueSets?.find((s) => s.id === key)?.overrides[stop.id] : undefined;
  if (!override) return stop;
  return {
    ...stop,
    ...(override.clue !== undefined ? { clue: override.clue } : {}),
    ...(override.answer ? { answer: { ...override.answer } } : {}),
    ...(override.hints?.some((h) => h.trim()) ? { hints: stop.hints.map((h, i) => override.hints![i]?.trim() || h) as Stop['hints'] } : {}),
    ...(override.challenge && stop.challenge ? { challenge: override.challenge } : {}),
    ...(override.photo && stop.type === 'Photo' ? { photo: override.photo } : {}),
    ...(override.sight && stop.type === 'Sight' ? { sight: override.sight } : {}),
  };
}

/**
 * A Sight or Photo checkpoint's other versions (the default's and each other Builder team's) whose
 * picture differs from this one's, named: what this team's camera must not take for its own.
 */
export function rivalVersions(hunt: Hunt, stop: Stop, key: string): { key: string; name: string; sight?: Stop['sight']; photo?: Stop['photo'] }[] {
  const sets = hunt.clueSets ?? [];
  if (!sets.length || (stop.type !== 'Sight' && stop.type !== 'Photo')) return [];
  const mine = stopVersion(hunt, stop, key);
  const sig = (s: Stop) => (stop.type === 'Sight' ? s.sight?.refs[0]?.emb : s.photo?.target ? JSON.stringify(s.photo.target.sig.g.slice(0, 16)) : undefined);
  const seen = new Set([sig(mine)]);
  return [{ key: '', name: 'Default' }, ...sets.map((s) => ({ key: s.id, name: s.name || 'Unnamed team' }))].flatMap((v) => {
    if (v.key === key) return [];
    const other = stopVersion(hunt, stop, v.key);
    const id = sig(other);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ ...v, ...(stop.type === 'Sight' ? { sight: other.sight } : { photo: other.photo }) }];
  });
}

/** A version of a Sight or Photo checkpoint with its rivals attached (fingerprints only), for its camera. */
export function withRivals(hunt: Hunt, stop: Stop, key: string): Stop {
  const mine = stopVersion(hunt, stop, key);
  const rivals = rivalVersions(hunt, stop, key);
  if (!rivals.length) return mine;
  if (mine.sight) return { ...mine, sight: { ...mine.sight, rivals: rivals.flatMap((r) => (r.sight?.refs ?? []).flatMap((ref) => [ref.emb, ...(ref.zoom ?? [])])) } };
  if (mine.photo) return { ...mine, photo: { ...mine.photo, rivals: rivals.flatMap((r) => (r.photo?.target ? [{ sig: r.photo.target.sig, aspect: r.photo.target.aspect } satisfies PhotoRef] : [])) } };
  return mine;
}

/**
 * Resolve the team's checkpoint text, answers, mini-games and pictures before sealing or validating
 * them. A Sight or Photo checkpoint also gets its other versions' pictures, so the team's camera
 * doesn't take another team's picture for its own.
 */
export function huntForClueSet(hunt: Hunt, team: Team): Hunt {
  if (!hunt.clueSets?.length) return hunt;
  const key = clueSetForTeam(hunt, team)?.id ?? '';
  const stops = hunt.stops.map((stop) => withRivals(hunt, stop, key));
  return stops.every((s, i) => s === hunt.stops[i]) ? hunt : { ...hunt, stops };
}

export function unassignedTeams(hunt: Hunt, teams: Team[]): Team[] {
  if (!hunt.clueSets?.length) return [];
  return teams.filter((team) => team.session === 'live' && !team.bot && !clueSetForTeam(hunt, team));
}

/** Drafts may be incomplete while editing; publishing requires complete sets. */
export function clueSetPublishProblem(hunt: Hunt): string | null {
  // Puzzles kept in the hunt but not at a checkpoint yet aren't played, so they can be unfinished.
  for (const p of (hunt.puzzles ?? []).filter((x) => puzzlePlaced(x, hunt))) {
    const problem = puzzleProblem(p, hunt);
    if (problem) return problem;
  }
  const placing = checkpointPuzzlesProblem(hunt);
  if (placing) return placing;
  const mystery = mysteryWordProblem(hunt);
  if (mystery) return mystery;
  const codes = hunt.joinCodes ?? [];
  if (codes.length > MAX_JOIN_CODES) return `Use at most ${MAX_JOIN_CODES} printed join codes.`;
  if (codes.length && hunt.features?.teams === false) return 'Turn on Teams before publishing printed join codes.';
  const seen = new Set<string>();
  for (const c of codes) {
    const code = normalizeCode(c.code);
    if (!c.label.trim()) return `Give join code ${c.code} a name for its card.`;
    if (code.length < MIN_JOIN_CODE) return `${c.label}: its join code needs at least ${MIN_JOIN_CODE} letters or digits.`;
    if (seen.has(code)) return `Join code ${c.code} is used twice.`;
    if (c.clueSetId && !hunt.clueSets?.some((s) => s.id === c.clueSetId)) return `${c.label}: its Builder team is gone. Pick another for its join code (Print → Team join codes).`;
    seen.add(code);
  }
  const sets = hunt.clueSets ?? [];
  if (!sets.length) return null;
  if (sets.length > MAX_CLUE_SETS) return `Use at most ${MAX_CLUE_SETS} Builder teams.`;
  if (hunt.features?.teams === false) return 'Turn on Teams before publishing Builder teams.';
  if (hunt.features?.answers === false && sets.some((set) => Object.values(set.overrides).some((override) => override.answer))) return 'Turn on Answers before publishing team answer overrides.';
  const names = new Set<string>();
  for (const set of sets) {
    const name = set.name.trim();
    if (!name) return 'Give every Builder team a name.';
    if (names.has(name.toLowerCase())) return `Team name “${name}” is used twice.`;
    names.add(name.toLowerCase());
    for (const [stopId, override] of Object.entries(set.overrides)) {
      if (override.answer && override.answer.match !== 'any' && !override.answer.value.trim()) {
        return `${name}: add an accepted answer for ${hunt.stops.find((stop) => stop.id === stopId)?.name ?? 'a checkpoint'}.`;
      }
      const stop = hunt.stops.find((x) => x.id === stopId);
      if (override.photo && !override.photo.target) return `${name}: add the photo to find for ${stop?.name ?? 'a checkpoint'}.`;
      if (override.sight && !override.sight.refs.length) return `${name}: add a view of the thing to recognise for ${stop?.name ?? 'a checkpoint'}.`;
    }
  }
  return null;
}

/**
 * How a team looks: a piece the Games Master picked for it, else its Builder team's symbol and logo
 * (from the hunt's Builder teams, or the marks a phone is sent), else nothing (one is picked for the map).
 */
export function teamMark(hunt: Hunt, team: Pick<Team, 'icon' | 'clueSetId'>): TeamMark {
  if (team.icon) return { symbol: team.icon };
  if (!team.clueSetId) return {};
  const set = hunt.clueSets?.find((s) => s.id === team.clueSetId);
  const mark = set ? { symbol: set.symbol, logo: set.logo } : hunt.teamMarks?.[team.clueSetId] ?? {};
  return { ...(mark.symbol ? { symbol: mark.symbol } : {}), ...(mark.logo ? { logo: mark.logo } : {}) };
}

/** Symbols to choose a Builder team's from: festive ones first, then the map's playing pieces. */
export const TEAM_SYMBOLS = ['🧝', '🦌', '🎅', '⛄', '🎄', '⭐', '🔔', '🎁', '❄️', '🍪', '🧦', '🕯️', '🦉', '🦊', '🐻', '🐧', '🦁', '🐙', '🌻', '🍀', '🔥', '⚡', '🌙', '👑', '🎩', '🚀', '🎈', '🐢', '🦖', '🐝'];

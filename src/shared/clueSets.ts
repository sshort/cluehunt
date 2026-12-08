import type { ClueSet, Hunt, Team } from './types';

export const MAX_CLUE_SETS = 6;

export function clueSetForTeam(hunt: Hunt, team: Team): ClueSet | undefined {
  return hunt.clueSets?.find((set) => set.id === team.clueSetId);
}

/** Resolve the team's checkpoint text, answers, mini-games and pictures before sealing or validating them. */
export function huntForClueSet(hunt: Hunt, team: Team): Hunt {
  const set = clueSetForTeam(hunt, team);
  if (!set) return hunt;
  return {
    ...hunt,
    stops: hunt.stops.map((stop) => {
      const override = set.overrides[stop.id];
      if (!override) return stop;
      return {
        ...stop,
        ...(override.clue !== undefined ? { clue: override.clue } : {}),
        ...(override.answer ? { answer: { ...override.answer } } : {}),
        ...(override.challenge && stop.challenge ? { challenge: override.challenge } : {}),
        ...(override.photo && stop.type === 'Photo' ? { photo: override.photo } : {}),
        ...(override.sight && stop.type === 'Sight' ? { sight: override.sight } : {}),
      };
    }),
  };
}

export function unassignedTeams(hunt: Hunt, teams: Team[]): Team[] {
  if (!hunt.clueSets?.length) return [];
  return teams.filter((team) => team.session === 'live' && !team.bot && !clueSetForTeam(hunt, team));
}

/** Drafts may be incomplete while editing; publishing requires complete sets. */
export function clueSetPublishProblem(hunt: Hunt): string | null {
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
      if (override.answer && !override.answer.value.trim()) {
        return `${name}: add an accepted answer for ${hunt.stops.find((stop) => stop.id === stopId)?.name ?? 'a checkpoint'}.`;
      }
      const stop = hunt.stops.find((x) => x.id === stopId);
      if (override.photo && !override.photo.target) return `${name}: add the photo to find for ${stop?.name ?? 'a checkpoint'}.`;
      if (override.sight && !override.sight.refs.length) return `${name}: add a view of the thing to recognise for ${stop?.name ?? 'a checkpoint'}.`;
    }
  }
  return null;
}

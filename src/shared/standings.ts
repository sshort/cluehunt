import * as E from './engine';

/** Only teams whose wave has started have a competition rank. */
export function liveStandings(states: E.TeamState[], now: number): E.RankRow[] {
  return E.rankTeams(states.filter((s) => s.started), now);
}

/** Explain the first field that separates two equal-score teams. */
export function tieRule(a: E.TeamState, b: E.TeamState, now: number): string | null {
  if (a.score !== b.score) return null;
  if (a.finished !== b.finished) return `Finish status (${a.finished ? 'finished' : 'playing'} vs ${b.finished ? 'finished' : 'playing'})`;
  if (a.index !== b.index) return `Checkpoints solved (${a.index} vs ${b.index})`;
  const aTime = E.elapsedMs(a, now);
  const bTime = E.elapsedMs(b, now);
  if (aTime !== bTime) return `Elapsed time (${E.fmtDuration(aTime)} vs ${E.fmtDuration(bTime)})`;
  if (a.pings !== b.pings) return `Hot-or-cold pings (${a.pings} vs ${b.pings})`;
  return 'Team name (alphabetical order)';
}

/** The nearest team on the same score is enough to explain a displayed rank. */
export function rankTieSummary(rows: E.RankRow[], index: number, now: number): string {
  const current = rows[index]?.st;
  if (!current) return '';
  const other = [rows[index - 1]?.st, rows[index + 1]?.st].find((s) => s?.score === current.score);
  return other ? `Compared with ${other.team.name}: ${tieRule(current, other, now)}.` : 'No other team currently shares this score.';
}

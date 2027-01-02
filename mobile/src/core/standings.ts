// The leaderboard's rows, as the website's (src/play/Ranks.tsx) has them. No React, so it's tested against the real server.
import * as E from '../../../src/shared/engine';
import type { Hunt, Team, TeamMark } from '../../../src/shared/types';
import type { Play } from './play';

export interface Standing { key: string; rank: number; name: string; meta: string; pts: number | null; mine: boolean; mark?: TeamMark }
export interface Standings { rows: Standing[]; hidden: boolean; hideAt: string; revealed: boolean }

/** A team's own symbol, else its group's symbol and logo, which the server sends phones ready made.
 *  (The website's teamMark also reads the organiser's clue sets, and brings a puzzle library that isn't in the app.) */
export const teamMark = (hunt: Hunt, team: Team): TeamMark => (team.icon ? { symbol: team.icon } : (team.clueSetId && hunt.teamMarks?.[team.clueSetId]) || {});

const HIDDEN = 'Hidden name';
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** `reported`: players whose names this phone hides.
 *  Every team or player in this player's session, best first. Near the end the top three are masked until the results are revealed. */
export function standings(play: Play, view: 'teams' | 'players', now: number, reported: ReadonlySet<string> = new Set()): Standings | null {
  const s = play.state;
  const all = play.hunt;
  if (!s || !all) return null;
  const { events, players, teams } = play.view.live;
  const day = E.eventDay(all, events);
  const hidden = E.topThreeHidden(day, s.session.revealed, now);
  const you = (name: string, mine: boolean) => name + (mine ? ' (you)' : '');
  // A player alone is a team of their own name.
  const named = (team: Team) => (players.some((p) => p.teamId === team.id && p.name === team.name && reported.has(p.id)) ? HIDDEN : team.name);
  const rows: Standing[] = view === 'teams'
    ? E.rankTeams(play.teamStates.filter((t) => t.started || t.team.id === s.team.id), now).map(({ st, rank }) => {
      const mine = st.team.id === s.team.id;
      return { key: st.team.id, rank, name: you(named(st.team), mine), mark: teamMark(all, st.team), pts: st.score, mine,
        meta: `${st.finished ? 'Finished' : `Checkpoint ${E.stopLabel(all, st.index)}`} · ${count(st.digits.length, 'digit')} · ${count(st.hintsUsed, 'hint')}` };
    })
    : E.rankPlayers(all, players, teams, events, s.team.session).map((r, i) => {
      const mine = r.player.id === s.player.id;
      return { key: r.player.id, rank: i + 1, name: reported.has(r.player.id) ? HIDDEN : you(r.player.name, mine), mark: teamMark(all, r.team), pts: r.pts, mine, meta: `${named(r.team)} · ${r.solves} solved · ${count(r.hints, 'hint')}` };
    });
  return {
    rows: rows.map((r) => (hidden && r.rank <= 3 && !r.mine ? { key: r.key, rank: r.rank, mine: false, name: 'Hidden until the toast', meta: '—', pts: null } : r)),
    hidden, hideAt: E.hideTopAt(day), revealed: s.session.revealed,
  };
}

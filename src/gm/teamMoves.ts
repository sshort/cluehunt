// Putting players in teams on the Games Master's side: moving a player to another team, or
// putting a solo player into a Builder team nobody plays yet (a new live team named after it).
import { useState } from 'react';
import { gm, liveHunt, uid, useDB } from '../shared/store';
import type { Player, Team } from '../shared/types';

/** A live team's join code: four letters from its name, then eight random characters. */
export function teamCode(name: string): string {
  const prefix = name.replace(/^team\s+/i, '').replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase().padEnd(4, 'X');
  const random = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
  return `${prefix}-${random}`;
}

export function useTeamMoves() {
  const db = useDB();
  const clueSets = liveHunt(db).clueSets ?? [];
  const [moving, setMoving] = useState('');
  const [error, setError] = useState('');
  const move = async (p: Player, teamId: string) => {
    setMoving(p.id);
    setError('');
    const err = await gm.movePlayer(p.id, teamId);
    setMoving('');
    if (err) setError(err);
  };
  // A solo player put into a Builder team nobody plays yet: a live team named after it ("Red"),
  // in the player's wave, so the leaderboard shows the team, and others can be moved in after.
  const intoNewTeam = async (p: Player, from: Team, setId: string) => {
    const set = clueSets.find((s) => s.id === setId);
    if (!set) return;
    const taken = new Set(db.teams.filter((t) => t.session === 'live').map((t) => t.name.trim().toLowerCase()));
    let teamName = set.name;
    for (let n = 2; taken.has(teamName.toLowerCase()); n++) teamName = `${set.name} ${n}`;
    const team: Team = { id: uid('t'), name: teamName, code: teamCode(teamName), wave: from.wave, session: 'live', clueSetId: set.id };
    setMoving(p.id);
    setError('');
    const err = (await gm.addTeam(team)) ?? (await gm.movePlayer(p.id, team.id));
    setMoving('');
    if (err) setError(err);
  };
  return { move, intoNewTeam, moving, error, setError };
}

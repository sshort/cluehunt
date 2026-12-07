import { describe, expect, it } from 'vitest';
import type { TeamState } from './engine';
import { liveStandings, rankTieSummary, tieRule } from './standings';

const team = (id: string, patch: Partial<TeamState> = {}): TeamState => ({
  team: { id, name: id, code: id, wave: 1, session: 'live' },
  started: true, startedAt: 1000, finished: true, finishedAt: 61_000,
  score: 400, index: 8, pings: 0, ...patch,
} as TeamState);

describe('Games Master standings', () => {
  it('ranks started teams and leaves waiting teams out of competition', () => {
    const fast = team('Fast', { finishedAt: 31_000 });
    const slow = team('Slow');
    const waiting = team('Waiting', { started: false, startedAt: null, finished: false, finishedAt: null, score: 0, index: 0 });
    const rows = liveStandings([slow, waiting, fast], 90_000);
    expect(rows.map((r) => r.st.team.name)).toEqual(['Fast', 'Slow']);
    expect(rankTieSummary(rows, 0, 90_000)).toContain('Elapsed time (0:30 vs 1:00)');
  });

  it('explains the same order of tie breakers as the engine', () => {
    const base = team('A');
    expect(tieRule(base, team('B', { score: 350 }), 90_000)).toBeNull();
    expect(tieRule(base, team('B', { finished: false }), 90_000)).toContain('Finish status');
    expect(tieRule(base, team('B', { index: 7 }), 90_000)).toContain('Checkpoints solved');
    expect(tieRule(base, team('B', { finishedAt: 62_000 }), 90_000)).toContain('Elapsed time');
    expect(tieRule(base, team('B', { pings: 1 }), 90_000)).toContain('Hot-or-cold pings');
    expect(tieRule(base, team('B'), 90_000)).toContain('Team name');
  });
});

import { expect, it } from 'vitest';
import type { RunResults } from '../shared/api';
import { resultsCsv } from './PastRuns';

it('exports elapsed time, tie rule and point changes, while accepting older archived runs', () => {
  const run: RunResults = {
    title: 'Desk hunt', stops: 8, startedAt: 1000, endedAt: 70_000,
    teams: [
      { name: 'Fast', players: ['Ada'], score: 400, solved: 8, finished: true, finishedAt: 61_000, hintsUsed: 0,
        elapsedMs: 60_000, pings: 0, wrongTotal: 0, tieBreak: 'Compared with Slow: Elapsed time (1:00 vs 1:10).',
        breakdown: [{ label: 'First solved', pts: 50 }] },
      { name: 'Old', players: [], score: 350, solved: 7, finished: false, finishedAt: null, hintsUsed: 1 },
    ],
  };
  const csv = resultsCsv(run);
  expect(csv).toContain('Elapsed,Hints,Wrong answers,Pings,Tie breaker,Score breakdown');
  expect(csv).toContain('1:00,0,0,0,Compared with Slow');
  expect(csv).toContain('First solved');
  expect(csv).toContain('Old,,350,7 of 8,no,,,1,,,,');
});

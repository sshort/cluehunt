import { describe, expect, it } from 'vitest';
import { clueSteps } from './clueSteps';
import type { Hunt, Stop } from './types';

const answer = { prompt: 'Which?', accept: ['x'] };
const stop = (over: object) => ({ id: 'a', type: 'Sight', ...over }) as unknown as Stop;
const run = (s: Stop, found = false, challengeDone = false) =>
  clueSteps({ stops: [s, { id: 'end', type: 'Lockbox' }] } as unknown as Hunt, s, { found, challengeDone }).map((x) => [x.id, x.isDone]);

describe('clueSteps', () => {
  it('ticks the scan off and leaves the question', () => {
    expect(run(stop({ answer }))).toEqual([['find', false], ['answer', false]]);
    expect(run(stop({ answer }), true)).toEqual([['find', true], ['answer', false]]);
  });
  it('covers find, puzzle and question', () => {
    expect(run(stop({ type: 'QR', answer, challenge: { kind: 'dial' } }), true)).toEqual([['find', true], ['challenge', false], ['answer', false]]);
  });
  it('starts a mini-game at the game', () => {
    expect(run(stop({ type: 'Mini-game', answer, challenge: { kind: 'dial' } }), true, true)).toEqual([['challenge', true], ['answer', false]]);
  });
  it('shows nothing for one-step checkpoints and the finale', () => {
    expect(run(stop({}))).toEqual([]);
    expect(run(stop({ type: 'Clue', answer }))).toEqual([]);
    const end = stop({ answer });
    expect(clueSteps({ stops: [end] } as unknown as Hunt, end, { found: true, challengeDone: true })).toEqual([]);
  });
});

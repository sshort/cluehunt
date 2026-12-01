import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { bandFor } from './hotcold';
import { seedDB, seedHunt } from './seed';
import type { HuntEvent, Team } from './types';

const team: Team = { id: 't1', name: 'Team Test', code: 'TT-1', wave: 1, session: 'live' };
const T0 = 1_000_000;

function harness() {
  const hunt = seedHunt();
  const events: HuntEvent[] = [{ id: 'w', t: T0, kind: 'wave', session: 'live', data: { n: 1 } }];
  let t = T0;
  const state = () => {
    const ss = E.sessionState(events, 'live');
    return { ss, st: E.deriveTeam(hunt, team, events, ss) };
  };
  const push = (evs: E.NewEvent[], dt = 60_000) => {
    t += dt;
    evs.forEach((e, i) => events.push({ ...e, id: `e${events.length}`, t: t + i, session: 'live' }));
  };
  return { hunt, events, state, push, now: () => t };
}

describe('engine', () => {
  it('seed hunt has 12 stops and combination 7319', () => {
    const hunt = seedHunt();
    expect(hunt.stops).toHaveLength(12);
    expect(E.combination(hunt)).toBe('7319');
    expect(new Set(hunt.stops.map((s) => s.code)).size).toBe(12);
  });

  it('plays the whole Sedgeford hunt end to end', () => {
    const h = harness();
    const answers: Record<string, string> = { drawing: '7', 'ww-sitting': '3', bar: '1', lake: '9' };
    for (let i = 0; i < h.hunt.stops.length - 1; i++) {
      const stop = h.hunt.stops[i];
      const { ss, st } = h.state();
      expect(st.stop?.id).toBe(stop.id);
      const r = E.submitCode(h.hunt, st, ss, `https://hunt.example/t/${stop.code}`, 'p1');
      h.push(r.events);
      if (stop.answer) {
        expect(r.kind).toBe('found');
        const s2 = h.state();
        h.push(E.submitAnswer(h.hunt, s2.st, s2.ss, answers[stop.id], 'p1').events);
      } else {
        expect(r.kind).toBe('solved');
      }
    }
    const { ss, st } = h.state();
    expect(st.digits.map((d) => d.digit).join('')).toBe('7319');
    expect(E.tryFinale(h.hunt, st, ss, '7391', 'p1').ok).toBe(false);
    h.push(E.tryFinale(h.hunt, st, ss, '7319', 'p1').events);
    const end = h.state().st;
    expect(end.finished).toBe(true);
    expect(end.score).toBe(12 * 50);
  });

  it('rejects codes for later stops and reports earlier ones as already found', () => {
    const h = harness();
    let { ss, st } = h.state();
    expect(E.submitCode(h.hunt, st, ss, 'SNK-02', 'p1').kind).toBe('later');
    expect(E.submitCode(h.hunt, st, ss, 'nope', 'p1').kind).toBe('unknown');
    h.push(E.submitCode(h.hunt, st, ss, 'kit 01', 'p1').events); // forgiving manual entry
    ({ ss, st } = h.state());
    expect(st.index).toBe(1);
    expect(E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1').kind).toBe('already');
  });

  it('requires finding a stop before its answer counts, and penalises wrong answers', () => {
    const h = harness();
    // jump to the drawing room (index 2)
    h.push([{ kind: 'solved', teamId: 't1', stopId: 'kitchen' }, { kind: 'solved', teamId: 't1', stopId: 'snooker' }]);
    let { ss, st } = h.state();
    expect(E.submitAnswer(h.hunt, st, ss, '7', 'p1').kind).toBe('not-found');
    h.push(E.submitCode(h.hunt, st, ss, 'DRW-03', 'p1').events);
    ({ ss, st } = h.state());
    const wrong = E.submitAnswer(h.hunt, st, ss, '8', 'p1');
    expect(wrong.kind).toBe('wrong');
    h.push(wrong.events);
    ({ ss, st } = h.state());
    expect(st.score).toBe(100 - 5);
  });

  it('charges tiered hint costs, and GM grants are free', () => {
    const h = harness();
    let { ss, st } = h.state();
    h.push(E.revealHint(h.hunt, st, ss, 'p1').events); // free
    ({ ss, st } = h.state());
    h.push([{ kind: 'gm_hint', teamId: 't1', stopId: st.stop!.id }]); // tier 2, free
    ({ ss, st } = h.state());
    h.push(E.revealHint(h.hunt, st, ss, 'p1').events); // tier 3, −25
    ({ ss, st } = h.state());
    expect(st.hintsShown).toBe(3);
    expect(st.score).toBe(-25);
    expect(E.revealHint(h.hunt, st, ss, 'p1').ok).toBe(false);
  });

  it('blocks play while paused and before the wave starts', () => {
    const h = harness();
    h.events.push({ id: 'p', t: T0 + 1, kind: 'pause', session: 'live' });
    let { ss, st } = h.state();
    expect(E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1').kind).toBe('blocked');
    const waiting = E.deriveTeam(h.hunt, { ...team, wave: 2 }, h.events, ss);
    expect(waiting.started).toBe(false);
    h.events.push({ id: 'r', t: T0 + 2, kind: 'resume', session: 'live' });
    ({ ss, st } = h.state());
    expect(E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1').kind).toBe('solved');
  });

  it('unlocks hot or cold after the per-stop delay, or early by GM', () => {
    const h = harness();
    const pool = h.hunt.stops.findIndex((s) => s.id === 'pool');
    h.push(h.hunt.stops.slice(0, pool).map((s) => ({ kind: 'solved' as const, teamId: 't1', stopId: s.id })));
    const { st } = h.state();
    const arrived = st.arrivedAt!;
    expect(E.hotColdStatus(st, arrived + 60_000)).toMatchObject({ available: false, reason: 'locked' });
    expect(E.hotColdStatus(st, arrived + 4 * 60_000).available).toBe(true);
    h.push([{ kind: 'gm_hotcold', teamId: 't1', stopId: 'pool' }], 1000);
    expect(E.hotColdStatus(h.state().st, arrived + 2000).available).toBe(true);
    const indoor = E.deriveTeam(h.hunt, team, h.events.slice(0, 1), E.sessionState(h.events.slice(0, 1), 'live'));
    expect(E.hotColdStatus(indoor, T0 + 3600_000)).toMatchObject({ available: false, reason: 'off' });
  });

  it('ranks by points, then time, then fewest pings', () => {
    const a = { team: { ...team, id: 'a', name: 'A' }, score: 100, finished: false, index: 2, startedAt: 0, finishedAt: null, pings: 3 } as unknown as E.TeamState;
    const b = { ...a, team: { ...team, id: 'b', name: 'B' }, pings: 1 } as E.TeamState;
    const c = { ...a, team: { ...team, id: 'c', name: 'C' }, score: 120 } as E.TeamState;
    expect(E.rankTeams([a, b, c], 1000).map((r) => r.st.team.id)).toEqual(['c', 'b', 'a']);
  });

  it('seed DB produces flagged live teams and a complete dry run', () => {
    const now = Date.now();
    const db = seedDB(now);
    const hunt = db.versions[0].hunt;
    const live = E.sessionState(db.events, 'live');
    const states = db.teams.filter((t) => t.session === 'live').map((t) => E.deriveTeam(hunt, t, db.events, live));
    expect(states.some((s) => E.isFlagged(hunt, s, now))).toBe(true);
    const test = E.sessionState(db.events, 'test');
    const tStates = db.teams.filter((t) => t.session === 'test').map((t) => E.deriveTeam(hunt, t, db.events, test));
    expect(tStates.every((s) => s.finished)).toBe(true);
    expect(E.stopReport(hunt, tStates).some((r) => r.verdict === 'Review')).toBe(true);
  });
});

describe('hot or cold bands', () => {
  it('scales zones with the target circle', () => {
    expect(bandFor(100, 30)).toBe('Cold');
    expect(bandFor(45, 30)).toBe('Warm');
    expect(bandFor(20, 30)).toBe('Hot');
    expect(bandFor(10, 30)).toBe('In the area');
  });
});

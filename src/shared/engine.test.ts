import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import * as E from './engine';
import { exportHunt, parseHuntFile } from './io';
import { bandFor } from './hotcold';
import { seedDB, seedHunt } from '../../test/fixtures/sedgeford';
import { sealHunt } from './seal';
import type { Hunt, HuntEvent, Stop, Team } from './types';

const team: Team = { id: 't1', name: 'Team Test', code: 'TT-1', wave: 1, session: 'live' };
const T0 = 1_000_000;

function harness() {
  const hunt = seedHunt();
  hunt.phases = []; // phase times are tested separately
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
      let r: { kind: string; events: E.NewEvent[] } = E.submitCode(h.hunt, st, ss, `https://hunt.example/t/${stop.code}`, 'p1');
      h.push(r.events);
      if (stop.challenge) {
        expect(r.kind).toBe('challenge');
        const s1 = h.state();
        r = E.submitChallenge(h.hunt, s1.st, s1.ss, C.solve(stop.challenge, stop.code), 'p1');
        h.push(r.events);
        expect(r.kind).toBe(stop.answer ? 'cleared' : 'solved');
      }
      if (stop.answer) {
        if (!stop.challenge) expect(r.kind).toBe('found');
        const s2 = h.state();
        h.push(E.submitAnswer(h.hunt, s2.st, s2.ss, answers[stop.id], 'p1').events);
      } else if (!stop.challenge) {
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

  it('ties each point won or lost to its checkpoint, for the checkpoint-done page', () => {
    const h = harness();
    const stop = h.hunt.stops[0];
    let { ss, st } = h.state();
    h.push(E.revealHint(h.hunt, st, ss, 'p1').events);
    h.push(E.revealHint(h.hunt, h.state().st, h.state().ss, 'p1').events);
    ({ ss, st } = h.state());
    h.push(E.submitCode(h.hunt, st, ss, stop.code, 'p1').events);
    if (stop.challenge) {
      ({ ss, st } = h.state());
      h.push(E.submitChallenge(h.hunt, st, ss, C.solve(stop.challenge, stop.code), 'p1').events);
    }
    if (stop.answer) {
      ({ ss, st } = h.state());
      h.push(E.submitAnswer(h.hunt, st, ss, 'surely not this', 'p1').events);
    }
    const end = h.state().st;
    const lines = end.breakdown.filter((b) => b.stopId === stop.id);
    expect(lines.length).toBe(end.breakdown.length);
    expect(lines.reduce((a, b) => a + b.pts, 0)).toBe(end.score);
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

  it('lets a mini-game stop unlock directly from the clue without scanning a code', () => {
    const h = harness();
    h.hunt.stops[0].type = 'Mini-game';
    h.hunt.stops[0].challenge = { ...C.defaultChallenge('cryptex'), word: 'NOEL' };
    const { ss, st } = h.state();
    expect(st.found).toBe(false);
    expect(st.challengeDone).toBe(false);
    expect(E.submitChallenge(h.hunt, st, ss, { kind: 'cryptex', code: 'WRONG' }, 'p1').kind).toBe('wrong');
    const result = E.submitChallenge(h.hunt, st, ss, { kind: 'cryptex', code: 'NOEL' }, 'p1');
    expect(result.kind).toBe('solved');
    expect(result.events.map((e) => e.kind)).toEqual(['found', 'challenge', 'solved']);
    h.push(result.events);
    expect(h.state().st.index).toBe(1);
  });

  it('lets a Mini-game final stop finish without opening the separate Lockbox finale', () => {
    const h = harness();
    h.hunt.stops = [h.hunt.stops[0]];
    h.hunt.stops[0].type = 'Mini-game';
    h.hunt.stops[0].challenge = { ...C.defaultChallenge('cryptex'), word: 'GIFT' };
    expect(E.finaleIndex(h.hunt)).toBe(-1);
    const { ss, st } = h.state();
    const result = E.submitChallenge(h.hunt, st, ss, { kind: 'cryptex', code: 'GIFT' }, 'p1');
    expect(result.kind).toBe('solved');
    h.push(result.events);
    expect(h.state().st.finished).toBe(true);
  });

  it('uses a configurable cryptex code or a generated code of the chosen length', () => {
    const custom = { ...C.defaultChallenge('cryptex'), word: 'SLEIGH' };
    expect(C.cryptexCode(custom, 'ANY')).toBe('SLEIGH');
    expect(C.verify(custom, 'ANY', { kind: 'cryptex', code: 'sleigh' })).toBe(true);
    expect(C.verify(custom, 'ANY', { kind: 'cryptex', code: 'OPEN' })).toBe(false);
    for (const tumblers of [3, 4, 5, 6, 7, 8]) {
      const c = { ...C.defaultChallenge('cryptex'), tumblers };
      expect(C.cryptexCode(c, 'CODE-1')).toHaveLength(tumblers);
      expect(C.verify(c, 'CODE-1', C.solve(c, 'CODE-1'))).toBe(true);
    }
  });

  it('keeps Mini-game stop type and its cryptex code through hunt export and import', () => {
    const hunt = seedHunt();
    hunt.stops[0].type = 'Mini-game';
    hunt.stops[0].challenge = { ...C.defaultChallenge('cryptex'), word: 'NORTH' };
    const imported = parseHuntFile(exportHunt(hunt), hunt);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.hunt.stops[0].type).toBe('Mini-game');
    expect(imported.hunt.stops[0].challenge).toMatchObject({ kind: 'cryptex', word: 'NORTH' });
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
    expect(h.hunt.stops[pool].hotCold.unlockMin * 60).toBe(30); // 30 seconds
    expect(E.hotColdStatus(st, arrived + 20_000)).toMatchObject({ available: false, reason: 'locked', unlocksInMs: 10_000 });
    expect(E.hotColdStatus(st, arrived + 30_000).available).toBe(true);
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

  it('End hunt stops the clocks and the attention flags; Undo end starts them again', () => {
    const h = harness();
    h.push([{ kind: 'help', teamId: 't1', stopId: h.hunt.stops[0].id }]);
    const end = T0 + 40 * 60_000;
    const later = end + 3 * 3600_000;
    const at = (events: HuntEvent[]) => E.deriveTeam(h.hunt, team, events, E.sessionState(events, 'live'));
    const running = at(h.events);
    expect(E.isFlagged(h.hunt, running, end)).toBe(true);
    const ended: HuntEvent[] = [...h.events, { id: 'end1', t: end, kind: 'end', session: 'live' }, { id: 'end2', t: end + 60_000, kind: 'end', session: 'live' }];
    const st = at(ended);
    expect(E.minutesAtStop(st, later)).toBe(E.minutesAtStop(running, end));
    expect(E.elapsedMs(st, later)).toBe(E.elapsedMs(running, end));
    expect(E.isFlagged(h.hunt, st, later)).toBe(false);
    const undone = at([...ended, { id: 'un', t: later, kind: 'unend', session: 'live', data: { undoes: ['end1', 'end2'] } }]);
    expect(E.elapsedMs(undone, later)).toBe(E.elapsedMs(running, later));
    expect(E.isFlagged(h.hunt, undone, later)).toBe(true);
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

  it('a challenge must be solved, with moves the server can replay, before the stop proceeds', () => {
    const h = harness();
    h.push([{ kind: 'solved', teamId: 't1', stopId: 'kitchen' }]); // now at the snooker room (switch puzzle)
    let { ss, st } = h.state();
    const stop = h.hunt.stops[1];
    const r = E.submitCode(h.hunt, st, ss, 'SNK-02', 'p1');
    expect(r.kind).toBe('challenge');
    h.push(r.events);
    ({ ss, st } = h.state());
    expect(st.found).toBe(true);
    expect(st.challengeDone).toBe(false);
    // scanning again just reopens the challenge
    expect(E.submitCode(h.hunt, st, ss, 'SNK-02', 'p1').kind).toBe('challenge');
    expect(E.submitChallenge(h.hunt, st, ss, { kind: 'switches', presses: [] }, 'p1').kind).toBe('wrong');
    expect(E.submitChallenge(h.hunt, st, ss, { kind: 'button', heldMs: 9999 }, 'p1').kind).toBe('wrong');
    const ok = E.submitChallenge(h.hunt, st, ss, C.solve(stop.challenge!, stop.code), 'p1');
    expect(ok.kind).toBe('solved');
    h.push(ok.events);
    expect(h.state().st.index).toBe(2);
  });

  it('generates solvable, non-trivial puzzles for every kind', () => {
    for (const k of C.CHALLENGE_KINDS) {
      for (const code of ['AAA-1', 'SNK-02', 'CON-04', 'X']) {
        for (const size of [2, 3, 4, 5, 6, 7, 8]) {
          const c = { ...C.defaultChallenge(k.kind), size };
          expect(C.verify(c, code, C.solve(c, code))).toBe(true);
          if (k.kind === 'switches') expect(C.switchStart(c, code).every(Boolean)).toBe(false);
          if (k.kind === 'jigsaw') expect(C.jigsawStart(c, code).every((v, i) => v === i)).toBe(false);
        }
      }
    }
    const b = C.defaultChallenge('button');
    expect(C.verify(b, 'X', { kind: 'button', heldMs: 1000 })).toBe(false);
  });

  it('generates a deterministic marble board and replays its route', () => {
    const c = { ...C.defaultChallenge('marble'), size: 5 };
    const board = C.marbleBoard(c, 'CON-04');
    expect(C.marbleBoard(c, 'CON-04')).toEqual(board);
    expect(board.open[board.start]).toBe(true);
    expect(board.open[board.goal]).toBe(true);
    const route = C.marbleSolution(board);
    expect(route).not.toBeNull();
    expect(route!.length).toBeGreaterThanOrEqual(4);
    expect(route!.filter((dir, i) => i > 0 && dir !== route![i - 1]).length).toBeGreaterThanOrEqual(3);
    expect(C.verify(c, 'CON-04', { kind: 'marble', moves: route! })).toBe(true);
    expect(C.verify(c, 'CON-04', { kind: 'marble', moves: [] })).toBe(false);
    expect(C.verify(c, 'CON-04', { kind: 'marble', moves: [...route!, route![0]] })).toBe(false);
    expect(C.verify(c, 'CON-04', { kind: 'marble', moves: ['up'] })).toBe(false);
    expect(C.marbleRollMs({ ...c, rollSpeed: 1 })).toBeGreaterThan(C.marbleRollMs({ ...c, rollSpeed: 5 }));
    expect(C.marbleSpeedLabel({ ...c, rollSpeed: 5 })).toBe('Fastest');
    expect(C.marbleSpeed({ ...c, rollSpeed: 0 })).toBe(1);
    expect(C.marbleSpeed({ ...c, rollSpeed: 9 })).toBe(5);
  });

  it('lets a marble turn at the next open cell instead of sliding to a wall', () => {
    const board: C.MarbleBoard = { n: 3, open: Array(9).fill(true), start: 0, goal: 8 };
    expect(C.marbleStep(board, 0, 'right')).toBe(1);
    expect(C.marbleStep(board, 1, 'down')).toBe(4);
    expect(C.marbleStep(board, 1, 'up')).toBeNull();
    expect(C.marbleSolution(board)).toHaveLength(4);
  });

  it('keeps the marble settings through export and import', () => {
    const hunt = seedHunt(0);
    hunt.stops[0].challenge = { ...C.defaultChallenge('marble'), size: 6, allowTilt: false, rollSpeed: 1 };
    const r = parseHuntFile(exportHunt(hunt), hunt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hunt.stops[0].challenge).toMatchObject({ kind: 'marble', size: 6, allowTilt: false, rollSpeed: 1 });
  });

  it('cipher wheel: decodes the host word or a generated one, and checks letters only', () => {
    const c = { ...C.defaultChallenge('cipher'), word: 'Lucky Star', shift: 3 };
    expect(C.cipherWord(c, 'X')).toBe('LUCKY STAR');
    expect(C.cipherText(c, 'X')).toBe('OXFNB VWDU');
    expect(C.verify(c, 'X', { kind: 'cipher', text: 'lucky-star!' })).toBe(true);
    expect(C.verify(c, 'X', { kind: 'cipher', text: 'OXFNB VWDU' })).toBe(false);
    expect(C.verify(c, 'X', { kind: 'cipher', text: '' })).toBe(false);
    expect(C.verify(c, 'X', { kind: 'cipher', text: 'L'.repeat(200) })).toBe(false);
    expect(C.verify(c, 'X', { kind: 'cipher' } as unknown as C.Proof)).toBe(false);
    // Generated: deterministic, never shift 0, and the code differs from the word.
    const g = C.defaultChallenge('cipher');
    for (const code of ['AAA-1', 'SNK-02', 'CON-04']) {
      expect(C.cipherShift(g, code)).toBeGreaterThanOrEqual(1);
      expect(C.cipherShift(g, code)).toBeLessThanOrEqual(25);
      expect(C.cipherText(g, code)).toBe(C.cipherText(g, code));
      expect(C.cipherText(g, code)).not.toBe(C.cipherWord(g, code));
    }
    expect(C.cipherShift({ ...g, shift: 26 }, 'X')).not.toBe(0);
    expect(C.caesar(C.caesar('ZEBRA', 5), 21)).toBe('ZEBRA');
  });

  it('safe dial: opens on the combination in order and nothing else', () => {
    const own = { ...C.defaultChallenge('dial'), target: [12, 30, 7] };
    expect(C.dialCombo(own, 'X')).toEqual([12, 30, 7]);
    expect(C.dialTumblers(own)).toBe(3);
    expect(C.verify(own, 'X', { kind: 'dial', final: [12, 30, 7] })).toBe(true);
    expect(C.verify(own, 'X', { kind: 'dial', final: [30, 12, 7] })).toBe(false);
    expect(C.verify(own, 'X', { kind: 'dial', final: [12, 30] })).toBe(false);
    expect(C.verify(own, 'X', { kind: 'dial', final: 'nope' } as unknown as C.Proof)).toBe(false);
    for (const tumblers of [1, 2, 4, 9]) {
      const c = { ...C.defaultChallenge('dial'), tumblers };
      const combo = C.dialCombo(c, 'SNK-02');
      expect(combo).toEqual(C.dialCombo(c, 'SNK-02'));
      expect(combo.length).toBe(Math.min(5, Math.max(2, tumblers)));
      expect(combo[0]).not.toBe(0);
      combo.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(C.DIAL_NUMBERS);
        if (i) expect(v).not.toBe(combo[i - 1]);
      });
    }
  });

  it('keeps the cipher and dial settings through export and import, and cleans bad values', () => {
    const hunt = seedHunt(0);
    hunt.stops[0].challenge = { ...C.defaultChallenge('cipher'), word: 'GOLD', shift: 7, showKey: false };
    hunt.stops[1].challenge = { ...C.defaultChallenge('dial'), target: [5, 25, 15, 35], clicks: false };
    const r = parseHuntFile(exportHunt(hunt), hunt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hunt.stops[0].challenge).toMatchObject({ kind: 'cipher', word: 'GOLD', shift: 7, showKey: false });
    expect(r.hunt.stops[1].challenge).toMatchObject({ kind: 'dial', target: [5, 25, 15, 35], clicks: false });
    const bad = JSON.stringify({
      stops: [
        { name: 'A', code: 'A-1', challenge: { kind: 'cipher', title: 'C', word: 'h3llo, w0rld!', shift: 99 } },
        { name: 'B', code: 'B-1', challenge: { kind: 'dial', title: 'D', target: [99, -4, 3, 4, 5, 6, 7], tumblers: 12 } },
      ],
    });
    const b = parseHuntFile(bad, hunt);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.hunt.stops[0].challenge).toMatchObject({ word: 'HLLO WRLD', shift: 25 });
    expect(b.hunt.stops[1].challenge).toMatchObject({ target: [39, 0, 3, 4, 5], tumblers: 5 });
  });

  it('exports and re-imports a hunt file without losing stops or challenges', () => {
    const db = seedDB();
    const text = exportHunt(db.draft, db.setup, db.kit);
    const r = parseHuntFile(text, db.draft);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hunt).toEqual(db.draft);
    expect(r.setup).toHaveLength(db.setup.length);
    expect(r.kit).toEqual(db.kit);
  });

  it('rejects broken hunt files and repairs small problems with warnings', () => {
    const base = seedHunt();
    expect(parseHuntFile('nope', base).ok).toBe(false);
    expect(parseHuntFile('{"stops":[]}', base).ok).toBe(false);
    expect(parseHuntFile(JSON.stringify({ stops: [{ name: 'A', code: 'X1' }, { name: 'B', code: 'x1' }] }), base).ok).toBe(false);
    const r = parseHuntFile(JSON.stringify({ stops: [{ name: 'A', code: 'a-1', type: 'Laser', challenge: { kind: 'maze' } }] }), base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hunt.stops[0]).toMatchObject({ code: 'A-1', type: 'QR', hints: ['', '', ''] });
    expect(r.hunt.stops[0].challenge).toBeUndefined();
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  describe('phases', () => {
    const at = (d: number, h: number, m = 0) => new Date(2027, 5, d, h, m).getTime(); // June 2027, local time
    const base = { id: 'g', name: 'The Grounds', beforeMsg: 'Soon!', betweenMsg: 'Speeches.', afterMsg: 'Dark now.' };

    it('opens and closes on a start and end date', () => {
      const p = { ...base, start: '2027-06-12T18:00', end: '2027-06-12T23:00' };
      expect(E.phaseState(p, at(12, 17, 59))).toBe('before');
      expect(E.phaseState(p, at(12, 18))).toBe('open');
      expect(E.phaseState(p, at(12, 23))).toBe('after');
      expect(E.nextOpening(p, at(12, 9))).toBe(at(12, 18));
      expect(E.phaseState({ ...base }, at(1, 1))).toBe('open'); // no limits
    });

    it('supports several daily windows, including one past midnight', () => {
      const p = { ...base, start: '2027-06-11T00:00', end: '2027-06-14T12:00', daily: [{ from: '10:00', to: '12:00' }, { from: '22:00', to: '01:00' }] };
      expect(E.phaseState(p, at(12, 11))).toBe('open');
      expect(E.phaseState(p, at(12, 13))).toBe('between');
      expect(E.nextOpening(p, at(12, 13))).toBe(at(12, 22));
      expect(E.phaseState(p, at(13, 0, 30))).toBe('open'); // still in the 22:00–01:00 window
      expect(E.nextOpening(p, at(13, 2))).toBe(at(13, 10));
      expect(E.phaseState(p, at(14, 13))).toBe('after');
      // after the last window before the end date: closed for good
      expect(E.phaseState(p, at(14, 12, 30))).toBe('after');
    });

    it('opens at the start time when it lands inside a daily window', () => {
      const p = { ...base, start: '2027-06-12T11:00', daily: [{ from: '10:00', to: '12:00' }] };
      expect(E.nextOpening(p, at(12, 9))).toBe(at(12, 11));
      expect(E.phaseState(p, at(12, 9))).toBe('before');
    });

    it('a closed phase blocks its links, clues and answers with its message; null time ignores it', () => {
      const h = harness();
      h.hunt.phases = [{ ...base, id: 'house', start: '2027-06-12T18:00', daily: [{ from: '18:00', to: '19:45' }, { from: '20:00', to: '23:00' }] }];
      const { ss, st } = h.state();
      const before = E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1', at(12, 17));
      expect(before.kind).toBe('closed');
      if (before.kind === 'closed') expect(before.block.message).toBe('The Grounds opens at 18:00. Soon!');
      const between = E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1', at(12, 19, 50));
      expect(between.kind === 'closed' && between.block.message).toBe('The Grounds opens again at 20:00. Speeches.');
      expect(E.revealHint(h.hunt, st, ss, 'p1', at(12, 19, 50)).ok).toBe(false);
      expect(E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1', at(12, 18, 30)).kind).toBe('solved');
      expect(E.submitCode(h.hunt, st, ss, 'KIT-01', 'p1', null).kind).toBe('solved');
    });
  });

  describe('stop GPS: planned while building, confirmed on site', () => {
    it('reads the stop location, falling back to the legacy hot-or-cold target as an estimate', () => {
      const hunt = seedHunt();
      const pool = hunt.stops.find((s) => s.id === 'pool')!;
      expect(E.stopGps(pool)?.by).toBe('estimate');
      expect(E.plannedGps(pool)).toBeUndefined();
      const legacy = { ...pool, gps: undefined, hotCold: { ...pool.hotCold, lat: 52.9, lng: 0.55 } };
      expect(E.stopGps(legacy)).toEqual({ lat: 52.9, lng: 0.55, by: 'estimate' });
      expect(E.plannedGps({ ...pool, gps: { lat: 52.9, lng: 0.55, by: 'walk' } })?.by).toBe('walk');
    });

    it('confirms a setup reading near the plan and flags one that is far off', () => {
      const plan = { lat: 52.9112, lng: 0.5531, acc: 6, by: 'walk' as const };
      const near = E.compareToPlan(plan, { lat: 52.91128, lng: 0.5531, acc: 8 }); // ~9 m
      expect(near.within).toBe(true);
      const far = E.compareToPlan(plan, { lat: 52.9118, lng: 0.5531, acc: 8 }); // ~67 m
      expect(far.within).toBe(false);
      expect(far.distM).toBeGreaterThan(60);
      expect(E.confirmToleranceM(plan, 100)).toBe(40); // capped
    });

    it('an unresolved mismatch keeps the setup GPS step open', () => {
      const item = { id: 'i', item: 'QR', code: 'POL-08', stopId: 'pool', spot: '', route: 'Grounds', status: 'Verified' as const, gps: { lat: 1, lng: 1, acc: 5 } };
      expect(E.gpsDone({ ...item, gpsCheck: { outcome: 'mismatch', distM: 50 } })).toBe(false);
      expect(E.gpsDone({ ...item, gpsCheck: { outcome: 'updated', distM: 50 } })).toBe(true);
      expect(E.gpsDone({ ...item, gps: undefined, gpsSkipped: true })).toBe(true);
      expect(E.signalAt(item)).toBeNull();
      expect(E.signalAt({ ...item, signal: { ms: 120, at: 1 } })).toEqual({ level: 'good', text: 'Good signal (120 ms)' });
      expect(E.signalAt({ ...item, signal: { ms: 2300, at: 1 } })).toEqual({ level: 'weak', text: 'Weak signal (2.3 s)' });
      expect(E.signalAt({ ...item, signal: { ms: null, at: 1 } })?.level).toBe('none');
    });

    it('imports stop locations, including old files that kept them on hot or cold', () => {
      const base = seedHunt();
      const r = parseHuntFile(JSON.stringify({ stops: [
        { name: 'A', code: 'A1', gps: { lat: 52.9, lng: 0.55, acc: 4, by: 'walk' } },
        { name: 'B', code: 'B1', hotCold: { enabled: true, lat: 52.8, lng: 0.5 } },
        { name: 'C', code: 'C1', gps: { lat: 999, lng: 0 } },
      ] }), base);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.hunt.stops[0].gps).toEqual({ lat: 52.9, lng: 0.55, acc: 4, by: 'walk' });
      expect(r.hunt.stops[1].gps).toEqual({ lat: 52.8, lng: 0.5, by: 'manual' });
      expect(r.hunt.stops[2].gps).toBeUndefined();
    });
  });
});

describe('Games Master quick messages', () => {
  it('fills {team} and {stop}, case-insensitively, and leaves unknown ones', () => {
    expect(E.fillMessage('{team}, look around {Stop}!', { team: 'Team Ivy', stop: 'Snooker Room' })).toBe('Team Ivy, look around Snooker Room!');
    expect(E.fillMessage('Hi {team} at {stop}', { team: 'Team Ivy' })).toBe('Hi Team Ivy at {stop}');
    expect(E.fillMessage('{nope} stays', { team: 'X' })).toBe('{nope} stays');
    expect(E.fillMessage('Look around {checkpoint}', { stop: 'the Library' })).toBe('Look around the Library'); // the newer name
    expect(E.unfilledPlaceholders('At {Checkpoint}', {})).toEqual(['checkpoint']);
  });

  it('reports placeholders an announcement cannot fill', () => {
    expect(E.unfilledPlaceholders('{team} at {stop} and {team}', {})).toEqual(['team', 'stop']);
    expect(E.unfilledPlaceholders('{team} at {stop}', { team: 'A', stop: 'B' })).toEqual([]);
    expect(E.unfilledPlaceholders('No placeholders', {})).toEqual([]);
  });

  it('seeds messages for teams and for everyone, and keeps them through export and import', () => {
    const hunt = seedHunt(0);
    const qm = hunt.quickMessages ?? [];
    expect(qm.some((m) => m.for === 'team')).toBe(true);
    expect(qm.some((m) => m.for === 'all')).toBe(true);
    expect(qm.filter((m) => m.for === 'all').every((m) => E.unfilledPlaceholders(m.text, {}).length === 0)).toBe(true);
    const r = parseHuntFile(exportHunt(hunt), hunt);
    expect(r.ok && r.hunt.quickMessages).toEqual(qm);
  });

  it('drops empty imported messages and defaults unknown audiences to a team', () => {
    const base = seedHunt(0);
    const file = JSON.parse(exportHunt(base));
    file.hunt.quickMessages = [{ label: 'A', text: 'Hello', for: 'everyone' }, { label: 'Empty', text: '  ' }];
    const r = parseHuntFile(JSON.stringify(file), base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hunt.quickMessages).toEqual([{ id: 'qm-1', label: 'A', text: 'Hello', for: 'team' }]);
    expect(r.warnings.some((w) => w.includes('no text'))).toBe(true);
  });
});

describe('the hunt’s time limit', () => {
  const MIN = 60_000;
  const started = (startedAt: number | null, finished = false) => ({ startedAt, finished }) as E.TeamState;
  it('counts down from the wave’s start, with warnings at 15 and 5 minutes and time up', () => {
    const hunt = { ...seedHunt(), timeLimitMin: 60 };
    const st = started(1_000_000);
    expect(E.timeLeftMs(hunt, st, 1_000_000 + 30 * MIN)).toBe(30 * MIN);
    expect(E.countdownStage(E.timeLeftMs(hunt, st, 1_000_000 + 30 * MIN))).toBe(null);
    expect(E.countdownStage(15 * MIN)).toBe(15);
    expect(E.countdownStage(6 * MIN)).toBe(15);
    expect(E.countdownStage(5 * MIN)).toBe(5);
    expect(E.countdownStage(1)).toBe(5);
    expect(E.countdownStage(0)).toBe('up');
    expect(E.countdownStage(-MIN)).toBe('up');
  });
  it('has no countdown without a limit, before the start, or once finished', () => {
    expect(E.timeLeftMs(seedHunt(), started(1), 2)).toBe(null);
    expect(E.timeLeftMs({ ...seedHunt(), timeLimitMin: 60 }, started(null), 2)).toBe(null);
    expect(E.timeLeftMs({ ...seedHunt(), timeLimitMin: 60 }, started(1, true), 2)).toBe(null);
    expect(E.countdownStage(null)).toBe(null);
  });
  it('travels in the hunt file', () => {
    const hunt = { ...seedHunt(), timeLimitMin: 75 };
    const withLimit = parseHuntFile(exportHunt(hunt), seedHunt());
    const without = parseHuntFile(exportHunt(seedHunt()), seedHunt());
    expect(withLimit.ok && without.ok).toBe(true);
    if (!withLimit.ok || !without.ok) return;
    expect(withLimit.hunt.timeLimitMin).toBe(75);
    expect(without.hunt.timeLimitMin).toBeUndefined();
  });
});

describe('deviceNeeds', () => {
  const stop = (over: Partial<Stop>): Stop => ({ ...seedHunt().stops[0], type: 'Live staff', gps: undefined, sight: undefined, hotCold: { enabled: false, unlockMin: 0, radiusM: 20 }, ...over });
  const hunt = (stops: Stop[], features?: Hunt['features']) => ({ ...seedHunt(), stops, features });
  const gps = { lat: 52.9, lng: 0.6, by: 'walk' as const };

  it('asks for nothing when no checkpoint scans or has a GPS target', () => {
    expect(E.deviceNeeds(hunt([stop({}), stop({ type: 'Hidden cache', gps })]))).toEqual({ camera: false, location: false });
  });
  it('asks for the camera for scanned or recognised checkpoints', () => {
    expect(E.deviceNeeds(hunt([stop({ type: 'QR' })])).camera).toBe(true);
    expect(E.deviceNeeds(hunt([stop({ type: 'Photo' })])).camera).toBe(true);
  });
  it('asks for location only where hot or cold has a target', () => {
    expect(E.deviceNeeds(hunt([stop({ hotCold: { enabled: true, unlockMin: 0, radiusM: 20 } })])).location).toBe(false);
    expect(E.deviceNeeds(hunt([stop({ gps, hotCold: { enabled: true, unlockMin: 0, radiusM: 20 } })])).location).toBe(true);
    expect(E.deviceNeeds(hunt([stop({ gps, hotCold: { enabled: true, unlockMin: 0, radiusM: 20 } })], { hotCold: false })).location).toBe(false);
  });
  it('a preview without stops carries its answer', () => {
    expect(E.deviceNeeds({ ...seedHunt(), stops: [], needs: { camera: true, location: false } })).toEqual({ camera: true, location: false });
  });
});

describe('a link mini-game on the finale Lockbox', () => {
  it('is ignored: the finale goes straight to the number cryptex', () => {
    const hunt = seedHunt();
    hunt.phases = [];
    const fin = E.finaleIndex(hunt);
    hunt.stops[fin] = { ...hunt.stops[fin], challenge: C.defaultChallenge('cryptex') };
    expect(E.linkChallenge(hunt, fin)).toBeUndefined();
    const events: HuntEvent[] = [{ id: 'w', t: T0, kind: 'wave', session: 'live', data: { n: 1 } }];
    const session = E.sessionState(events, 'live');
    // Walk to the finale with GM unlocks, then open the cryptex without any mini-game.
    for (let i = 0; i < fin; i++) events.push({ id: `u${i}`, t: T0 + 1 + i, kind: 'gm_unlock', session: 'live', teamId: team.id, stopId: hunt.stops[i].id });
    const st = E.deriveTeam(hunt, team, events, E.sessionState(events, 'live'));
    expect(st.index).toBe(fin);
    expect(st.challengeDone).toBe(true);
    expect(E.tryFinale(hunt, st, session, E.combination(hunt), 'p1', null).ok).toBe(true);
  });
});

describe('Event day (Games Master)', () => {
  const ev = (t: number, data: Record<string, unknown>, session: 'live' | 'test' = 'live'): HuntEvent => ({ id: `d${t}`, t, kind: 'day', session, data });
  it('falls back to what the hunt says, then the latest live setting wins', () => {
    const hunt = { ...seedHunt(), couple: 'Old hosts', date: 'Then', windowStart: '18:00', windowEnd: '20:00', hideTopAfter: '21:00', timeLimitMin: 90 };
    expect(E.eventDay(hunt, [])).toMatchObject({ hosts: 'Old hosts', windowEnd: '20:00', timeLimitMin: 90 });
    const evs = [ev(2, { hosts: 'B', windowStart: '19:00', windowEnd: '21:00' }), ev(1, { hosts: 'A' }), ev(3, { hosts: 'T' }, 'test')];
    expect(E.eventDay(hunt, evs)).toEqual({ hosts: 'B', date: '', windowStart: '19:00', windowEnd: '21:00', hideTopAfter: '', timeLimitMin: 0, waves: false });
  });
  it('starts everyone together unless the Games Master turns waves on', () => {
    expect(E.cleanDay({}).waves).toBe(false);
    expect(E.cleanDay({ waves: 'yes' }).waves).toBe(false);
    expect(E.eventDay(seedHunt(), [ev(1, { waves: true })]).waves).toBe(true);
  });
  it('puts a team from a printed code in the next wave, or with waves off in the running one', () => {
    expect(E.printedTeamWave(0, true, false)).toBe(1);
    expect(E.printedTeamWave(2, true, false)).toBe(3);
    expect(E.printedTeamWave(0, false, false)).toBe(1);
    expect(E.printedTeamWave(2, false, false)).toBe(2); // starts as it joins
    expect(E.printedTeamWave(2, false, true)).toBe(3); // still needs a Builder team: waits
  });
  it('hides the top three at the set time, else 15 minutes before the window ends, else never', () => {
    const base = E.cleanDay({});
    expect(E.hideTopAt(base)).toBe('');
    expect(E.hideTopAt({ ...base, windowEnd: '20:00' })).toBe('19:45');
    expect(E.hideTopAt({ ...base, windowEnd: '00:10' })).toBe('23:55');
    expect(E.hideTopAt({ ...base, windowEnd: '20:00', hideTopAfter: '19:00' })).toBe('19:00');
    const at = (hm: string) => new Date(`2026-12-19T${hm}:00`).getTime();
    expect(E.topThreeHidden(base, false, at('23:00'))).toBe(false);
    expect(E.topThreeHidden({ ...base, windowEnd: '20:00' }, false, at('19:50'))).toBe(true);
    expect(E.topThreeHidden({ ...base, windowEnd: '20:00' }, false, at('19:40'))).toBe(false);
    expect(E.topThreeHidden({ ...base, windowEnd: '20:00' }, true, at('19:50'))).toBe(false);
  });
});

describe('a real lock at the finale', () => {
  /** A team at the finale, every other checkpoint unlocked by the Games Master. */
  function atFinale(lock?: Stop['lock'], word?: string) {
    const h = harness();
    const fin = h.hunt.stops[E.finaleIndex(h.hunt)];
    if (lock) fin.lock = lock;
    if (word) fin.answer = { value: word, match: 'exact', prompt: 'The word inside' };
    for (let i = 0; i < h.hunt.stops.length - 1; i++) h.push([{ kind: 'gm_unlock', teamId: team.id, stopId: h.hunt.stops[i].id, data: { reason: 'test' } }]);
    const { st } = h.state();
    expect(st.index).toBe(E.finaleIndex(h.hunt));
    return h;
  }

  it('finishes with the code on the phone by default, and with finish: code', () => {
    for (const lock of [undefined, { kind: 'padlock' as const, finish: 'code' as const, wheels: 4 }]) {
      const h = atFinale(lock);
      const { ss, st } = h.state();
      expect(E.lockName(h.hunt)).toBe(lock ? 'padlock' : 'cryptex');
      const r = E.tryFinale(h.hunt, st, ss, E.combination(h.hunt), 'p1');
      expect(r.ok).toBe(true);
      h.push(r.events);
      expect(h.state().st.finished).toBe(true);
    }
  });

  it('finish: word needs the word from inside, not the code', () => {
    const h = atFinale({ kind: 'cryptex', finish: 'word' }, 'TREASURE');
    const { ss, st } = h.state();
    expect(E.tryFinale(h.hunt, st, ss, E.combination(h.hunt), 'p1').ok).toBe(false);
    expect(E.submitAnswer(h.hunt, st, ss, 'gold', 'p1').kind).toBe('wrong');
    const r = E.submitAnswer(h.hunt, st, ss, 'treasure', 'p1');
    expect(r.kind).toBe('solved');
    h.push(r.events);
    expect(h.state().st.finished).toBe(true);
  });

  it('finish: word works on a player’s sealed copy', () => {
    const h = atFinale({ kind: 'padlock', finish: 'word' }, 'TREASURE');
    const sealed = sealHunt(h.hunt, 'salt', '');
    const { ss, st } = h.state();
    expect(E.submitAnswer(sealed, E.deriveTeam(sealed, team, h.events, ss), ss, 'Treasure', 'p1').kind).toBe('solved');
    expect(E.submitAnswer(sealed, E.deriveTeam(sealed, team, h.events, ss), ss, 'chest', 'p1').kind).toBe('wrong');
    expect(st.finished).toBe(false);
  });

  it('finish: host: players can’t finish themselves; the Games Master’s unlock does', () => {
    const h = atFinale({ kind: 'padlock', finish: 'host' });
    const { ss, st } = h.state();
    const r = E.tryFinale(h.hunt, st, ss, E.combination(h.hunt), 'p1');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/host/);
    h.push([{ kind: 'gm_unlock', teamId: team.id, stopId: st.stop!.id, data: { reason: 'opened the padlock' } }]);
    expect(h.state().st.finished).toBe(true);
  });

  it('keeps the lock in hunt files, only on the finale', () => {
    const hunt = seedHunt();
    hunt.stops.at(-1)!.lock = { kind: 'padlock', wheels: 4, finish: 'host' };
    hunt.stops[0].lock = { kind: 'cryptex', finish: 'code' };
    const r = parseHuntFile(exportHunt(hunt), seedHunt());
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.stops.at(-1)!.lock).toEqual({ kind: 'padlock', wheels: 4, finish: 'host' });
    expect(r.hunt.stops[0].lock).toBeUndefined();
  });
});

describe('a second lock on the box: the first team gets the cryptex, later teams a padlock code', () => {
  const t2: Team = { id: 't2', name: 'Team Two', code: 'TT-2', wave: 1, session: 'live' };
  const t3: Team = { id: 't3', name: 'Team Three', code: 'TT-3', wave: 1, session: 'test' };
  /** Two teams (and one in the test session); `order` says who reaches the finale first. */
  function race(order: Team[]) {
    const h = harness();
    h.hunt.stops[E.finaleIndex(h.hunt)].lock = { kind: 'cryptex', finish: 'host', second: { code: '347' } };
    for (const tm of order) {
      for (let i = 0; i < h.hunt.stops.length - 1; i++) h.push([{ kind: 'gm_unlock', teamId: tm.id, stopId: h.hunt.stops[i].id, data: {} }]);
    }
    const states = () => {
      const ss = E.sessionState(h.events, 'live');
      return [team, t2, t3].map((tm) => E.deriveTeam(h.hunt, tm, h.events, E.sessionState(h.events, tm.session) ?? ss));
    };
    const lockOf = (tm: Team) => { const all = states(); return E.finaleLock(h.hunt, all.find((s) => s.team.id === tm.id)!, all); };
    return { ...h, states, lockOf };
  }

  it('gives the first team to arrive the first lock and every later team the second', () => {
    const r = race([t2, team]);
    expect(r.lockOf(t2)).toBe('first');
    expect(r.lockOf(team)).toBe('second');
  });

  it('decides nothing before a team arrives, and a team alone so far has the first lock', () => {
    const r = race([team]);
    expect(r.lockOf(team)).toBe('first');
    expect(r.lockOf(t2)).toBeNull();
  });

  it('only races teams of the same session', () => {
    const r = race([t3, team]);
    expect(r.lockOf(team)).toBe('first');
  });

  it('lets the Games Master swap who has which lock', () => {
    const r = race([t2, team]);
    r.push([{ kind: 'gm_lock', teamId: team.id, data: { lock: 'first' } }]);
    expect(r.lockOf(team)).toBe('first');
    expect(r.lockOf(t2)).toBe('second');
    r.push([{ kind: 'gm_lock', teamId: team.id, data: { lock: null } }]);
    expect(r.lockOf(team)).toBe('second');
  });

  it('has no race without a second lock', () => {
    const r = race([t2, team]);
    delete r.hunt.stops[E.finaleIndex(r.hunt)].lock!.second;
    expect(r.lockOf(team)).toBeNull();
  });

  it('gives the padlock code for the combination only, on the organiser’s copy and the sealed one', () => {
    const r = race([team]);
    const combo = E.combination(r.hunt);
    expect(E.secondLockCode(r.hunt, combo)).toBe('347');
    expect(E.secondLockCode(r.hunt, '0000')).toBeNull();
    const sealed = sealHunt(r.hunt, 'salt', combo);
    expect(JSON.stringify(sealed)).not.toContain('"347"');
    expect(sealed.stops.at(-1)!.lock!.second!.code).toBe('');
    expect(E.secondLockCode(sealed, combo)).toBe('347');
    expect(E.secondLockCode(sealed, '0000')).toBeNull();
  });

  it('opens with the mystery word on letter wheels, in any case', () => {
    const hunt = seedHunt();
    const fin = hunt.stops.at(-1)!;
    fin.opensWith = 'word';
    fin.lock = { kind: 'cryptex', finish: 'host', second: { code: '0912' } };
    hunt.mysteryWord = { word: 'JINGLE', stopId: fin.id };
    expect(E.secondLockCode(hunt, 'jingle')).toBe('0912');
    expect(E.secondLockCode(sealHunt(hunt, 'g1', 'JINGLE'), 'Jingle')).toBe('0912');
    expect(E.secondLockCode(sealHunt(hunt, 'g1', 'JINGLE'), 'JUNGLE')).toBeNull();
  });

  it('takes a safe-style code of up to six two-digit numbers, sealed with its dashes', () => {
    expect(E.cleanSecondLockCode('12 34, 5')).toBe('12-34-5');
    expect(E.cleanSecondLockCode('7 – 14 – 21')).toBe('7-14-21');
    for (const ok of ['347', '12-34-56', '7-4', '1-2-3-4-5-6']) expect(E.SECOND_LOCK_CODE.test(ok)).toBe(true);
    for (const bad of ['', '7', '123-4', '12-34-', '1-2-3-4-5-6-7', '12345678901']) expect(E.SECOND_LOCK_CODE.test(bad)).toBe(false);
    expect(E.secondLockCodeText('12-4-56')).toBe('12 – 4 – 56');
    const hunt = seedHunt();
    hunt.stops.at(-1)!.lock = { kind: 'cryptex', finish: 'host', second: { code: '12-4-56' } };
    const combo = E.combination(hunt);
    const sealed = sealHunt(hunt, 'salt', combo);
    expect(JSON.stringify(sealed)).not.toContain('12-4-56');
    expect(E.secondLockCode(sealed, combo)).toBe('12-4-56');
    const r = parseHuntFile(exportHunt(hunt), seedHunt());
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.stops.at(-1)!.lock!.second).toEqual({ code: '12-4-56' });
  });

  it('keeps the second lock in hunt files', () => {
    const hunt = seedHunt();
    hunt.stops.at(-1)!.lock = { kind: 'cryptex', finish: 'host', second: { code: '347' } };
    const r = parseHuntFile(exportHunt(hunt), seedHunt());
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.stops.at(-1)!.lock!.second).toEqual({ code: '347' });
  });
});

describe('checkpoints the Games Master checks', () => {
  /** A harness whose first checkpoint is scan-only and checked by the Games Master. */
  function checked() {
    const h = harness();
    const s0 = h.hunt.stops[0];
    s0.gmCheck = true;
    s0.challenge = undefined;
    delete s0.answer;
    return { h, s0 };
  }
  const solveFirst = (h: ReturnType<typeof harness>, s0: Stop) => {
    const { ss, st } = h.state();
    const r = E.submitCode(h.hunt, st, ss, s0.code, 'p1');
    expect(r.kind).toBe('solved');
    h.push(r.events);
  };

  it('holds a solve until the Games Master approves it, then gives the points and moves on', () => {
    const { h, s0 } = checked();
    solveFirst(h, s0);
    let { ss, st } = h.state();
    expect(st.index).toBe(0);
    expect(st.score).toBe(0);
    expect(st.awaiting?.stopId).toBe(s0.id);
    expect(st.awaiting?.by).toBe('p1');
    expect(E.isFlagged(h.hunt, st, h.now())).toBe(true);
    // Nothing more from the phone while it waits: no second solve, no paid hint.
    expect(E.blockReason(st, ss)).toMatch(/Games Master/);
    expect(E.revealHint(h.hunt, st, ss, 'p1').ok).toBe(false);
    expect(E.submitCode(h.hunt, st, ss, s0.code, 'p1').kind).toBe('blocked');
    h.push([{ kind: 'gm_approve', teamId: team.id, stopId: s0.id }]);
    ({ ss, st } = h.state());
    expect(st.awaiting).toBeNull();
    expect(st.index).toBe(1);
    expect(st.score).toBe(h.hunt.scoring.solvePts);
    expect(st.solved[0]).toMatchObject({ stopId: s0.id, by: 'p1', viaGm: false });
    expect(st.arrivedAt).toBe(h.now()); // the next checkpoint starts at the approval
    expect(E.blockReason(st, ss)).toBeNull();
  });

  it('sends a team back to solve it again, and a stray approval does nothing', () => {
    const { h, s0 } = checked();
    h.push([{ kind: 'gm_approve', teamId: team.id, stopId: s0.id }]); // nothing waiting yet
    expect(h.state().st.index).toBe(0);
    solveFirst(h, s0);
    h.push([{ kind: 'gm_reject', teamId: team.id, stopId: s0.id, data: { reason: 'Finish the jigsaw' } }]);
    let { st } = h.state();
    expect(st.awaiting).toBeNull();
    expect(st.sentBack).toMatchObject({ reason: 'Finish the jigsaw' });
    expect(st.index).toBe(0);
    expect(st.score).toBe(0);
    solveFirst(h, s0);
    ({ st } = h.state());
    expect(st.awaiting?.stopId).toBe(s0.id);
    h.push([{ kind: 'gm_approve', teamId: team.id, stopId: s0.id }]);
    ({ st } = h.state());
    expect(st.index).toBe(1);
    expect(st.sentBack).toBeNull();
    expect(st.solved).toHaveLength(1);
  });

  it('a GM unlock still moves a waiting team on', () => {
    const { h, s0 } = checked();
    solveFirst(h, s0);
    h.push([{ kind: 'gm_unlock', teamId: team.id, stopId: s0.id, data: { reason: 'test' } }]);
    const { st } = h.state();
    expect(st.awaiting).toBeNull();
    expect(st.index).toBe(1);
  });

  it('credits the solver on the players’ leaderboard only once approved', () => {
    const { h, s0 } = checked();
    const players = [{ id: 'p1', name: 'Ann', teamId: team.id }];
    solveFirst(h, s0);
    expect(E.rankPlayers(h.hunt, players, [team], h.events, 'live')[0]).toMatchObject({ pts: 0, solves: 0 });
    h.push([{ kind: 'gm_reject', teamId: team.id, stopId: s0.id }]);
    solveFirst(h, s0);
    h.push([{ kind: 'gm_approve', teamId: team.id, stopId: s0.id }]);
    expect(E.rankPlayers(h.hunt, players, [team], h.events, 'live')[0]).toMatchObject({ pts: h.hunt.scoring.solvePts, solves: 1 });
  });
});

describe('Games Master points', () => {
  it('adds and takes away points at any time, with the reason in the breakdown', () => {
    const h = harness();
    h.push([{ kind: 'gm_points', teamId: team.id, data: { pts: 15, reason: 'Best costume' } }]);
    h.push([{ kind: 'gm_points', teamId: team.id, data: { pts: -4 } }]);
    const { st } = h.state();
    expect(st.score).toBe(11);
    expect(st.breakdown).toEqual([
      { label: 'Games Master: Best costume', pts: 15 },
      { label: 'Games Master adjustment', pts: -4 },
    ]);
  });

  it('ignores points that aren’t a whole, non-zero number within the limit', () => {
    for (const pts of [0, 1.5, '5', E.MAX_GM_POINTS + 1, -E.MAX_GM_POINTS - 1, Number.NaN, undefined]) {
      expect(E.gmPointsData({ pts })).toBeNull();
      const h = harness();
      h.push([{ kind: 'gm_points', teamId: team.id, data: { pts } }]);
      expect(h.state().st.score).toBe(0);
    }
    expect(E.gmPointsData({ pts: -3, reason: `  ${'x'.repeat(300)} ` })).toEqual({ pts: -3, reason: 'x'.repeat(200) });
  });

  it('counts after a team has finished, and moves it on the leaderboard', () => {
    const h = harness();
    for (let i = 0; i < h.hunt.stops.length; i++) h.push([{ kind: 'gm_unlock', teamId: team.id, stopId: h.hunt.stops[i].id, data: {} }]);
    const before = h.state().st;
    expect(before.finished).toBe(true);
    h.push([{ kind: 'gm_points', teamId: team.id, data: { pts: -100, reason: 'Late back' } }]);
    expect(h.state().st.score).toBe(before.score - 100);
  });
});

describe('the day in one line', () => {
  it('says only what is set', () => {
    expect(E.daySummary(E.cleanDay({}))).toBe('no time limit · everyone starts together');
    expect(E.daySummary(E.cleanDay({ hosts: 'Sam & Alex', date: 'Sat 19 December', windowStart: '14:00', windowEnd: '16:00', timeLimitMin: 90, waves: true })))
      .toBe('Sam & Alex · Sat 19 December · 14:00–16:00 · 90 minutes · starts in waves');
  });
});

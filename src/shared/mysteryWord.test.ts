// The mystery word ("Letters from Santa"): some checkpoints give letters, a later one asks for the word.
import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import { clueSetPublishProblem } from './clueSets';
import * as E from './engine';
import { parseHuntFile } from './io';
import { dealLetters, letterStops, mysteryWordProblem, spreadStops, syncMysteryWord } from './mysteryWord';
import { sealHunt } from './seal';
import { seedHunt } from '../../test/fixtures/sedgeford';
import type { Hunt, HuntEvent, Team } from './types';

const team: Team = { id: 't1', name: 'Team Test', code: 'TT-1', wave: 1, session: 'live' };

/** The Sedgeford hunt with SNOW asked for at the fire pit (checkpoint 10), its letters at 4 of the 9 before it. */
function hunt(): Hunt {
  const h = seedHunt();
  h.phases = [];
  h.mysteryWord = { word: 'snow', stopId: 'firepit' };
  const at = (id: string, letter: string) => { h.stops.find((s) => s.id === id)!.letter = letter; };
  at('kitchen', 'W'); at('drawing', 'O'); at('ww-hall', 'S'); at('pool', 'N');
  return syncMysteryWord(h);
}

/** Play every checkpoint but the finale on `copy`, answering from `answers`. */
function playThrough(copy: Hunt, answers: Record<string, string>) {
  const events: HuntEvent[] = [{ id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } }];
  let t = 1;
  const state = () => { const ss = E.sessionState(events, 'live'); return { ss, st: E.deriveTeam(copy, team, events, ss) }; };
  const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: (t += 1000), session: 'live' }));
  for (const stop of copy.stops.slice(0, -1)) {
    let s = state();
    push(E.submitCode(copy, s.st, s.ss, stop.code, 'p1').events);
    if (stop.challenge) { s = state(); push(E.submitChallenge(copy, s.st, s.ss, C.solve(stop.challenge, stop.code), 'p1').events); }
    if (stop.answer) {
      s = state();
      const r = E.submitAnswer(copy, s.st, s.ss, answers[stop.id], 'p1');
      expect(r.kind, stop.id).toBe('solved');
      push(r.events);
    }
  }
  return { state, events };
}

describe('mystery word', () => {
  it('asks for the word at its checkpoint and is ready to publish', () => {
    const h = hunt();
    expect(h.stops.find((s) => s.id === 'firepit')!.answer).toMatchObject({ value: 'snow', match: 'exact' });
    expect(mysteryWordProblem(h)).toBeNull();
    expect(clueSetPublishProblem(h)).toBeNull();
  });

  it('hides the letters and the word on phones, and they open as teams play', () => {
    const h = hunt();
    const copy = sealHunt(h, 'game-123', E.combination(h));
    const json = JSON.stringify(copy);
    expect(json).not.toMatch(/"letter"/);
    expect(json).not.toMatch(/snow/i);
    expect(copy.mysteryWord).toEqual({ word: '', stopId: 'firepit' });
    expect(copy.stops.filter(E.hasLetter).map((s) => s.id)).toEqual(['kitchen', 'drawing', 'ww-hall', 'pool']);
    const g = playThrough(copy, { drawing: '7', 'ww-sitting': '3', bar: '1', firepit: 'Snow!', lake: '9' });
    const { st } = g.state();
    expect(st.letters.map((l) => l.letter).join('')).toBe('WOSN');
    expect(st.digits.map((d) => d.digit).join('')).toBe('7319'); // digits still work alongside
    // The server, with the plain copy, agrees.
    expect(E.deriveTeam(h, team, g.events, E.sessionState(g.events, 'live')).letters.map((l) => l.letter).join('')).toBe('WOSN');
  });

  it('a Games Master unlock carries the letter', () => {
    const h = hunt();
    const copy = sealHunt(h, 'game-123', E.combination(h));
    const events: HuntEvent[] = [
      { id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } },
      { id: 'u', t: 2, kind: 'gm_unlock', session: 'live', teamId: team.id, stopId: 'kitchen', data: { letter: 'W' } },
    ];
    expect(E.deriveTeam(copy, team, events, E.sessionState(events, 'live')).letters.map((l) => l.letter)).toEqual(['W']);
  });

  it('refuses letters that don’t make the word, come too late, or a changed answer', () => {
    let h = hunt();
    delete h.stops.find((s) => s.id === 'pool')!.letter;
    expect(mysteryWordProblem(h)).toMatch(/Still to give: N/);
    h.stops.find((s) => s.id === 'pool')!.letter = 'X';
    expect(mysteryWordProblem(h)).toMatch(/Not in the word: X/);
    h = hunt();
    h.stops.find((s) => s.id === 'lake')!.letter = 'Q';
    expect(mysteryWordProblem(h)).toMatch(/Private Lake Viewpoint gives a letter after/);
    h = hunt();
    h.stops.find((s) => s.id === 'firepit')!.answer!.value = 'ice';
    expect(mysteryWordProblem(h)).toMatch(/answer must be SNOW/);
    h = hunt();
    h.routes = { rotate: true };
    expect(mysteryWordProblem(h)).toMatch(/rotated routes/);
    h = hunt();
    delete h.mysteryWord;
    expect(mysteryWordProblem(h)).toMatch(/no mystery word/);
  });

  it('deals the letters over chosen checkpoints, spread out and not in spelling order', () => {
    const h = hunt();
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const ids = spreadStops(h, 4, rand);
    expect(new Set(ids).size).toBe(4);
    expect(ids.every((id) => letterStops(h).some((s) => s.id === id))).toBe(true);
    for (let k = 0; k < 20; k++) {
      dealLetters(h, ids, rand);
      expect(h.stops.filter((s) => s.letter).map((s) => s.letter).join('')).not.toBe('SNOW');
      expect(mysteryWordProblem(h)).toBeNull();
    }
    expect(h.stops.filter((s) => s.letter).map((s) => s.id)).toEqual(h.stops.filter((s) => ids.includes(s.id)).map((s) => s.id));
  });

  it('survives a hunt file', () => {
    const r = parseHuntFile(JSON.stringify({ hunt: hunt() }), seedHunt());
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.mysteryWord).toEqual({ word: 'SNOW', stopId: 'firepit' });
    expect(r.hunt.stops.filter((s) => s.letter).map((s) => s.letter).join('')).toBe('WOSN');
  });

  describe('a finale with letter wheels', () => {
    /** SNOW opens the finale cryptex; no checkpoint gives a digit. */
    const wheels = (): Hunt => {
      const h = seedHunt();
      h.phases = [];
      for (const s of h.stops) delete s.digit;
      const fin = h.stops.at(-1)!;
      fin.opensWith = 'word';
      h.mysteryWord = { word: 'snow', stopId: fin.id };
      const at = (id: string, letter: string) => { h.stops.find((s) => s.id === id)!.letter = letter; };
      at('kitchen', 'W'); at('drawing', 'O'); at('ww-hall', 'S'); at('pool', 'N');
      return syncMysteryWord(h);
    };

    it('opens with the word, on the phone and sealed', () => {
      const h = wheels();
      expect(h.stops.at(-1)!.answer).toBeUndefined(); // the cryptex checks the word, not an answer box
      expect(E.combination(h)).toBe('SNOW');
      expect(mysteryWordProblem(h)).toBeNull();
      expect(clueSetPublishProblem(h)).toBeNull();
      const copy = sealHunt(h, 'game-123', E.combination(h));
      expect(JSON.stringify(copy)).not.toMatch(/snow/i);
      const g = playThrough(copy, { drawing: '7', 'ww-sitting': '3', bar: '1', lake: '9' });
      const { ss, st } = g.state();
      expect(st.letters.map((l) => l.letter).join('')).toBe('WOSN');
      const wrong = E.tryFinale(copy, st, ss, 'WONS', 'p1');
      expect(wrong).toMatchObject({ ok: false, reason: expect.stringMatching(/letters in another order/) });
      expect(E.tryFinale(copy, st, ss, 'snow', 'p1').ok).toBe(true);
    });

    it('works with rotated routes, as the finale stays last', () => {
      const h = wheels();
      h.routes = { rotate: true };
      expect(mysteryWordProblem(h)).toBeNull();
    });

    it('refuses digits, a missing word or a lock with the wrong number of wheels', () => {
      let h = wheels();
      h.stops[2].digit = 7;
      expect(mysteryWordProblem(h)).toMatch(/letter wheels, so the checkpoints’ digits aren’t used/);
      h = wheels();
      h.mysteryWord!.stopId = 'firepit';
      expect(mysteryWordProblem(h)).toMatch(/opens with the mystery word/);
      h = wheels();
      h.stops.at(-1)!.lock = { kind: 'cryptex', finish: 'code', wheels: 5 };
      expect(mysteryWordProblem(h)).toMatch(/5 letter wheels but SNOW has 4 letters/);
      h.stops.at(-1)!.lock!.wheels = 4;
      expect(mysteryWordProblem(h)).toBeNull();
    });

    it('survives a hunt file', () => {
      const r = parseHuntFile(JSON.stringify({ hunt: wheels() }), seedHunt());
      if (!r.ok) throw new Error(r.error);
      expect(r.hunt.stops.at(-1)!.opensWith).toBe('word');
      expect(E.combination(r.hunt)).toBe('SNOW');
    });
  });
});

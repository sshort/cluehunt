import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import * as E from './engine';
import { clueSetPublishProblem } from './clueSets';
import { exportHunt, parseHuntFile } from './io';
import { sealHunt, sha256Hex, unsealDigit } from './seal';
import { seedHunt } from '../../test/fixtures/sedgeford';
import type { Hunt, HuntEvent, Team } from './types';

const team: Team = { id: 't1', name: 'Team Test', code: 'TT-1', wave: 1, session: 'live' };

function sealed(hunt: Hunt): Hunt {
  return sealHunt(hunt, 'game-123', E.combination(hunt));
}

/** Play every stop on `hunt` (a sealed or plain copy), answering from `answers`. */
function playThrough(hunt: Hunt, answers: Record<string, string>) {
  const events: HuntEvent[] = [{ id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } }];
  let t = 1;
  const state = () => {
    const ss = E.sessionState(events, 'live');
    return { ss, st: E.deriveTeam(hunt, team, events, ss) };
  };
  const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: (t += 1000), session: 'live' }));
  for (let i = 0; i < hunt.stops.length - 1; i++) {
    const stop = hunt.stops[i];
    let s = state();
    push(E.submitCode(hunt, s.st, s.ss, stop.code, 'p1').events);
    if (stop.challenge) {
      s = state();
      push(E.submitChallenge(hunt, s.st, s.ss, C.solve(stop.challenge, stop.code), 'p1').events);
    }
    if (stop.answer) {
      s = state();
      const r = E.submitAnswer(hunt, s.st, s.ss, answers[stop.id], 'p1');
      expect(r.kind).toBe('solved');
      push(r.events);
    }
  }
  return { state, push, events };
}

describe('sealed players’ copy', () => {
  it('computes SHA-256 like node:crypto', () => {
    for (const text of ['', 'abc', 'x'.repeat(55), 'y'.repeat(64), 'zé🙂'.repeat(40)]) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });

  it('holds no answers, digits or combination in plain text', () => {
    const hunt = seedHunt();
    const copy = sealed(hunt);
    const json = JSON.stringify(copy);
    for (const s of hunt.stops) {
      if (s.answer && s.answer.value.length > 2) expect(json).not.toContain(`"${s.answer.value}"`);
      if (s.answer) expect(copy.stops.find((x) => x.id === s.id)!.answer!.value).toBe('');
      if (s.digit !== undefined) expect(copy.stops.find((x) => x.id === s.id)!.digit).toBeUndefined();
    }
    expect(json).not.toContain(E.combination(hunt));
    expect(copy.stops.filter(E.hasDigit)).toHaveLength(hunt.stops.filter(E.hasDigit).length);
    // Organisers' site plan stays with them; jigsaw pictures go to players.
    const withPics = { ...hunt, sitePlan: '/api/media/m_00000000-0000-0000-0000-000000000000', printables: [{ label: 'Hidden answer card', path: '/printables/christmas-present/christmas-present-insert-holly.svg' }], stops: hunt.stops.map((s) => (s.challenge?.kind === 'jigsaw' ? { ...s, challenge: { ...s.challenge, image: '/api/media/m_1' } } : s)) };
    const pc = sealed(withPics);
    expect(pc.sitePlan).toBeUndefined();
    expect(pc.printables).toBeUndefined();
    expect(pc.stops.find((s) => s.challenge?.kind === 'jigsaw')?.challenge?.image).toBe('/api/media/m_1');
    // The organiser's copy is untouched.
    expect(E.combination(hunt)).toBe('7319');
  });

  it('plays the whole hunt from the sealed copy: answers check offline and digits open', () => {
    const hunt = seedHunt();
    hunt.phases = [];
    const copy = sealed(hunt);
    const answers: Record<string, string> = { drawing: ' 7 ', 'ww-sitting': '3', bar: '1', lake: '9' };
    const g = playThrough(copy, answers);
    const { ss, st } = g.state();
    expect(st.digits.map((d) => d.digit).join('')).toBe('7319');
    expect(E.tryFinale(copy, st, ss, '7391', 'p1').ok).toBe(false);
    const ok = E.tryFinale(copy, st, ss, '7319', 'p1');
    expect(ok.ok).toBe(true);
    g.push(ok.events);
    expect(g.state().st.finished).toBe(true);
    // The server's copy agrees with every event the sealed phone made.
    const server = E.deriveTeam(hunt, team, g.events, E.sessionState(g.events, 'live'));
    expect(server.finished).toBe(true);
    expect(server.score).toBe(g.state().st.score);
  });

  it('rejects wrong answers, and accepts every form of a list answer', () => {
    const hunt = seedHunt();
    hunt.phases = [];
    const stop = hunt.stops.find((s) => s.answer)!;
    stop.answer = { value: 'Rose garden | the rose garden, roses', match: 'list', prompt: 'Where?' };
    stop.digit = 4;
    const copy = sealed(hunt);
    const sealedStop = copy.stops.find((s) => s.id === stop.id)!;
    for (const input of ['ROSE GARDEN!', 'the rose-garden', 'Roses']) {
      expect(E.checkAnswer(sealedStop.answer!, input, copy.seal!.salt)).toBe(true);
    }
    expect(E.checkAnswer(sealedStop.answer!, 'tulips', copy.seal!.salt)).toBe(false);
    expect(E.checkAnswer(sealedStop.answer!, 'roses')).toBe(false); // no salt, no match
    // Each accepted form opens the same digit.
    for (const input of ['rose garden', 'roses']) {
      const ev: HuntEvent = { id: 'x', t: 2, kind: 'solved', session: 'live', teamId: team.id, stopId: stop.id, data: { input } };
      const before = copy.stops.slice(0, copy.stops.indexOf(sealedStop)).map((s, i): HuntEvent => ({ id: `g${i}`, t: 1, kind: 'gm_unlock', session: 'live', teamId: team.id, stopId: s.id }));
      const evs: HuntEvent[] = [{ id: 'w', t: 0, kind: 'wave', session: 'live', data: { n: 1 } }, ...before, ev];
      const st = E.deriveTeam(copy, team, evs, E.sessionState(evs, 'live'));
      expect(st.digits.find((d) => d.stop.id === stop.id)?.digit).toBe(4);
    }
  });

  it('opens a scan-only stop’s digit with its code, and takes a GM unlock’s digit from the event', () => {
    const hunt = seedHunt();
    hunt.phases = [];
    hunt.stops[0].digit = 8; // first stop: scan only, no answer
    delete hunt.stops[0].answer;
    hunt.stops[0].challenge = undefined;
    const copy = sealed(hunt);
    expect(copy.stops[0].digit).toBeUndefined();
    const base: HuntEvent[] = [{ id: 'w', t: 0, kind: 'wave', session: 'live', data: { n: 1 } }];
    const scan: HuntEvent[] = [...base, { id: 's', t: 1, kind: 'solved', session: 'live', teamId: team.id, stopId: hunt.stops[0].id }];
    expect(E.deriveTeam(copy, team, scan, E.sessionState(scan, 'live')).digits[0]?.digit).toBe(8);
    const gm: HuntEvent[] = [...base, { id: 'g', t: 1, kind: 'gm_unlock', session: 'live', teamId: team.id, stopId: hunt.stops[0].id, data: { digit: 8 } }];
    expect(E.deriveTeam(copy, team, gm, E.sessionState(gm, 'live')).digits[0]?.digit).toBe(8);
  });
});

describe('a sealed checkpoint the Games Master checks', () => {
  it('opens its digit from the held answer once approved', () => {
    const hunt = seedHunt();
    hunt.phases = [];
    const stop = hunt.stops.find((s) => s.answer)!;
    stop.answer = { value: 'roses', match: 'exact', prompt: 'Where?' };
    stop.digit = 4;
    stop.gmCheck = true;
    const copy = sealed(hunt);
    const before = copy.stops.slice(0, copy.stops.findIndex((s) => s.id === stop.id)).map((s, i): HuntEvent => ({ id: `g${i}`, t: 1, kind: 'gm_unlock', session: 'live', teamId: team.id, stopId: s.id }));
    const evs: HuntEvent[] = [{ id: 'w', t: 0, kind: 'wave', session: 'live', data: { n: 1 } }, ...before, { id: 's', t: 2, kind: 'solved', session: 'live', teamId: team.id, stopId: stop.id, data: { input: 'roses' } }];
    expect(E.deriveTeam(copy, team, evs, E.sessionState(evs, 'live')).digits.find((d) => d.stop.id === stop.id)).toBeUndefined();
    evs.push({ id: 'a', t: 3, kind: 'gm_approve', session: 'live', teamId: team.id, stopId: stop.id });
    expect(E.deriveTeam(copy, team, evs, E.sessionState(evs, 'live')).digits.find((d) => d.stop.id === stop.id)?.digit).toBe(4);
  });
});

describe('any text', () => {
  const answer = { value: '', match: 'any' as const, prompt: 'What did you like best?' };
  const hunt = (() => { const h = seedHunt(0); h.stops[0].answer = answer; h.stops[0].digit = 7; return h; })();
  it('accepts anything typed but a blank, on the server and from a phone’s sealed copy', () => {
    const phone = sealHunt(hunt, 'g1', '123').stops[0].answer!;
    for (const [typed, ok] of [['The roses', true], ['42', true], ['!', true], ['🎄', true], ['日本', true], ['', false], ['   ', false]] as const) {
      expect(E.checkAnswer(answer, typed), typed).toBe(ok);
      expect(E.checkAnswer(phone, typed, 'g1'), typed).toBe(ok);
    }
  });
  it('still gives the checkpoint’s digit', () => {
    const phone = sealHunt(hunt, 'g1', '123').stops[0];
    expect(phone.digit).toBeUndefined();
    expect(unsealDigit(phone, 'g1', 'whatever we like')).toBe(7);
    expect(unsealDigit(phone, 'g1', ' ')).toBeNull();
  });
  it('is kept in a hunt file, for the default and a team', () => {
    const h = structuredClone(hunt);
    h.clueSets = [{ id: 'holly', name: 'Holly', overrides: { [h.stops[1].id]: { answer } } }];
    const back = parseHuntFile(exportHunt(h), h);
    if (!back.ok) throw new Error('not read');
    expect(back.hunt.stops[0].answer).toEqual(answer);
    expect(back.hunt.clueSets![0].overrides[h.stops[1].id].answer).toEqual(answer);
    expect(clueSetPublishProblem(h) ?? '').not.toMatch(/accepted answer/);
  });
});

import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { ALL_ON, effectiveHunt, featuresForStopType, featuresOf, featureWarnings, findItText, savedFeatures } from './features';
import { blankDB, blankHunt, copyDB } from './games';
import { exportHunt, parseHuntFile } from './io';
import { describe as fingerprint } from './photomatch';
import { seedDB, seedHunt } from '../../test/fixtures/sedgeford';
import type { Features, HuntEvent, PhotoRef, Stop, StopType, Team } from './types';

const team: Team = { id: 't1', name: 'Team Test', code: 'TT-1', wave: 1, session: 'live' };
const off = (over: Partial<Features>): Features => ({ ...ALL_ON, challenges: { ...ALL_ON.challenges }, ...over });

function play(hunt: ReturnType<typeof seedHunt>) {
  const events: HuntEvent[] = [{ id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } }];
  let t = 1;
  const state = () => {
    const ss = E.sessionState(events, 'live');
    return { ss, st: E.deriveTeam(hunt, team, events, ss) };
  };
  const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: ++t, session: 'live' }));
  return { state, push };
}

describe('features', () => {
  it('enables a selected checkpoint type without changing unrelated features', () => {
    const base = off({ qr: false, staff: false, photo: false, sight: false, answers: false });
    expect(featuresForStopType(base, 'Photo')).toMatchObject({ photo: true, staff: false, qr: false });
    expect(featuresForStopType(base, 'Live staff')).toMatchObject({ staff: true, photo: false, qr: false });
    expect(featuresForStopType(base, 'Sight')).toMatchObject({ sight: true, photo: false, qr: false });
    expect(featuresForStopType(base, 'Clue')).toMatchObject({ answers: true, qr: false });
    expect(featuresForStopType(base, 'QR + NFC')).toMatchObject({ qr: true, nfc: true, photo: false });
    expect(base.photo).toBe(false);
  });
  it('treats anything unset as on', () => {
    expect(savedFeatures({})).toEqual(ALL_ON);
    expect(savedFeatures({ features: { nfc: false, hints: false, challenges: { jigsaw: false } } })).toMatchObject({ nfc: false, hints: false, qr: true, challenges: { jigsaw: false, button: true } });
  });

  it('works out how checkpoints are found from their types, whatever was switched', () => {
    const hunt = seedHunt(0);
    const only = (type: StopType, features = {}, answer?: Stop['answer']) => featuresOf({ features, stops: [{ ...hunt.stops[0], type, answer }] });
    const none = { qr: false, nfc: false, staff: false, cache: false, photo: false, sight: false };
    expect(only('QR + NFC', none)).toMatchObject({ ...none, qr: true, nfc: true });
    expect(only('Hidden cache', none)).toMatchObject({ ...none, qr: true, cache: true }); // its code can be a QR card
    expect(featuresOf({ features: { nfc: false }, stops: [] })).toMatchObject({ qr: true, nfc: false }); // a phone that hasn’t joined
    expect(only('Live staff')).toMatchObject({ ...none, staff: true });
    expect(only('Clue')).toMatchObject(none);
    // The scanner also reads spare cards, and answers in a QR code: the saved setting decides.
    expect(only('Sight')).toMatchObject({ ...none, qr: true, sight: true });
    expect(only('Sight', none)).toMatchObject({ ...none, sight: true });
    expect(only('Clue', {}, hunt.stops[0].answer ?? { value: 'x', match: 'exact', prompt: '' }).qr).toBe(true);
    expect(only('Clue', { hints: false, teams: false })).toMatchObject({ hints: false, teams: false, answers: true });
  });

  it('never strips a mini-game', () => {
    const hunt = seedHunt(0);
    hunt.features = { challenges: { jigsaw: false } };
    expect(effectiveHunt(hunt).stops.some((s) => s.challenge?.kind === 'jigsaw')).toBe(true);
  });

  it('words the find button by what’s in use', () => {
    expect(findItText(off({ nfc: false }))).toBe('Found it? Scan the code');
    expect(findItText(off({ qr: false, nfc: false }))).toBe('Found it? Enter the code');
    expect(findItText(ALL_ON, { type: 'Mini-game' } as never)).toBe('Play the mini-game');
  });

  it('strips switched-off features from the hunt players see, leaving the draft alone', () => {
    const hunt = seedHunt(0);
    hunt.features = off({ answers: false, cryptex: false, hotCold: false, phases: false });
    const eff = effectiveHunt(hunt);
    expect(eff.stops.some((s) => s.answer || s.digit !== undefined || s.phaseId || s.hotCold.enabled)).toBe(false);
    expect(eff.phases).toBeUndefined();
    expect(hunt.stops.some((s) => s.answer)).toBe(true); // the draft keeps them for when it's switched back on
    expect(featureWarnings(hunt).length).toBeGreaterThan(3);
    expect(featureWarnings(seedHunt(0))).toEqual([]);
  });

  it('without a cryptex, the last stop is an ordinary stop and finishes the hunt', () => {
    const seed = seedHunt(0);
    seed.stops.forEach((s) => { delete s.challenge; });
    const hunt = effectiveHunt({ ...seed, phases: [], features: off({ cryptex: false, answers: false }) });
    expect(E.finaleIndex(hunt)).toBe(-1);
    expect(E.stopLabel(hunt, hunt.stops.length - 1)).toBe(String(hunt.stops.length));
    const g = play(hunt);
    for (const stop of hunt.stops) {
      const { ss, st } = g.state();
      const r = E.submitCode(hunt, st, ss, stop.code, 'p1', null);
      expect(r.kind).toBe('solved');
      g.push(r.events);
    }
    const { ss, st } = g.state();
    expect(st.finished).toBe(true);
    expect(E.tryFinale(hunt, st, ss, '7319', 'p1', null).ok).toBe(false);
  });

  it('refuses hints when they are switched off', () => {
    const hunt = { ...seedHunt(0), phases: [], features: off({ hints: false }) };
    const { ss, st } = play(hunt).state();
    expect(E.revealHint(hunt, st, ss, 'p1', null)).toMatchObject({ ok: false, reason: 'This hunt has no hints.' });
  });

  it('keeps feature switches through export and import, dropping unknown ones', () => {
    const hunt = seedHunt(0);
    hunt.features = { nfc: false, hints: false, challenges: { sequence: false } };
    const file = JSON.parse(exportHunt(hunt));
    file.hunt.features.ar = true; // an old hunt's switch for something since removed
    file.hunt.features.qr = 'yes';
    const r = parseHuntFile(JSON.stringify(file), hunt);
    expect(r.ok && r.hunt.features).toEqual({ nfc: false, hints: false, challenges: { sequence: false } });
  });
});

describe('new games', () => {
  it('a blank game has a stop and a cryptex finale, a setup item per stop, and no teams', () => {
    const db = blankDB('Garden Party', ALL_ON, 0);
    expect(db.draft.title).toBe('Garden Party');
    expect(db.draft.stops.map((s) => s.type)).toEqual(['QR', 'Lockbox']);
    expect(E.combination(db.draft)).toBe('1');
    expect(db.setup.map((i) => i.status)).toEqual(['Not placed', 'Not placed']);
    expect(db.teams).toEqual([]);
    expect(db.versions).toEqual([]);
    expect(featureWarnings(db.draft)).toEqual([]);
  });

  it('a blank game follows its features: no cryptex, NFC only', () => {
    const hunt = blankHunt('', off({ qr: false, cryptex: false }));
    expect(hunt.title).toBe('New hunt');
    expect(hunt.stops.map((s) => s.type)).toEqual(['NFC', 'NFC']);
    expect(hunt.stops.some((s) => s.digit !== undefined)).toBe(false);
    expect(featureWarnings(hunt)).toEqual([]);
  });

  it('a blank Sight-only game starts with Sight checkpoints', () => {
    const hunt = blankHunt('', off({ qr: false, nfc: false, staff: false, cache: false, photo: false, sight: true, cryptex: false }));
    expect(hunt.stops.map((s) => s.type)).toEqual(['Sight', 'Sight']);
  });

  it('a copy keeps the hunt and kit, but no live run data or versions', () => {
    const src = seedDB(0);
    src.teams.push({ id: 'real', name: 'Team Real', code: 'REAL-01', wave: 1, session: 'live' });
    const db = copyDB(src, 'Second venue', off({ hints: false }), 0);
    expect(db.draft.title).toBe('Second venue');
    expect(db.draft.stops).toHaveLength(src.draft.stops.length);
    expect(db.draft.features?.hints).toBe(false);
    expect(db.teams).toEqual([]);
    expect(db.players).toEqual([]);
    expect(db.events).toEqual([]);
    expect(db.versions).toEqual([]);
    expect(db.kit.every((k) => !k.packed)).toBe(true);
    expect(src.draft.title).toBe('The Sedgeford Hunt'); // the original is untouched
  });
});

describe('photo stops', () => {
  const pic = (shade: number): PhotoRef => {
    const data = new Uint8ClampedArray(40 * 30 * 4).map((_, i) => (i % 4 === 3 ? 255 : ((i >> 2) % 40) * shade));
    return { sig: fingerprint({ data, width: 40, height: 30 }), aspect: 4 / 3, thumb: 'data:image/jpeg;base64,AAAA', label: 'p.jpg' };
  };
  const photoHunt = () => {
    const hunt = { ...seedHunt(0), phases: [] };
    hunt.stops[0] = { ...hunt.stops[0], type: 'Photo' as const, challenge: undefined, answer: undefined, photo: { target: pic(5), decoys: [pic(3), pic(2)], strictness: 'normal' as const } };
    return hunt;
  };

  it('a decoy is a wrong guess with the usual penalty; the target is found by its code', () => {
    const hunt = photoHunt();
    const g = play(hunt);
    let { ss, st } = g.state();
    const r = E.submitPhotoDecoy(hunt, st, ss, 1, 'p1', null);
    expect(r.kind).toBe('wrong');
    g.push(r.events);
    ({ ss, st } = g.state());
    expect(st.wrongTotal).toBe(1);
    expect(st.breakdown.at(-1)).toEqual({ label: `Wrong photo at ${hunt.stops[0].name}`, pts: -hunt.scoring.wrongPenalty, stopId: hunt.stops[0].id });
    expect(E.submitPhotoDecoy(hunt, st, ss, 9, 'p1', null).kind).toBe('ignored'); // no such decoy
    const found = E.submitCode(hunt, st, ss, hunt.stops[0].code, 'p1', null);
    expect(found.kind).toBe('solved');
    g.push(found.events);
    ({ ss, st } = g.state());
    expect(E.submitPhotoDecoy(hunt, st, ss, 0, 'p1', null).kind).toBe('ignored'); // not a Photo stop any more
  });

  it('are flagged in the Builder until they have a photo', () => {
    const hunt = photoHunt();
    expect(findItText(ALL_ON, hunt.stops[0])).toBe('Found it? Scan the photo');
    const noPhoto = photoHunt();
    delete noPhoto.stops[0].photo!.target;
    expect(featureWarnings(noPhoto)[0]).toMatch(/no photo yet/);
  });

  it('keeps photos through export and import, dropping broken fingerprints', () => {
    const hunt = photoHunt();
    const file = JSON.parse(exportHunt(hunt));
    file.hunt.stops[0].photo.decoys[1].sig.g = [1, 2, 3];
    file.hunt.stops[0].photo.strictness = 'extreme';
    const r = parseHuntFile(JSON.stringify(file), hunt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.hunt.stops[0].photo!;
    expect(p.target).toEqual(hunt.stops[0].photo!.target);
    expect(p.decoys).toHaveLength(1);
    expect(p.strictness).toBe('normal');
    expect(r.warnings.some((w) => /decoy/.test(w))).toBe(true);
  });
});

describe('Activity: a game or activity that isn’t in the app', () => {
  it('fills a Mini-game checkpoint, keeps through a hunt file, and is done with a tap', async () => {
    const { defaultChallenge, solve, verify } = await import('./challenges');
    const h = seedHunt(0);
    const stop = h.stops[1];
    stop.type = 'Mini-game';
    delete stop.challenge;
    expect(featureWarnings(h).join(' ')).toMatch(/Mini-game checkpoint with no game/);
    stop.challenge = { ...defaultChallenge('activity'), title: 'Domino Slalom', prompt: 'Build a run of dominoes round the baubles, then knock it down.' };
    expect(featureWarnings(h).join(' ')).not.toMatch(/no game/);
    const back = parseHuntFile(exportHunt(h), h);
    if (!back.ok) throw new Error('did not parse');
    expect(back.hunt.stops[1].challenge).toEqual(stop.challenge);
    expect(featuresOf(back.hunt).challenges.activity).toBe(true); // on in a hunt that listed its games before it existed
    expect(verify(stop.challenge, stop.code, solve(stop.challenge, stop.code))).toBe(true);
    expect(verify(stop.challenge, stop.code, { kind: 'button', heldMs: 9000 })).toBe(false);
  });
});

// Every example hunt file in hunts/ imports cleanly and can be played start to
// finish by one team: each code, each link puzzle, each answer and the cryptex.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { solve } from '../src/shared/challenges';
import * as E from '../src/shared/engine';
import { effectiveHunt } from '../src/shared/features';
import { blankHunt } from '../src/shared/games';
import { huntForClueSet } from '../src/shared/clueSets';
import { parseHuntFile } from '../src/shared/io';
import type { HuntEvent, Team } from '../src/shared/types';

const files = readdirSync('hunts').filter((f) => f.endsWith('.hunt.json'));
const team: Team = { id: 't1', name: 'Team Test', code: 'TEST-TEAM-0001', wave: 1, session: 'live' };

describe.each(['desk-general-knowledge', 'desk-computer-geeks'])('%s desk hunt', (name) => {
  const raw = JSON.parse(readFileSync(`hunts/${name}.hunt.json`, 'utf8'));
  const hunt = raw.hunt;

  it('has thirteen online checkpoints with web-sourced locks and a cracker near the end', () => {
    expect(hunt.stops).toHaveLength(13);
    expect(hunt.features.qr).toBe(false);
    expect(hunt.features.hotCold).toBe(false);
    expect(hunt.stops.map((s: { code: string }) => s.code)).toEqual(
      Array.from({ length: 13 }, (_, i) => `DESK-${String(i + 1).padStart(2, '0')}`),
    );
    expect(hunt.stops.flatMap((s: { type: string; challenge?: { kind: string } }, i: number) => s.type === 'Mini-game' ? [[i + 1, s.challenge?.kind]] : [])).toEqual([
      [4, 'dial'], [8, 'cryptex'], [12, 'cracker'],
    ]);
    expect(hunt.stops[3].challenge.target).toHaveLength(3);
    expect(hunt.stops[7].challenge.word).toMatch(/^[A-Z]{8}$/);
    for (const item of raw.setup ?? []) {
      expect(item.code).toBe(hunt.stops.find((s: { id: string }) => s.id === item.stopId)?.code);
    }
    for (const stop of hunt.stops) {
      expect(['Clue', 'Sight', 'Mini-game']).toContain(stop.type);
      expect(stop.clue).not.toMatch(/https?:\/\/|DESK-\d\d|Open:/);
      expect(stop.hints).toHaveLength(3);
      if (stop.challenge?.kind !== 'cracker') expect(stop.hints[2]).toMatch(/https?:\/\//);
      expect(stop.hotCold.enabled).toBe(false);
      expect(stop.gps).toBeUndefined();
      if (stop.type === 'Sight') expect(stop.hints[2]).toContain(stop.code);
    }
  });
});

describe('Christmas table and online hunt', () => {
  const raw = JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8'));
  const hunt = raw.hunt;

  it('has ten checkpoints, two teams, and a real letter cryptex opened with JINGLE', () => {
    expect(hunt.stops).toHaveLength(10);
    // The order changes as the hunt is tuned, so count the kinds; the cryptex is always last.
    expect(hunt.stops.map((s: { type: string }) => s.type).sort()).toEqual([
      'Clue', 'Lockbox', 'Mini-game', 'Mini-game', 'Mini-game', 'Mini-game', 'Mini-game', 'Sight', 'Sight', 'Sight',
    ]);
    expect(hunt.clueSets.map((c: { name: string }) => c.name)).toEqual(['Team Elves', 'Team Reindeers']);
    expect(hunt.stops.flatMap((s: { challenge?: { kind: string } }) => s.challenge?.kind ?? []).sort()).toEqual(['chimes', 'cracker', 'lights', 'sleigh', 'wrapping']);
    // No digits: six checkpoints give the letters of JINGLE, which the real cryptex's six letter wheels take.
    expect(hunt.stops.flatMap((s: { digit?: number }) => s.digit ?? [])).toEqual([]);
    expect(hunt.mysteryWord).toMatchObject({ word: 'JINGLE', stopId: 'gift-box' });
    expect(hunt.stops.flatMap((s: { letter?: string }) => s.letter ?? []).sort().join('')).toBe([...'JINGLE'].sort().join(''));
    const fin = hunt.stops.at(-1);
    expect(fin).toMatchObject({ opensWith: 'word', lock: { kind: 'cryptex', wheels: 6 } });
    // The Shadow Dome is a sliceform with each team's own answer; the Carol Code rings the start of
    // Hark! The Herald Angels Sing on the handbells, then asks which carol it was.
    const named = (name: string) => hunt.stops.find((s: { name: string }) => s.name === name);
    expect(named('The Shadow Dome')?.id).toBe('carols');
    expect(hunt.puzzles.find((p: { stopId: string }) => p.stopId === 'carols')?.kind).toBe('sliceform');
    expect(named('The Carol Code')).toMatchObject({ challenge: { kind: 'chimes', melody: 'hark' } });
  });

  it('keeps answer words out of player-facing clues', () => {
    for (const stop of hunt.stops as { clue: string; answer?: { value: string } }[]) {
      if (!stop.answer) continue;
      const clue = stop.clue.toLowerCase();
      for (const answer of stop.answer.value.split('|')) {
        expect(clue, answer).not.toContain(answer.trim().toLowerCase());
      }
    }
  });

  it('offers every Cricut SVG as a working Printables download', () => {
    expect(hunt.printables).toHaveLength(15);
    for (const file of hunt.printables as { label: string; path: string }[]) {
      expect(file.label).toMatch(/^Checkpoint [57] · /);
      expect(readFileSync(`public${file.path}`, 'utf8')).toContain('<svg');
    }
  });
});

describe('Christmas Cricut team grids', () => {
  const symbols = ['holly', 'bell', 'mitten', 'snowflake'];

  it('reveals STAR only for the matching mask and real decoy words otherwise', () => {
    const words = symbols.map((grid) => {
      const svg = readFileSync(`public/printables/christmas-carol/christmas-carol-grid-${grid}.svg`, 'utf8');
      const letters = new Map(Array.from(svg.matchAll(/<text x="(\d+)" y="(\d+)">([A-Z])<\/text>/g),
        ([, x, y, letter]) => [`${x},${y}`, letter]));
      expect(letters.size).toBe(16);
      return symbols.map((mask) => {
        const cut = readFileSync(`public/printables/christmas-carol/christmas-carol-mask-${mask}.svg`, 'utf8');
        const windows = Array.from(cut.matchAll(/M(\d+) (\d+)H(\d+)V(\d+)H\d+Z/g))
          .filter(([, x, , right]) => Number(right) - Number(x) === 12);
        expect(windows).toHaveLength(4);
        return windows.map(([, x, y]) => letters.get(`${Number(x) + 6},${Number(y) + 6}`)).join('');
      });
    });
    for (let grid = 0; grid < 4; grid++) {
      expect(words[grid][grid]).toBe('STAR');
      expect(new Set(words[grid])).toEqual(new Set(['STAR', 'NOEL', 'BELL', 'SNOW']));
    }
    for (let mask = 0; mask < 4; mask++) {
      expect(new Set(words.map((row) => row[mask]))).toEqual(new Set(['STAR', 'NOEL', 'BELL', 'SNOW']));
    }
  });
});

describe('Christmas fold-and-reveal present', () => {
  it('aligns four cut windows with each team’s answer and three real decoy words', () => {
    const net = readFileSync('public/printables/christmas-present/christmas-present-net.svg', 'utf8');
    const back = readFileSync('public/printables/christmas-present/christmas-present-insert-back.svg', 'utf8');
    expect(net).toContain('width="150mm" height="225mm"');
    expect(net).toContain('id="SCORE"');
    expect(net).toContain('<circle cx="75" cy="108" r="4"/>');
    expect(back).toContain('width="60mm" height="100mm"');

    const windows = Array.from(net.matchAll(/M(\d+) (\d+)H(\d+)V(\d+)H\d+Z/g))
      .filter(([, left, , right]) => Number(right) - Number(left) === 12);
    expect(windows.map(([, x, y]) => [Number(x) + 6, Number(y) + 6])).toEqual([
      [78, 120], [70, 140], [80, 160], [72, 180],
    ]);
    const seals = new Map(Array.from(back.matchAll(/<text x="(\d+)" y="21">([A-Z]+)<\/text>/g),
      ([, x, name]) => [name, Number(x)]));
    const teamFaces = { HOLLY: 'holly', BELL: 'bell', MITTEN: 'mitten', SNOW: 'snowflake' };
    for (const [teamSeal, fileSeal] of Object.entries(teamFaces)) {
      const front = readFileSync(`public/printables/christmas-present/christmas-present-insert-${fileSeal}.svg`, 'utf8');
      expect(front).toContain('width="60mm" height="100mm"');
      const pairs = new Map(Array.from(front.matchAll(/<text x="(\d+)" y="(\d+)">([A-Z]{2})<\/text>/g),
        ([, x, y, pair]) => [`${x},${y}`, pair]));
      expect(pairs.size).toBe(40); // four playable pairs plus six decoy pairs on each lower intervening row
      const revealed = (seal: string) => windows.map(([, x, y]) => {
        const frontX = 60 - seals.get(seal)!; // the two printed faces are glued back-to-back
        // Each cut window has its own horizontal offset from the tick. Players read the windows from the
        // back of the folded parcel, where left and right swap: a window right of the tick on the
        // wrapper's front shows letters left of the symbol's place on the letter side.
        const cardX = frontX - (Number(x) + 6 - 75);
        const cardY = Number(y) + 6 - 100; // the insert starts at the top score line
        return pairs.get(`${cardX},${cardY}`);
      }).join('');
      expect(revealed(teamSeal)).toBe('ENVELOPE');
      expect(new Set(Object.keys(teamFaces).map(revealed))).toEqual(new Set(['ENVELOPE', 'STOCKING', 'SNOWBALL', 'REINDEER']));
    }
  });
});

describe.each(files)('hunts/%s', (file) => {
  const text = readFileSync(`hunts/${file}`, 'utf8');
  const r = parseHuntFile(text, blankHunt('x'));
  if (!r.ok) throw new Error(r.error);

  it('imports without warnings and carries no live data', () => {
    expect(r.warnings).toEqual([]);
    const raw = JSON.parse(text);
    expect(raw.teams ?? raw.scheduled ?? raw.players ?? raw.events).toBeUndefined();
    expect((raw.setup ?? []).every((s: { status: string }) => s.status === 'Not placed')).toBe(true);
  });

  // With Builder teams, each team plays its own version; otherwise the default clues.
  const versions = r.hunt.clueSets?.length ? r.hunt.clueSets.map((c) => ({ name: c.name, id: c.id })) : [{ name: 'default clues', id: '' }];
  it.each(versions)('plays from the first stop to the open cryptex ($name)', ({ id }) => {
    const hunt = effectiveHunt(id ? huntForClueSet(r.hunt, { ...team, clueSetId: id }) : r.hunt);
    const events: HuntEvent[] = [{ id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } }];
    let t = 1;
    const state = () => {
      const ss = E.sessionState(events, 'live');
      return { ss, st: E.deriveTeam(hunt, team, events, ss) };
    };
    const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: ++t, session: 'live', teamId: team.id }));
    const digits: number[] = [];
    for (const stop of hunt.stops) {
      let { ss, st } = state();
      if (stop.type !== 'Clue') {
        const found = E.submitCode(hunt, st, ss, stop.code, 'p1', null);
        expect(['found', 'challenge', 'solved'], stop.name).toContain(found.kind);
        push(found.events);
      }
      if (stop.challenge) {
        ({ ss, st } = state());
        const c = E.submitChallenge(hunt, st, ss, solve(stop.challenge, stop.code), 'p1', null);
        expect(['solved', 'cleared'], `${stop.name} puzzle`).toContain(c.kind);
        push(c.events);
      }
      if (stop.answer && stop.type !== 'Lockbox') {
        ({ ss, st } = state());
        const a = E.submitAnswer(hunt, st, ss, stop.answer.value.split(/[,|]/)[0].trim(), 'p1', null);
        expect(a.kind, `${stop.name} answer`).toBe('solved');
        push(a.events);
      }
      if (stop.digit !== undefined) digits.push(stop.digit);
    }
    const { ss, st } = state();
    if (E.finaleIndex(hunt) >= 0) {
      const combo = E.combination(hunt);
      if (!E.finaleOpensWithWord(hunt)) expect(combo).toBe(digits.join(''));
      expect(E.tryFinale(hunt, st, ss, (E.finaleOpensWithWord(hunt) ? 'Q' : '0').repeat(combo.length), 'p1', null).ok).toBe(false);
      const fin = E.tryFinale(hunt, st, ss, combo, 'p1', null);
      // A real lock the host checks: the right code says so, and the Games Master marks the finish.
      if (E.physicalLock(hunt)?.finish === 'host') {
        expect(fin.ok).toBe(false);
        expect(fin.reason).toMatch(/host/);
        return;
      }
      expect(fin.ok, fin.reason).toBe(true);
      push(fin.events);
    }
    expect(state().st.finished).toBe(true);
  });
});

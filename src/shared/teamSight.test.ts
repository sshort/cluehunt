// A team's camera at a Sight or Photo checkpoint knows the other teams' versions of it, so it can't
// take another team's picture for its own (the Christmas hunt's two Team Jigsaw pictures).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { huntForClueSet, rivalVersions, withRivals } from './clueSets';
import { parseHuntFile } from './io';
import { sealHunt } from './seal';
import { decodeEmbedding, SightMatcher, sightCandidates } from './sight';
import type { Hunt, PhotoRef, Team } from './types';

const christmas = () => JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
const team = (clueSetId?: string): Team => ({ id: 't', name: 'T', code: 'X', wave: 1, session: 'live', ...(clueSetId ? { clueSetId } : {}) });
const jigsawStop = (h: Hunt) => h.stops.find((s) => h.clueSets!.every((c) => c.overrides[s.id]?.sight))!;

describe('Sight: another team’s version is a rival', () => {
  it('each team’s copy carries the other team’s fingerprints, and the scanner must beat them', () => {
    const h = christmas();
    const [elves, deer] = h.clueSets!;
    const stop = jigsawStop(h);
    expect(rivalVersions(h, stop, elves.id).map((r) => r.name)).toEqual([deer.name]); // the default has no picture
    const mine = huntForClueSet(h, team(elves.id)).stops.find((s) => s.id === stop.id)!;
    const theirs = deer.overrides[stop.id].sight!.refs[0];
    expect(mine.sight!.refs[0].emb).toBe(elves.overrides[stop.id].sight!.refs[0].emb);
    expect(mine.sight!.rivals).toEqual([theirs.emb, ...(theirs.zoom ?? [])]);
    // Shown the reindeers' picture, the elves' camera doesn't match: it scores higher for the rival.
    const { target, others } = sightCandidates(h, mine);
    expect(others.some((o) => o.id.endsWith(':versions'))).toBe(true);
    const m = new SightMatcher(target, others, 0.5);
    const deerView = decodeEmbedding(theirs.emb);
    for (let i = 0; i < 5; i++) expect(m.feed([deerView]).matched).toBe(false);
    // Its own picture still matches.
    const own = new SightMatcher(target, others, 0.5);
    const elvesView = decodeEmbedding(elves.overrides[stop.id].sight!.refs[0].emb);
    let matched = false;
    for (let i = 0; i < 5; i++) matched = own.feed([elvesView]).matched || matched;
    expect(matched).toBe(true);
  });

  it('rivals reach the phone as fingerprints only, and are never stored', () => {
    const h = christmas();
    const [elves] = h.clueSets!;
    const sealed = sealHunt(huntForClueSet(h, team(elves.id)), 'salt', '');
    const s = sealed.stops.find((x) => x.id === jigsawStop(h).id)!;
    expect(s.sight!.rivals!.length).toBeGreaterThan(0);
    expect(JSON.stringify(s.sight)).not.toContain('/api/media/m_18061a17'); // the reindeers' photo itself
    const back = parseHuntFile(JSON.stringify({ hunt: { ...h, stops: h.stops.map((x) => (x.sight ? { ...x, sight: { ...x.sight, rivals: ['x'.repeat(80)] } } : x)) } }), h);
    expect(back.ok && back.hunt.stops.some((x) => x.sight?.rivals)).toBe(false);
  });

  it('a team on the default version gets the teams’ pictures as rivals; a hunt without teams is untouched', () => {
    const h = christmas();
    const stop = jigsawStop(h);
    stop.sight = structuredClone(h.clueSets![0].overrides[stop.id].sight!);
    delete h.clueSets![0].overrides[stop.id].sight; // the elves now use the default's picture
    expect(rivalVersions(h, stop, '').map((r) => r.name)).toEqual([h.clueSets![1].name]);
    expect(huntForClueSet(h, team()).stops.find((s) => s.id === stop.id)!.sight!.rivals!.length).toBeGreaterThan(0);
    const solo = { ...h, clueSets: undefined };
    expect(huntForClueSet(solo, team())).toBe(solo);
  });
});

describe('Photo: another team’s photo is a rival, not a decoy', () => {
  it('each version gets the others’ photos (without thumbnails)', () => {
    const h = christmas();
    const stop = jigsawStop(h);
    const ref = (n: number): PhotoRef => ({ sig: { v: 1, g: Array(256).fill(n / 10), h: Array(128).fill(0), c: Array(32).fill(0), cn: 0 }, aspect: 1.5, thumb: 'data:image/jpeg;base64,AA' });
    stop.type = 'Photo';
    delete stop.sight;
    h.clueSets!.forEach((c, i) => { c.overrides[stop.id] = { photo: { target: ref(i + 1), decoys: [], strictness: 'relaxed' } }; });
    const elves = withRivals(h, stop, h.clueSets![0].id);
    expect(elves.photo!.target).toEqual(ref(1));
    expect(elves.photo!.decoys).toEqual([]);
    expect(elves.photo!.rivals).toEqual([{ sig: ref(2).sig, aspect: 1.5 }]);
  });
});

describe('how far a team’s picture must lead the other teams’', () => {
  it('a little (another team’s version) but a lot (another checkpoint), and says which held it back', () => {
    const v = (x: number) => Float32Array.from([x, Math.sqrt(1 - x * x)]); // cosine with [1, 0] is x
    const target = { id: 'a', refs: [Float32Array.from([1, 0])] };
    const live = [Float32Array.from([1, 0])];
    const version = { id: 'a:versions', refs: [v(0.95)], lead: 0.03, version: true };
    expect(new SightMatcher(target, [version], 0.5).feed(live)).toMatchObject({ near: true }); // 5 points ahead of the other team: enough
    const close = { ...version, refs: [v(0.99)] };
    expect(new SightMatcher(target, [close], 0.5).feed(live)).toMatchObject({ near: false, blocked: 'version' });
    const checkpoint = { id: 'b', refs: [v(0.95)] };
    expect(new SightMatcher(target, [checkpoint], 0.5).feed(live)).toMatchObject({ near: false, blocked: 'other' });
  });
});

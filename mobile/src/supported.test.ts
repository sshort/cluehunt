import { describe, expect, it } from 'vitest';
import { CHALLENGE_KINDS, defaultChallenge } from '../../src/shared/challenges';
import { sampleHuntDB } from '../../test/fixtures/sedgeford';
import { needsWebsite, websiteOnly } from './supported';

const hunt = () => {
  const h = sampleHuntDB().draft;
  for (const s of h.stops) {
    delete s.challenge;
    if (s.type === 'Mini-game') s.type = 'QR';
  }
  return h;
};

describe('what the app can’t play yet', () => {
  it('says nothing about a hunt it can play, whichever mini-game it has', () => {
    for (const { kind } of CHALLENGE_KINDS) {
      const h = hunt();
      h.stops[0].challenge = defaultChallenge(kind);
      expect(websiteOnly(h), kind).toEqual([]);
    }
  });
  it('plays Photo and Sight checkpoints', () => {
    const h = hunt();
    h.stops[0].type = 'Photo';
    h.stops[1].type = 'Sight';
    expect(websiteOnly(h)).toEqual([]);
  });
  it('plays a finale with two locks', () => {
    const h = hunt();
    h.stops.at(-1)!.lock = { kind: 'cryptex', finish: 'host', second: { code: '347' } };
    expect(websiteOnly(h)).toEqual([]);
  });
  it('names each missing thing once', () => {
    const h = hunt();
    // Mini-games added to the website after this copy of the app.
    const later = { ...defaultChallenge('jigsaw'), kind: 'juggling' } as unknown as ReturnType<typeof defaultChallenge>;
    h.stops[0].challenge = later;
    h.stops[1].challenge = later;
    expect(websiteOnly(h)).toHaveLength(1);
    expect(needsWebsite(h, h.stops[0])).toMatch(/mini-game/);
    expect(needsWebsite(h, h.stops[4])).toBeNull();
  });
});

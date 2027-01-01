import { describe, expect, it } from 'vitest';
import { defaultChallenge } from '../../src/shared/challenges';
import { sampleHuntDB } from '../../test/fixtures/sedgeford';
import { needsWebsite, websiteOnly } from './supported';

const hunt = () => {
  const h = sampleHuntDB().draft;
  for (const s of h.stops) {
    delete s.challenge;
    if (s.type === 'Photo' || s.type === 'Sight' || s.type === 'Mini-game') s.type = 'QR';
  }
  return h;
};

describe('what the app can’t play yet', () => {
  it('says nothing about a hunt it can play, the switches included', () => {
    const h = hunt();
    h.stops[0].challenge = defaultChallenge('switches');
    expect(websiteOnly(h)).toEqual([]);
  });
  it('names each missing thing once', () => {
    const h = hunt();
    h.stops[0].challenge = defaultChallenge('jigsaw');
    h.stops[1].challenge = defaultChallenge('jigsaw');
    h.stops[2].type = 'Photo';
    h.stops[3].type = 'Sight';
    expect(websiteOnly(h)).toHaveLength(3);
    expect(needsWebsite(h, h.stops[0])).toMatch(/mini-game/);
    expect(needsWebsite(h, h.stops[4])).toBeNull();
  });
});

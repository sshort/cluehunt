import { describe, expect, it } from 'vitest';
import { readJoinScan, starterPath } from './joinScan';

describe('reading a QR on the join page', () => {
  const read = (t: string) => readJoinScan(t, 'north-pole-banquet');
  it('reads the starter key in every printed form', () => {
    expect(read('STARTER-NOEL')).toEqual({ kind: 'key', key: 'NOEL' });
    expect(read('starter noel')).toEqual({ kind: 'key', key: 'NOEL' });
    expect(read('NOEL')).toEqual({ kind: 'key', key: 'NOEL' });
    expect(read('https://hunt.shortcentral.com/g/north-pole-banquet/join?key=noel')).toEqual({ kind: 'key', key: 'NOEL' });
    expect(read('https://hunt.shortcentral.com' + starterPath('/g/north-pole-banquet/join', 'noel'))).toEqual({ kind: 'key', key: 'NOEL' });
  });
  it('reads team codes, stop cards and the plain join link', () => {
    expect(read('https://hunt.shortcentral.com/g/north-pole-banquet/join?team=solo-3f9a1c')).toEqual({ kind: 'team', code: 'SOLO-3F9A1C' });
    expect(read('https://hunt.shortcentral.com/g/north-pole-banquet/t/CRACK1')).toEqual({ kind: 'tag', code: 'CRACK1' });
    expect(read('https://hunt.shortcentral.com/t/crack1')).toEqual({ kind: 'tag', code: 'CRACK1' });
    expect(read('https://hunt.shortcentral.com/g/north-pole-banquet/join')).toEqual({ kind: 'join' });
  });
  it('says when a QR is for another hunt or not ours at all', () => {
    expect(read('https://hunt.shortcentral.com/g/sedgeford/join')).toEqual({ kind: 'other-hunt', slug: 'sedgeford' });
    expect(read('https://example.com/menu')).toEqual({ kind: 'unknown', text: 'https://example.com/menu' });
    expect(read('Merry Christmas')).toEqual({ kind: 'unknown', text: 'Merry Christmas' });
  });
});

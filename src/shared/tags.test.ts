import { describe, expect, it } from 'vitest';
import { seedDB } from '../../test/fixtures/sedgeford';
import { refreshSetup, setupFor } from './games';
import { plannedSetup } from './io';
import { huntIssues } from './issues';
import { tagCardsHtml } from './print';
import { canTag, madeTag, markTags, needsTag, oldTags, sameCode, tagArrivals, titleLetter, unpublishedCodes } from './tags';
import type { Hunt, Stop, StopType } from './types';

const hunt = (): Hunt => structuredClone(seedDB(0).draft);
const as = (h: Hunt, type: StopType): Stop => { h.stops[0].type = type; return h.stops[0]; };

describe('checkpoint tags', () => {
  it('knows which checkpoints can have a card or tag, and which need one', () => {
    const h = hunt();
    const of = (type: StopType) => { const s = as(h, type); return [canTag(h, s, 'qr'), needsTag(h, s, 'qr'), canTag(h, s, 'nfc'), needsTag(h, s, 'nfc')]; };
    expect(of('QR')).toEqual([true, true, true, false]);
    expect(of('NFC')).toEqual([true, false, true, true]);
    expect(of('QR + NFC')).toEqual([true, true, true, true]);
    expect(of('Hidden cache')).toEqual([true, true, false, false]);
    expect(of('Photo')).toEqual([true, false, true, false]);
    for (const none of ['Clue', 'Mini-game', 'Live staff'] as const) expect(of(none)).toEqual([false, false, false, false]);
    expect(canTag(h, h.stops.at(-1)!, 'qr')).toBe(false); // the finale
    expect(tagArrivals(as(h, 'QR + NFC'))).toEqual(['qr', 'nfc']);
    expect(tagArrivals(as(h, 'Sight'))).toEqual(['backup']);
  });

  it('says a made tag is old once its code or the hunt’s link changes, but not its name or place in the list', () => {
    const h = hunt();
    const s = as(h, 'QR');
    const setup = setupFor(h);
    expect(madeTag(setup, 'trail', s, 'qr')).toBeUndefined();
    markTags(setup, 'trail', [s], 'qr', 5);
    expect(madeTag(setup, 'trail', s, 'qr')).toEqual({ at: 5, old: false });
    expect(madeTag(setup, 'trail', s, 'nfc')).toBeUndefined();
    s.name = 'Renamed';
    h.stops.splice(2, 0, h.stops.shift()!);
    expect(oldTags(h, setup, 'trail')).toEqual([]);
    expect(madeTag(setup, 'new-link', s, 'qr')?.old).toBe(true);
    s.code = 'NEW-99';
    expect(oldTags(h, setup, 'trail')).toEqual([s]);
    expect(huntIssues(h, { setup, slug: 'trail' }).filter((i) => i.fix === 'tags')).toHaveLength(1);
    expect(huntIssues(h).some((i) => i.fix === 'tags')).toBe(false);
    markTags(setup, 'trail', [s], 'qr', 9);
    expect(oldTags(h, setup, 'trail')).toEqual([]);
    markTags(setup, 'trail', [s], 'qr', undefined);
    expect(setup.some((i) => 'tags' in i)).toBe(false);
  });

  it('keeps the record when the hunt is published again, and leaves it out of a hunt file', () => {
    const h = hunt();
    const s = as(h, 'QR');
    const setup = setupFor(h);
    markTags(setup, 'trail', [s], 'qr', 5);
    s.code = 'NEW-99';
    expect(madeTag(refreshSetup(setup, h), 'trail', s, 'qr')).toEqual({ at: 5, old: true });
    expect(plannedSetup(setup).some((i) => 'tags' in i)).toBe(false);
  });

  it('finds codes players can’t scan yet, and codes used twice', () => {
    const live = hunt();
    const h = hunt();
    expect(unpublishedCodes(h.stops, live)).toEqual([]);
    expect(unpublishedCodes(h.stops, undefined)).toEqual(h.stops);
    h.stops[1].code = 'NEW-99';
    expect(unpublishedCodes(h.stops, live)).toEqual([h.stops[1]]);
    expect(sameCode(h, h.stops[1])).toBeUndefined();
    h.stops[2].code = 'new 99'; // a scan ignores case and punctuation
    expect(sameCode(h, h.stops[1])).toBe(h.stops[2]);
    expect(huntIssues(h).find((i) => /use the code/.test(i.text))?.fix).toEqual({ stopId: h.stops[2].id, tab: 'arrival' });
  });

  it('prints cards with the link and code inside the cut line and the name outside it', () => {
    const h = hunt();
    const s = as(h, 'QR');
    s.name = 'The <Library>';
    const page = tagCardsHtml(h, [s], { paper: 'A4', url: (c) => `https://x/t/${c}`, qr: (t) => `<svg data-qr="${t}"></svg>` });
    expect(page).toContain(`data-qr="https://x/t/${s.code}"`);
    expect(page).toContain(`<p class="tagcode">${s.code}</p>`);
    expect(page.indexOf('The &lt;Library&gt;')).toBeLessThan(page.indexOf('<div class="cut">'));
    expect(page.slice(page.indexOf('<div class="cut">'))).not.toContain('Library');
    expect(tagCardsHtml(h, [], { paper: 'Letter', url: String, qr: String })).toContain('Pick checkpoints');
  });

  it('starts the middle letter from the title', () => {
    expect(['The Sedgeford Hunt', 'A Winter Trail', '“Quest”', 'Theatre', ''].map(titleLetter)).toEqual(['S', 'W', 'Q', 'T', '']);
  });
});

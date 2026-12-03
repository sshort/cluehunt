import { describe, expect, it } from 'vitest';
import { normalizeCode } from './engine';
import { buildPath, cleanSlugInput, gmPath, joinPath, parseGameLink, playPath, SAMPLE_SLUG, slugError, slugify, tagPath, uniqueSlug } from './slug';

describe('slugify', () => {
  it('drops a leading article and a trailing "hunt"', () => {
    expect(slugify('The Sedgeford Hunt')).toBe(SAMPLE_SLUG);
    expect(slugify('The Garden Party Hunt')).toBe('garden-party');
    expect(slugify('A Treasure Hunt')).toBe('treasure');
    expect(slugify('Sedgeford Treasure Hunt')).toBe('sedgeford');
  });
  it('makes a valid slug from anything', () => {
    expect(slugify('Café & Gardens!')).toBe('cafe-and-gardens');
    expect(slugify('2027 Wedding')).toBe('hunt-2027-wedding');
    expect(slugify('')).toBe('hunt');
    expect(slugify('x'.repeat(80)).length).toBeLessThanOrEqual(32);
    for (const t of ['The Sedgeford Hunt', 'Café & Gardens!', '2027 Wedding', '', 'Hunt', '— —']) expect(slugError(slugify(t))).toBeNull();
  });
});

describe('slugError and uniqueSlug', () => {
  it('rejects bad and taken slugs', () => {
    expect(slugError('ok-slug')).toBeNull();
    expect(slugError('ab')).toMatch(/at least/);
    expect(slugError('Upper')).toMatch(/lower-case/);
    expect(slugError('9lives')).toMatch(/starting with a letter/);
    expect(slugError('a--b')).toMatch(/double/);
    expect(slugError('trail-')).toMatch(/end/);
    expect(slugError('sedgeford', ['sedgeford'])).toMatch(/already/);
  });
  it('numbers a taken slug', () => {
    expect(uniqueSlug('garden', [])).toBe('garden');
    expect(uniqueSlug('garden', ['garden', 'garden-2'])).toBe('garden-3');
    expect(uniqueSlug('x'.repeat(32), ['x'.repeat(32)])).toBe(`${'x'.repeat(30)}-2`);
  });
  it('tidies typed input', () => {
    expect(cleanSlugInput('My Hunt_2027!')).toBe('my-hunt-2027');
    expect(cleanSlugInput('a--b')).toBe('a-b');
  });
});

describe('game links', () => {
  it('builds paths', () => {
    expect(joinPath('sedgeford')).toBe('/g/sedgeford/join');
    expect(playPath('sedgeford', 'hot-cold')).toBe('/g/sedgeford/play/hot-cold');
    expect(tagPath('sedgeford', 'KIT-01')).toBe('/g/sedgeford/t/KIT-01');
  });
  it('reads typed or scanned links', () => {
    expect(parseGameLink('https://hunt.example/g/sedgeford/join')).toEqual({ slug: 'sedgeford' });
    expect(parseGameLink('hunt.example/g/Sedgeford')).toEqual({ slug: 'sedgeford' });
    expect(parseGameLink('g/garden-party/')).toEqual({ slug: 'garden-party' });
    expect(parseGameLink('https://hunt.example/g/sedgeford/t/KIT-01')).toEqual({ slug: 'sedgeford', code: 'KIT-01' });
    expect(parseGameLink('https://hunt.example/g/sedgeford/play/clue?x=1')).toEqual({ slug: 'sedgeford' });
    expect(parseGameLink('ROSE-42')).toBeNull();
    expect(parseGameLink('https://hunt.example/t/KIT-01')).toBeNull();
    expect(parseGameLink('https://hunt.example/gallery/x')).toBeNull();
  });
  it('a game tag URL still scans as its stop code', () => {
    expect(normalizeCode('https://hunt.example/g/sedgeford/t/KIT-01')).toBe('KIT01');
    expect(normalizeCode('https://hunt.example/t/KIT-01')).toBe('KIT01');
  });

  it('organiser pages name their game, and page names are not game links', () => {
    expect(buildPath('garden-party')).toBe('/build/garden-party');
    expect(buildPath('garden-party', 'teams')).toBe('/build/garden-party/teams');
    expect(gmPath('garden-party', 'dry-run')).toBe('/gm/garden-party/dry-run');
    for (const page of ['games', 'teams', 'playtest', 'setup', 'walk', 'dry-run', 'stops']) expect(slugError(page)).toMatch(/Builder page/);
    expect(uniqueSlug(slugify('Teams'), [])).toBe('teams-2');
    expect(slugError('garden-party')).toBeNull();
  });
});

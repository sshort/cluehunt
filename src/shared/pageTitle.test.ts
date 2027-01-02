import { describe, expect, it } from 'vitest';
import { pageTitle } from './pageTitle';

describe('pageTitle', () => {
  const t = (p: string) => pageTitle(p, (s) => (s === 'sedgeford' ? 'The Sedgeford Hunt' : undefined));
  it('names the page, the game and the app', () => {
    expect(t('/build/sedgeford')).toBe('Checkpoints · The Sedgeford Hunt · Builder');
    expect(t('/gm/sedgeford/day')).toBe('Event day · The Sedgeford Hunt · Games Master');
    expect(t('/g/sedgeford/play/clue')).toBe('The Sedgeford Hunt · Cluehunt');
    expect(t('/account/admin/games')).toBe('Site settings · Cluehunt');
    expect(t('/privacy')).toBe('Privacy · Cluehunt');
    expect(t('/terms')).toBe('Terms of use · Cluehunt');
    expect(t('/support')).toBe('Support · Cluehunt');
    expect(t('/about')).toBe('About Cluehunt');
  });
  it('uses the link for a game this device doesn’t know, and copes with pages it doesn’t', () => {
    expect(t('/gm/other/nope')).toBe('other · Games Master');
    expect(t('/build/games')).toBe('Builder · Cluehunt');
    expect(t('/')).toBe('Cluehunt');
  });
});

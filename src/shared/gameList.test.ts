import { describe, expect, it } from 'vitest';
import { addTags, allTags, cleanTags, filterGames, gamesInOrg, isFiltered, MAX_TAGS, NO_FILTERS, sortGames, usableFilters, type ListedGame } from './gameList';

const game = (slug: string, o: Partial<ListedGame> = {}): ListedGame => ({ slug, title: slug, role: 'owner', version: 1, savedAt: null, tags: [], ...o });
const games = [
  game('garden', { title: 'Garden Party', savedAt: '2026-12-01T10:00:00Z', createdAt: '2026-11-01T10:00:00Z', tags: ['Summer', 'Family'], run: { status: 'ended' } }),
  game('table', { title: 'Christmas Table', savedAt: '2026-12-20T10:00:00Z', createdAt: '2026-10-01T10:00:00Z', tags: ['Christmas', 'family'], run: { status: 'live' } }),
  game('desk', { title: 'apple desk', savedAt: '2026-12-10T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', version: null, role: 'editor', run: { status: 'waiting' } }),
];
const slugs = (gs: ListedGame[]) => gs.map((g) => g.slug);

describe('tags', () => {
  it('cleans them and keeps each once', () => {
    expect(cleanTags(['  #Christmas ', 'christmas', 'Work   do', '', ' , '])).toEqual(['Christmas', 'Work do']);
    expect(cleanTags(['x'.repeat(31)])).toMatch(/30 characters/);
    expect(cleanTags(Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`))).toMatch(/up to 12/);
    expect(cleanTags('Christmas')).toMatch(/list/);
    expect(cleanTags([1])).toMatch(/list/);
  });
  it('adds what was typed, spelled as it already is on other games', () => {
    expect(addTags(['Summer'], '#christmas, New one,summer', ['Christmas'])).toEqual(['Summer', 'Christmas', 'New one']);
  });
  it('lists every tag once, A to Z', () => expect(allTags(games)).toEqual(['Christmas', 'Family', 'Summer']));
});

describe('filtering', () => {
  it('searches names, links and tags for every word', () => {
    expect(slugs(filterGames(games, { ...NO_FILTERS, text: 'FAMILY par' }))).toEqual(['garden']);
    expect(slugs(filterGames(games, { ...NO_FILTERS, text: 'desk' }))).toEqual(['desk']);
    expect(filterGames(games, NO_FILTERS)).toHaveLength(3);
  });
  it('by status, role and all the tags picked', () => {
    expect(slugs(filterGames(games, { ...NO_FILTERS, status: 'draft' }))).toEqual(['desk']);
    expect(slugs(filterGames(games, { ...NO_FILTERS, role: 'owner' }))).toEqual(['garden', 'table']);
    expect(slugs(filterGames(games, { ...NO_FILTERS, tags: ['Family'] }))).toEqual(['garden', 'table']);
    expect(slugs(filterGames(games, { ...NO_FILTERS, tags: ['Family', 'Summer'] }))).toEqual(['garden']);
  });
  it('drops a role or tag nothing has any more', () => {
    const f = usableFilters({ ...NO_FILTERS, role: 'crew', tags: ['Gone', 'summer'] }, games);
    expect(f).toEqual({ ...NO_FILTERS, tags: ['summer'] });
    expect(isFiltered(f)).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, text: '  ' })).toBe(false);
  });
});

it('sorts without changing the list it was given', () => {
  expect(slugs(sortGames(games, 'edited'))).toEqual(['table', 'desk', 'garden']);
  expect(slugs(sortGames(games, 'created'))).toEqual(['desk', 'garden', 'table']);
  expect(slugs(sortGames(games, 'oldest'))).toEqual(['table', 'garden', 'desk']);
  expect(slugs(sortGames(games, 'name'))).toEqual(['desk', 'table', 'garden']);
  expect(slugs(sortGames(games, 'status'))).toEqual(['table', 'garden', 'desk']);
  expect(slugs(games)).toEqual(['garden', 'table', 'desk']);
});

describe('the organisation picked', () => {
  const mixed = [
    game('ours', { orgId: 'a' }), game('theirs', { orgId: 'b' }), game('guest', { orgId: 'z' }), game('old-server'),
    game('live', { orgId: 'b', run: { status: 'live' } }), game('paused', { orgId: 'b', run: { status: 'paused' } }), game('ended', { orgId: 'b', run: { status: 'ended' } }),
  ];
  it('hides other organisations’ games, but never a running one or one you’re a guest on', () => {
    expect(slugs(gamesInOrg(mixed, 'a', ['a', 'b']))).toEqual(['ours', 'guest', 'old-server', 'live', 'paused']);
    expect(slugs(gamesInOrg(mixed, 'b', ['a', 'b']))).toEqual(['theirs', 'guest', 'old-server', 'live', 'paused', 'ended']);
  });
});

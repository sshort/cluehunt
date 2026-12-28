import { afterEach, expect, it, vi } from 'vitest';

// A phone that has opened the join page but not joined keeps a copy of the hunt's public preview.
// Opening the page again must pick up a newer published version (e.g. Teams switched off).

const SLUG = 'desk-quiz';
const published = { version: 1, teams: true };

function storage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
const phone = storage(); // outlives a page load
const events = { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true };

/** Load the join page afresh on the same phone, returning what it knows about the hunt. */
async function openJoinPage() {
  vi.resetModules();
  const location = { pathname: `/g/${SLUG}/join`, origin: 'http://hunt.test', href: `http://hunt.test/g/${SLUG}/join`, search: '' };
  vi.stubGlobal('localStorage', phone);
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('location', location);
  vi.stubGlobal('document', { ...events, visibilityState: 'visible' });
  vi.stubGlobal('window', Object.assign(Object.create(globalThis), events, { localStorage: phone, location }));
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({
    slug: SLUG, version: published.version, publishedAt: '2026-12-28T19:00:00Z', serverTime: Date.now(),
    hunt: { title: 'Desk quiz', stops: [], starterKey: '', quickMessages: [], scoring: {}, features: { teams: published.teams }, liveRun: 1 },
    cursor: 0, more: false, events: [], teams: [], players: [],
  }), { status: 200, headers: { 'content-type': 'application/json' } }));

  const S = await import('./store');
  const { featuresOf } = await import('./features');
  // As GameScope does.
  if (S.wantsServerCopy(SLUG)) expect(await S.loadServerGame(SLUG)).toBe('ok');
  S.openGameBySlug(SLUG);
  const stop = S.startSync(S.playCopy(SLUG)!.id);
  return { teams: () => featuresOf(S.liveHunt()).teams, stop };
}

afterEach(() => vi.unstubAllGlobals());

it('shows a newly published version to a phone that opened the join page before but never joined', async () => {
  const first = await openJoinPage();
  expect(first.teams()).toBe(true);
  first.stop();

  Object.assign(published, { version: 2, teams: false });
  const again = await openJoinPage();
  await vi.waitFor(() => expect(again.teams()).toBe(false));
  again.stop();
});

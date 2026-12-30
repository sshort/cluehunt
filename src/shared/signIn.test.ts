import { describe, expect, it } from 'vitest';
import { safeNext, signInPath } from './signIn';

describe('signing in and coming back', () => {
  const back = (pathname: string, search = '') => safeNext(new URLSearchParams(signInPath({ pathname, search }).split('?')[1]).get('next'));
  it('returns to the page you were on, with its query', () => {
    expect(back('/account/admin/organisations')).toBe('/account/admin/organisations');
    expect(back('/account/organisation', '?id=org_1&x=a b')).toBe('/account/organisation?id=org_1&x=a b');
  });
  it('never copies an invite or reset token', () => {
    for (const p of ['/account/invite', '/account/reset']) expect(signInPath({ pathname: p, search: '?token=secret' })).toBe('/build/games');
  });
  it('never leaves this site, or loops', () => {
    for (const n of ['https://evil.example', '//evil.example', '/\\evil.example', '/a\\b', '/\n/evil.example', 'javascript:alert(1)', '', null, '/build/games', '/build/games?next=/x', '/build']) expect(safeNext(n)).toBeNull();
    expect(safeNext('/build/sedgeford')).toBe('/build/sedgeford');
  });
});

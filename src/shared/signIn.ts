// Signing in from another page, then going back to it: /build/games?next=/account/admin.

/** Their address holds a one-use token (hidden from the address bar), which mustn't be copied into another link. */
const SECRET = /^\/account\/(invite|reset|forgot)(\/|$)/;

/** The sign-in page, coming back to this one afterwards. */
export function signInPath({ pathname, search }: { pathname: string; search: string }): string {
  if (SECRET.test(pathname) || pathname === '/' || pathname === '/build' || pathname === '/build/games') return '/build/games';
  return `/build/games?next=${encodeURIComponent(pathname + search)}`;
}

/** Where `next` leads, if it's a page of this site; never another site. */
export function safeNext(next: string | null): string | null {
  return next && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(next) && !/^\/build(\/games)?\/?($|[?#])/.test(next) ? next : null;
}

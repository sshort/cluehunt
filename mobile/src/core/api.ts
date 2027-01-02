// The play API (server/play.ts) for the native app: the same calls as src/shared/api.ts makes
// for the website's player, with the whole address, as an app has no site of its own.
import type { Joined, PlaySnapshot, PlaySync } from '../../../src/shared/api';
import type { HuntEvent } from '../../../src/shared/types';

export class ApiFailure extends Error {
  /** status 0: no answer (no signal). */
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface JoinBody {
  name: string;
  mode: 'solo' | 'team' | 'rejoin';
  teamCode?: string;
  starterKey?: string;
  newPlayer?: boolean;
  carryOn?: boolean;
}

export interface PlayApi {
  snapshot(slug: string, token?: string): Promise<PlaySnapshot>;
  events(slug: string, after: number, token: string): Promise<PlaySync>;
  join(slug: string, body: JoinBody): Promise<Joined>;
  send(slug: string, token: string, events: HuntEvent[]): Promise<{ stored: number; rejected?: string[] }>;
  leave(slug: string, token: string): Promise<unknown>;
  report(slug: string, token: string, r: { text: string; playerId?: string }): Promise<unknown>;
  /** Delete this player's own details. */
  erase(slug: string, token: string): Promise<unknown>;
  /** Which hunt a starter key or team code belongs to. */
  lookup(code: string): Promise<{ slug: string; teamCode?: string; starterKey?: string }>;
}

export function playApi(site: string, fetcher: typeof fetch = fetch, timeoutMs = 10_000): PlayApi {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, token?: string): Promise<T> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res: Response;
    let json: unknown;
    try {
      res = await fetcher(`${site}/api${path}`, {
        method,
        signal: ctl.signal,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      json = await res.json().catch(() => null);
    } catch {
      throw new ApiFailure(0, 'No connection to the hunt server.');
    } finally {
      clearTimeout(timer);
    }
    // Not our API's answer (a proxy's error page while the site restarts, or a Wi-Fi sign-in page): as good as no signal.
    if (!json || typeof json !== 'object') throw new ApiFailure(0, 'No answer from the hunt server.');
    if (!res.ok) throw new ApiFailure(res.status, typeof (json as { error?: unknown }).error === 'string' ? (json as { error: string }).error : 'The hunt server refused that.');
    return json as T;
  }
  const at = (slug: string) => `/play/${encodeURIComponent(slug)}`;
  return {
    snapshot: (slug, token) => call('GET', at(slug), undefined, token),
    events: (slug, after, token) => call('GET', `${at(slug)}/events?after=${after}`, undefined, token),
    join: (slug, body) => call('POST', `${at(slug)}/join`, body),
    send: (slug, token, events) => call('POST', `${at(slug)}/events`, { events }, token),
    lookup: (code) => call('POST', '/lookup', { code }),
    report: (slug, token, r) => call('POST', `${at(slug)}/report`, r, token),
    erase: (slug, token) => call('POST', `${at(slug)}/erase`, {}, token),
    leave: (slug, token) => call('POST', `${at(slug)}/leave`, {}, token),
  };
}

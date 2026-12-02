// The phone's side of the play API (server/play.ts). Same origin: Caddy proxies
// /api/* to the API, and Vite does in development.
import type { Hunt, HuntEvent, Player, Team } from './types';

export class ApiFailure extends Error {
  /** status 0: no answer (no signal, or no API running). */
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, token?: string, timeoutMs = 10_000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      signal: ctl.signal,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(0, 'No connection to the hunt server.');
  } finally {
    clearTimeout(timer);
  }
  const json = await res.json().catch(() => null);
  // No JSON at all: not our API (a dev server without it, or a proxy error page).
  if (!json) throw new ApiFailure(res.ok ? 0 : res.status >= 500 ? 0 : res.status, 'No answer from the hunt server.');
  if (!res.ok) throw new ApiFailure(res.status, typeof json.error === 'string' ? json.error : 'The hunt server refused that.');
  return json as T;
}

export interface PlaySync {
  version: number;
  cursor: number;
  more: boolean;
  events: HuntEvent[];
  teams: Team[];
  players: Player[];
}

export interface PlaySnapshot extends PlaySync {
  slug: string;
  publishedAt: string;
  hunt: Hunt;
}

export interface Joined {
  player: Player;
  team: Team;
  token: string;
  event: HuntEvent;
}

const s = encodeURIComponent;

export const api = {
  snapshot: (slug: string) => call<PlaySnapshot>('GET', `/play/${s(slug)}`),
  events: (slug: string, after: number) => call<PlaySync>('GET', `/play/${s(slug)}/events?after=${after}`),
  join: (slug: string, body: { name: string; mode: 'solo' | 'team'; teamCode?: string; starterKey?: string }) => call<Joined>('POST', `/play/${s(slug)}/join`, body),
  send: (slug: string, token: string, events: HuntEvent[]) => call<{ stored: number }>('POST', `/play/${s(slug)}/events`, { events }, token),
  lookup: (code: string) => call<{ slug: string; teamCode?: string; starterKey?: string }>('POST', '/lookup', { code }),
  tag: (code: string) => call<{ slug: string }>('GET', `/tags/${s(code)}`),
};

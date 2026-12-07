// Rotated routes (optional, Builder → Settings): every team walks the same loop of
// checkpoints but joins it at a different point, so teams don't follow each other
// or crowd one checkpoint, and every route is the same loop, so none is much longer.
// The finale stays last; optionally the first checkpoint stays first.
//
// Each team's start is decided when its wave starts and kept in the wave event
// (data.routes), so the GM's console, every phone and the server agree on it.
// A team that joins after its wave started takes the least-used start.
import { finaleIndex, plannedGps } from './engine';
import { haversineM } from './hotcold';
import type { Hunt, HuntEvent, Team, TeamRoute } from './types';

/** The checkpoints that rotate: their positions in the organiser's list. */
export function loopIndices(hunt: Hunt): number[] {
  const fin = finaleIndex(hunt);
  const first = hunt.routes?.fixedFirst ? 0 : -1;
  return hunt.stops.map((_, i) => i).filter((i) => i !== fin && i !== first);
}

export function rotates(hunt: Hunt): boolean {
  return !!hunt.routes?.rotate && loopIndices(hunt).length > 1;
}

/** Spread one wave's teams evenly round the loop; later waves are shifted so they don't start where the last one did. */
export function assignRoutes(hunt: Hunt, teamIds: string[], wave: number): Record<string, TeamRoute> {
  const L = loopIndices(hunt).length;
  if (!rotates(hunt) || !teamIds.length) return {};
  const n = teamIds.length;
  const shift = ((wave - 1) * Math.max(1, Math.floor(L / (2 * n)))) % L;
  return Object.fromEntries(teamIds.map((id, k) => [id, {
    start: (Math.floor((k * L) / n) + shift) % L,
    ...(hunt.routes?.alternate && k % 2 === 1 ? { reverse: true } : {}),
  }]));
}

/** The order a team visits the checkpoints, as positions in the organiser's list. */
export function routeOrder(hunt: Hunt, route: TeamRoute | undefined): number[] {
  const all = hunt.stops.map((_, i) => i);
  if (!route || !rotates(hunt)) return all;
  const loop = loopIndices(hunt);
  const L = loop.length;
  const start = ((route.start % L) + L) % L;
  const round = loop.map((_, j) => loop[(route.reverse ? start - j + L : start + j) % L]);
  const fin = finaleIndex(hunt);
  return [...(hunt.routes?.fixedFirst ? [0] : []), ...round, ...(fin >= 0 ? [fin] : [])];
}

const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/**
 * A team's place on the loop, from its wave's start event. A wave started with
 * routes off keeps the list order, so switching routes on mid-hunt changes nothing
 * for teams already playing.
 */
export function teamRoute(hunt: Hunt, team: Team, events: HuntEvent[]): TeamRoute | undefined {
  if (!rotates(hunt)) return undefined;
  const wave = [...events].reverse().find((e) => e.kind === 'wave' && e.session === team.session && Number(e.data?.n) === team.wave);
  const routes = wave?.data?.routes as Record<string, TeamRoute> | undefined;
  if (!routes || typeof routes !== 'object') return undefined;
  const mine = routes[team.id];
  if (mine && typeof mine.start === 'number') return mine;
  // Joined after the wave started: the start fewest teams have, picked by the team's id.
  const L = loopIndices(hunt).length;
  const used = Array.from({ length: L }, () => 0);
  for (const r of Object.values(routes)) if (typeof r?.start === 'number') used[((r.start % L) + L) % L] += 1;
  const least = Math.min(...used);
  const free = used.flatMap((u, i) => (u === least ? [i] : []));
  const h = hash(team.id);
  return { start: free[h % free.length], ...(hunt.routes?.alternate && (h >> 8) % 2 ? { reverse: true } : {}) };
}

/** The hunt as one team plays it: its checkpoints in its own order (hunt.order maps them back). */
export function huntForTeam(hunt: Hunt, team: Team, events: HuntEvent[]): Hunt {
  const order = routeOrder(hunt, teamRoute(hunt, team, events));
  if (order.every((i, k) => i === k)) return hunt;
  return { ...hunt, stops: order.map((i) => hunt.stops[i]), order };
}

export interface RouteLengths {
  by: 'gps' | 'plan'; // metres from GPS, or site-plan distance (relative only)
  shortest: number;
  longest: number;
}

/**
 * How long each possible route is, for the Builder to show the spread. GPS when
 * every checkpoint has a planned location; otherwise the site-plan pins (only the
 * spread means anything then). Null when there's nothing to measure with.
 */
export function routeLengths(hunt: Hunt): RouteLengths | null {
  if (!rotates(hunt)) return null;
  const gps = hunt.stops.map(plannedGps);
  const byGps = gps.every(Boolean);
  if (!byGps && !hunt.sitePlan) return null;
  const leg = (a: number, b: number) => (byGps ? haversineM(gps[a]!, gps[b]!) : Math.hypot(hunt.stops[a].map.x - hunt.stops[b].map.x, hunt.stops[a].map.y - hunt.stops[b].map.y));
  const L = loopIndices(hunt).length;
  const routes = Array.from({ length: L }, (_, start) => [{ start }, ...(hunt.routes?.alternate ? [{ start, reverse: true }] : [])]).flat();
  const lengths = routes.map((r) => routeOrder(hunt, r).reduce((sum, i, k, o) => (k ? sum + leg(o[k - 1], i) : 0), 0));
  return { by: byGps ? 'gps' : 'plan', shortest: Math.min(...lengths), longest: Math.max(...lengths) };
}

import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import * as E from './engine';
import { exportHunt, parseHuntFile } from './io';
import { assignRoutes, huntForTeam, loopIndices, routeLengths, routeOrder, teamRoute } from './routes';
import { seedHunt } from '../../test/fixtures/sedgeford';
import type { Hunt, HuntEvent, Team } from './types';

const T0 = 1_000_000;
const teamsOf = (n: number): Team[] => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Team ${i}`, code: `C${i}`, wave: 1, session: 'live' }));
const rotated = (extra: Partial<NonNullable<Hunt['routes']>> = {}): Hunt => {
  const h = seedHunt();
  h.phases = [];
  h.stops.forEach((s) => delete s.phaseId);
  h.routes = { rotate: true, ...extra };
  return h;
};
const waveEvent = (hunt: Hunt, teams: Team[]): HuntEvent => ({ id: 'w', t: T0, kind: 'wave', session: 'live', data: { n: 1, teams: teams.length, routes: assignRoutes(hunt, teams.map((t) => t.id), 1) } });

describe('rotated routes', () => {
  it('off: every team follows the list', () => {
    const h = seedHunt();
    const [t] = teamsOf(1);
    expect(huntForTeam(h, t, [{ id: 'w', t: T0, kind: 'wave', session: 'live', data: { n: 1 } }])).toBe(h);
  });

  it('spreads six teams round the loop, each a full route ending at the finale', () => {
    const h = rotated();
    const teams = teamsOf(6);
    const events = [waveEvent(h, teams)];
    const L = loopIndices(h).length;
    expect(L).toBe(11);
    const orders = teams.map((t) => routeOrder(h, teamRoute(h, t, events)));
    expect(new Set(orders.map((o) => o[0])).size).toBe(6); // six different first checkpoints
    for (const o of orders) {
      expect([...o].sort((a, b) => a - b)).toEqual(h.stops.map((_, i) => i));
      expect(o.at(-1)).toBe(E.finaleIndex(h));
    }
  });

  it('every team walks the same loop, from its own start', () => {
    const h = rotated();
    const o = routeOrder(h, { start: 4 });
    expect(o.slice(0, 11)).toEqual([4, 5, 6, 7, 8, 9, 10, 0, 1, 2, 3]);
    expect(routeOrder(h, { start: 4, reverse: true }).slice(0, 4)).toEqual([4, 3, 2, 1]);
  });

  it('can keep the first checkpoint first, and alternate directions', () => {
    const h = rotated({ fixedFirst: true, alternate: true });
    const teams = teamsOf(4);
    const events = [waveEvent(h, teams)];
    const routes = teams.map((t) => teamRoute(h, t, events)!);
    expect(routes.map((r) => !!r.reverse)).toEqual([false, true, false, true]);
    for (const r of routes) expect(routeOrder(h, r)[0]).toBe(0);
  });

  it('a team that joins after its wave started takes an unused start', () => {
    const h = rotated();
    const teams = teamsOf(3);
    const events = [waveEvent(h, teams)];
    const taken = new Set(teams.map((t) => teamRoute(h, t, events)!.start));
    const late = teamRoute(h, { ...teams[0], id: 'late' }, events)!;
    expect(taken.has(late.start)).toBe(false);
  });

  it('a wave started with routes off keeps the list order', () => {
    const h = rotated();
    const [t] = teamsOf(1);
    expect(huntForTeam(h, t, [{ id: 'w', t: T0, kind: 'wave', session: 'live', data: { n: 1 } }])).toBe(h);
  });

  it('a rotated team plays the hunt through, and the cryptex takes digits in list order', () => {
    const base = rotated();
    const teams = teamsOf(6);
    const events: HuntEvent[] = [waveEvent(base, teams)];
    const team = teams[3];
    const hunt = huntForTeam(base, team, events);
    expect(hunt.stops[0].id).not.toBe(base.stops[0].id);
    expect(E.combination(hunt)).toBe(E.combination(base));
    const answers: Record<string, string> = { drawing: '7', 'ww-sitting': '3', bar: '1', lake: '9' };
    let t = T0;
    const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: (t += 1000), session: 'live' }));
    const state = () => {
      const ss = E.sessionState(events, 'live');
      return { ss, st: E.deriveTeam(hunt, team, events, ss) };
    };
    for (let i = 0; i < hunt.stops.length - 1; i++) {
      const stop = hunt.stops[i];
      const s0 = state();
      expect(s0.st.stop?.id).toBe(stop.id);
      push(E.submitCode(hunt, s0.st, s0.ss, stop.code, 'p1').events);
      if (stop.challenge) {
        const s1 = state();
        push(E.submitChallenge(hunt, s1.st, s1.ss, C.solve(stop.challenge, stop.code), 'p1').events);
      }
      if (stop.answer) {
        const s2 = state();
        push(E.submitAnswer(hunt, s2.st, s2.ss, answers[stop.id], 'p1').events);
      }
    }
    const { ss, st } = state();
    expect(st.index).toBe(E.finaleIndex(hunt));
    expect(st.digits.map((d) => d.digit).join('')).not.toBe('7319'); // found in another order…
    push(E.tryFinale(hunt, st, ss, '7319', 'p1').events); // …but the wheels take them in list order
    expect(state().st.finished).toBe(true);
    // The organiser's report still finds each checkpoint's times.
    const report = E.stopReport(base, [E.deriveTeam(hunt, team, events, E.sessionState(events, 'live'))]);
    expect(report.every((r) => r.teams === 1)).toBe(true);
  });

  it('measures the spread of route lengths from GPS', () => {
    const h = rotated();
    h.stops.forEach((s, i) => { s.gps = { lat: 52.9 + Math.sin(i) / 1000, lng: 0.55 + Math.cos(i) / 1000, by: 'manual' }; });
    const r = routeLengths(h)!;
    expect(r.by).toBe('gps');
    expect(r.longest).toBeGreaterThanOrEqual(r.shortest);
    expect(r.shortest).toBeGreaterThan(0);
  });

  it('hunt files keep the setting', () => {
    const h = rotated({ alternate: true });
    const r = parseHuntFile(exportHunt(h), h);
    expect(r.ok && r.hunt.routes).toEqual({ rotate: true, alternate: true });
  });
});

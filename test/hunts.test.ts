// Every example hunt file in hunts/ imports cleanly and can be played start to
// finish by one team: each code, each link puzzle, each answer and the cryptex.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { solve } from '../src/shared/challenges';
import * as E from '../src/shared/engine';
import { effectiveHunt } from '../src/shared/features';
import { blankHunt } from '../src/shared/games';
import { parseHuntFile } from '../src/shared/io';
import type { HuntEvent, Team } from '../src/shared/types';

const files = readdirSync('hunts').filter((f) => f.endsWith('.hunt.json'));
const team: Team = { id: 't1', name: 'Team Test', code: 'TEST-TEAM-0001', wave: 1, session: 'live' };

describe.each(files)('hunts/%s', (file) => {
  const text = readFileSync(`hunts/${file}`, 'utf8');
  const r = parseHuntFile(text, blankHunt('x'));
  if (!r.ok) throw new Error(r.error);

  it('imports without warnings and carries no live data', () => {
    expect(r.warnings).toEqual([]);
    const raw = JSON.parse(text);
    expect(raw.teams ?? raw.scheduled ?? raw.players ?? raw.events).toBeUndefined();
    expect((raw.setup ?? []).every((s: { status: string }) => s.status === 'Not placed')).toBe(true);
  });

  it('plays from the first stop to the open cryptex', () => {
    const hunt = effectiveHunt(r.hunt);
    const events: HuntEvent[] = [{ id: 'w', t: 1, kind: 'wave', session: 'live', data: { n: 1 } }];
    let t = 1;
    const state = () => {
      const ss = E.sessionState(events, 'live');
      return { ss, st: E.deriveTeam(hunt, team, events, ss) };
    };
    const push = (evs: E.NewEvent[]) => evs.forEach((e) => events.push({ ...e, id: `e${events.length}`, t: ++t, session: 'live', teamId: team.id }));
    const digits: number[] = [];
    for (const stop of hunt.stops) {
      let { ss, st } = state();
      if (stop.type !== 'Clue') {
        const found = E.submitCode(hunt, st, ss, stop.code, 'p1', null);
        expect(['found', 'challenge', 'solved'], stop.name).toContain(found.kind);
        push(found.events);
      }
      if (stop.challenge) {
        ({ ss, st } = state());
        const c = E.submitChallenge(hunt, st, ss, solve(stop.challenge, stop.code), 'p1', null);
        expect(['solved', 'cleared'], `${stop.name} puzzle`).toContain(c.kind);
        push(c.events);
      }
      if (stop.answer && stop.type !== 'Lockbox') {
        ({ ss, st } = state());
        const a = E.submitAnswer(hunt, st, ss, stop.answer.value.split(/[,|]/)[0].trim(), 'p1', null);
        expect(a.kind, `${stop.name} answer`).toBe('solved');
        push(a.events);
      }
      if (stop.digit !== undefined) digits.push(stop.digit);
    }
    const { ss, st } = state();
    if (E.finaleIndex(hunt) >= 0) {
      expect(E.tryFinale(hunt, st, ss, '0'.repeat(digits.length), 'p1', null).ok).toBe(false);
      const fin = E.tryFinale(hunt, st, ss, digits.join(''), 'p1', null);
      expect(fin.ok, fin.reason).toBe(true);
      push(fin.events);
    }
    expect(state().st.finished).toBe(true);
  });
});

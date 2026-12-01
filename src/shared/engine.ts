// Game engine: pure functions. All scoring, unlock order and answer checks live
// here so they can move to the API server unchanged ("never trust the client").
import type { Hunt, HuntEvent, Player, SessionKind, Stop, Team } from './types';

export type NewEvent = Omit<HuntEvent, 'id' | 't' | 'session'>;

const MIN = 60_000;

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeCode(s: string): string {
  const raw = s.trim();
  // Accept full tag URLs, e.g. https://hunt.example/t/GRD-03
  const m = raw.match(/\/t\/([A-Za-z0-9-]+)\/?$/);
  return (m ? m[1] : raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function checkAnswer(answer: NonNullable<Stop['answer']>, input: string): boolean {
  const got = normalize(input);
  if (!got) return false;
  switch (answer.match) {
    case 'number':
      return got.replace(/\D/g, '') === answer.value.replace(/\D/g, '');
    case 'list':
      return answer.value.split(/[,|]/).map(normalize).includes(got);
    default:
      return got === normalize(answer.value);
  }
}

export function combination(hunt: Hunt): string {
  return hunt.stops.filter((s) => s.digit !== undefined).map((s) => String(s.digit)).join('');
}

export function finaleIndex(hunt: Hunt): number {
  return hunt.stops.length - 1;
}

/* ---------------- session-wide state ---------------- */

export interface SessionState {
  wavesStarted: Map<number, number>;
  paused: boolean;
  ended: boolean;
  revealed: boolean;
  announcements: HuntEvent[];
}

export function sessionState(events: HuntEvent[], session: SessionKind): SessionState {
  const s: SessionState = { wavesStarted: new Map(), paused: false, ended: false, revealed: false, announcements: [] };
  for (const e of events) {
    if (e.session !== session) continue;
    if (e.kind === 'wave') s.wavesStarted.set(Number(e.data?.n), e.t);
    else if (e.kind === 'pause') s.paused = true;
    else if (e.kind === 'resume') s.paused = false;
    else if (e.kind === 'end') s.ended = true;
    else if (e.kind === 'reveal') s.revealed = true;
    else if (e.kind === 'announce') s.announcements.push(e);
  }
  return s;
}

/* ---------------- per-team derived state ---------------- */

export interface SolvedStop {
  stopId: string;
  index: number;
  t: number;
  by?: string;
  viaGm: boolean;
  timeTakenMs: number;
}

export interface StopStats {
  hints: number;
  wrong: number;
  pings: number;
}

export interface TeamState {
  team: Team;
  started: boolean;
  startedAt: number | null;
  index: number; // current stop index (== number solved, sequential)
  stop: Stop | null; // current stop
  finished: boolean;
  finishedAt: number | null;
  arrivedAt: number | null; // when the current stop became active
  found: boolean; // current stop's trigger found
  hintsShown: number; // for current stop
  solved: SolvedStop[];
  digits: { stop: Stop; index: number; digit: number }[];
  score: number;
  breakdown: { label: string; pts: number }[];
  hintsUsed: number;
  wrongTotal: number;
  pings: number;
  hotColdUnlockedByGm: boolean;
  helpAt: number | null; // open help request at the current stop
  perStop: Record<string, StopStats>;
  messages: HuntEvent[];
  lastFound: { stop: Stop; t: number } | null;
}

export function deriveTeam(hunt: Hunt, team: Team, allEvents: HuntEvent[], session: SessionState): TeamState {
  const events = allEvents.filter((e) => e.teamId === team.id);
  const waveStart = session.wavesStarted.get(team.wave) ?? null;
  const { scoring } = hunt;
  const st: TeamState = {
    team,
    started: waveStart !== null,
    startedAt: waveStart,
    index: 0,
    stop: hunt.stops[0] ?? null,
    finished: false,
    finishedAt: null,
    arrivedAt: waveStart,
    found: false,
    hintsShown: 0,
    solved: [],
    digits: [],
    score: 0,
    breakdown: [],
    hintsUsed: 0,
    wrongTotal: 0,
    pings: 0,
    hotColdUnlockedByGm: false,
    helpAt: null,
    perStop: Object.fromEntries(hunt.stops.map((s) => [s.id, { hints: 0, wrong: 0, pings: 0 }])),
    messages: [],
    lastFound: null,
  };

  const stopById = new Map(hunt.stops.map((s, i) => [s.id, { s, i }]));
  const solve = (e: HuntEvent, viaGm: boolean) => {
    const cur = hunt.stops[st.index];
    if (!cur || e.stopId !== cur.id) return;
    st.solved.push({ stopId: cur.id, index: st.index, t: e.t, by: e.playerId, viaGm, timeTakenMs: e.t - (st.arrivedAt ?? e.t) });
    st.score += scoring.solvePts;
    st.breakdown.push({ label: `${cur.name} solved${viaGm ? ' (GM unlock)' : ''}`, pts: scoring.solvePts });
    if (cur.digit !== undefined) st.digits.push({ stop: cur, index: st.index, digit: cur.digit });
    st.index += 1;
    st.stop = hunt.stops[st.index] ?? null;
    st.arrivedAt = e.t;
    st.found = false;
    st.hintsShown = 0;
    st.hotColdUnlockedByGm = false;
    st.helpAt = null;
    if (st.index >= hunt.stops.length) {
      st.finished = true;
      st.finishedAt = e.t;
    }
  };

  for (const e of events) {
    const cur = hunt.stops[st.index];
    const onCurrent = cur && e.stopId === cur.id;
    switch (e.kind) {
      case 'found':
        if (onCurrent) st.found = true;
        if (e.stopId && stopById.has(e.stopId)) st.lastFound = { stop: stopById.get(e.stopId)!.s, t: e.t };
        break;
      case 'solved':
      case 'finale_open':
        solve(e, false);
        break;
      case 'gm_unlock':
        solve(e, true);
        break;
      case 'hint':
      case 'gm_hint': {
        if (!onCurrent) break;
        if (e.kind === 'gm_hint') st.helpAt = null;
        const tier = st.hintsShown;
        if (tier > 2) break;
        st.hintsShown += 1;
        st.hintsUsed += 1;
        st.perStop[cur.id].hints += 1;
        const cost = e.kind === 'gm_hint' ? 0 : scoring.hintCosts[tier];
        if (cost) {
          st.score -= cost;
          st.breakdown.push({ label: `Hint ${tier + 1} at ${cur.name}`, pts: -cost });
        }
        break;
      }
      case 'wrong':
        st.wrongTotal += 1;
        if (e.stopId && st.perStop[e.stopId]) st.perStop[e.stopId].wrong += 1;
        if (scoring.wrongPenalty) {
          st.score -= scoring.wrongPenalty;
          st.breakdown.push({ label: `Wrong answer at ${stopById.get(e.stopId ?? '')?.s.name ?? '?'}`, pts: -scoring.wrongPenalty });
        }
        break;
      case 'finale_wrong':
        if (e.stopId && st.perStop[e.stopId]) st.perStop[e.stopId].wrong += 1;
        break;
      case 'ping':
        st.pings += 1;
        if (e.stopId && st.perStop[e.stopId]) st.perStop[e.stopId].pings += 1;
        break;
      case 'gm_hotcold':
        if (onCurrent) st.hotColdUnlockedByGm = true;
        break;
      case 'gm_message':
        st.messages.push(e);
        st.helpAt = null;
        break;
      case 'help':
        if (onCurrent) st.helpAt = e.t;
        break;
    }
  }
  return st;
}

export function minutesAtStop(st: TeamState, now: number): number {
  if (!st.arrivedAt || st.finished) return 0;
  return Math.max(0, (now - st.arrivedAt) / MIN);
}

export function elapsedMs(st: TeamState, now: number): number {
  if (!st.startedAt) return 0;
  return (st.finishedAt ?? now) - st.startedAt;
}

export function isFlagged(hunt: Hunt, st: TeamState, now: number): boolean {
  return st.started && !st.finished && (st.helpAt !== null || minutesAtStop(st, now) >= hunt.scoring.flagAfterMin);
}

export type HotColdStatus = { available: false; reason: 'off' | 'indoor' | 'locked' | 'finished' | 'not-started'; unlocksInMs?: number } | { available: true };

export function hotColdStatus(st: TeamState, now: number): HotColdStatus {
  if (!st.started) return { available: false, reason: 'not-started' };
  if (!st.stop) return { available: false, reason: 'finished' };
  if (!st.stop.hotCold.enabled) return { available: false, reason: 'off' };
  if (st.hotColdUnlockedByGm) return { available: true };
  const unlockAt = (st.arrivedAt ?? now) + st.stop.hotCold.unlockMin * MIN;
  if (now >= unlockAt) return { available: true };
  return { available: false, reason: 'locked', unlocksInMs: unlockAt - now };
}

/* ---------------- leaderboards ---------------- */

export interface RankRow {
  st: TeamState;
  rank: number;
}

export function rankTeams(states: TeamState[], now: number): RankRow[] {
  const sorted = [...states].sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.finished) - Number(a.finished) ||
      b.index - a.index ||
      elapsedMs(a, now) - elapsedMs(b, now) ||
      a.pings - b.pings ||
      a.team.name.localeCompare(b.team.name),
  );
  return sorted.map((st, i) => ({ st, rank: i + 1 }));
}

export interface PlayerRow {
  player: Player;
  team: Team;
  pts: number;
  solves: number;
  hints: number;
}

export function rankPlayers(hunt: Hunt, players: Player[], teams: Team[], events: HuntEvent[], session: SessionKind): PlayerRow[] {
  const teamById = new Map(teams.filter((t) => t.session === session).map((t) => [t.id, t]));
  const rows = new Map<string, PlayerRow>();
  for (const p of players) {
    const team = teamById.get(p.teamId);
    if (team) rows.set(p.id, { player: p, team, pts: 0, solves: 0, hints: 0 });
  }
  const tierByTeamStop = new Map<string, number>();
  for (const e of events) {
    if (e.session !== session || !e.playerId) continue;
    const r = rows.get(e.playerId);
    if (!r) continue;
    if (e.kind === 'solved' || e.kind === 'finale_open') {
      r.pts += hunt.scoring.solvePts;
      r.solves += 1;
    } else if (e.kind === 'hint') {
      const k = `${e.teamId}:${e.stopId}`;
      const tier = tierByTeamStop.get(k) ?? 0;
      tierByTeamStop.set(k, tier + 1);
      r.pts -= hunt.scoring.hintCosts[Math.min(2, tier)];
      r.hints += 1;
    } else if (e.kind === 'wrong') {
      r.pts -= hunt.scoring.wrongPenalty;
    }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.solves - a.solves || a.player.name.localeCompare(b.player.name));
}

/* ---------------- commands (validate → events) ---------------- */

export type CodeResult =
  | { kind: 'found'; stop: Stop; needsAnswer: boolean; events: NewEvent[] }
  | { kind: 'solved'; stop: Stop; events: NewEvent[] }
  | { kind: 'already'; stop: Stop; events: NewEvent[] }
  | { kind: 'later'; events: NewEvent[] }
  | { kind: 'unknown'; events: NewEvent[] }
  | { kind: 'blocked'; reason: string; events: NewEvent[] };

export function blockReason(st: TeamState, session: SessionState): string | null {
  if (session.ended) return 'The hunt has ended. Head to the toast!';
  if (session.paused) return 'The hunt is paused. Hold tight.';
  if (!st.started) return `Your wave (${st.team.wave}) hasn’t started yet.`;
  if (st.finished) return 'You’ve finished the hunt.';
  return null;
}

export function submitCode(hunt: Hunt, st: TeamState, session: SessionState, rawCode: string, playerId: string): CodeResult {
  const code = normalizeCode(rawCode);
  const idx = hunt.stops.findIndex((s) => normalizeCode(s.code) === code);
  if (idx < 0) return { kind: 'unknown', events: [] };
  const stop = hunt.stops[idx];
  if (idx < st.index) return { kind: 'already', stop, events: [] };
  const blocked = blockReason(st, session);
  if (blocked) return { kind: 'blocked', reason: blocked, events: [] };
  if (idx > st.index) return { kind: 'later', events: [] };
  const base = { teamId: st.team.id, playerId, stopId: stop.id };
  const isFinale = idx === finaleIndex(hunt);
  if (stop.answer || isFinale) {
    return { kind: 'found', stop, needsAnswer: true, events: st.found ? [] : [{ ...base, kind: 'found' }] };
  }
  return { kind: 'solved', stop, events: [{ ...base, kind: 'found' }, { ...base, kind: 'solved' }] };
}

export type AnswerResult = { kind: 'solved' | 'wrong' | 'not-found' | 'blocked'; reason?: string; events: NewEvent[] };

export function submitAnswer(_hunt: Hunt, st: TeamState, session: SessionState, input: string, playerId: string): AnswerResult {
  const blocked = blockReason(st, session);
  if (blocked) return { kind: 'blocked', reason: blocked, events: [] };
  const stop = st.stop!;
  if (!stop.answer) return { kind: 'not-found', events: [] };
  if (!st.found) return { kind: 'not-found', events: [] };
  const base = { teamId: st.team.id, playerId, stopId: stop.id };
  if (checkAnswer(stop.answer, input)) return { kind: 'solved', events: [{ ...base, kind: 'solved', data: { input } }] };
  return { kind: 'wrong', events: [{ ...base, kind: 'wrong', data: { input } }] };
}

export function revealHint(_hunt: Hunt, st: TeamState, session: SessionState, playerId: string): { ok: boolean; reason?: string; events: NewEvent[] } {
  const blocked = blockReason(st, session);
  if (blocked) return { ok: false, reason: blocked, events: [] };
  if (st.hintsShown >= 3) return { ok: false, reason: 'No hints left for this stop.', events: [] };
  return { ok: true, events: [{ kind: 'hint', teamId: st.team.id, playerId, stopId: st.stop!.id, data: { tier: st.hintsShown + 1 } }] };
}

export function tryFinale(hunt: Hunt, st: TeamState, session: SessionState, combo: string, playerId: string): { ok: boolean; reason?: string; events: NewEvent[] } {
  const blocked = blockReason(st, session);
  if (blocked) return { ok: false, reason: blocked, events: [] };
  const fin = hunt.stops[finaleIndex(hunt)];
  if (st.index !== finaleIndex(hunt)) return { ok: false, reason: 'Finish the other stops first.', events: [] };
  const base = { teamId: st.team.id, playerId, stopId: fin.id };
  if (combo === combination(hunt)) return { ok: true, events: [{ ...base, kind: 'finale_open' }] };
  return { ok: false, reason: 'Not quite. Check the order of your digits.', events: [{ ...base, kind: 'finale_wrong', data: { combo } }] };
}

/* ---------------- reports ---------------- */

export interface StopReport {
  stop: Stop;
  index: number;
  avgMin: number;
  hints: number;
  wrong: number;
  teams: number;
  verdict: 'Good' | 'Watch' | 'Review';
}

export function stopReport(hunt: Hunt, states: TeamState[]): StopReport[] {
  return hunt.stops.map((stop, index) => {
    const times = states.flatMap((s) => s.solved.filter((x) => x.index === index).map((x) => x.timeTakenMs / MIN));
    const avgMin = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
    const hints = states.reduce((a, s) => a + s.perStop[stop.id].hints, 0);
    const wrong = states.reduce((a, s) => a + s.perStop[stop.id].wrong, 0);
    const over = avgMin - stop.estMin;
    const verdict = over >= 4 || wrong >= 4 ? 'Review' : over > 0 ? 'Watch' : 'Good';
    return { stop, index, avgMin, hints, wrong, teams: times.length, verdict };
  });
}

export function fmtClock(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function stopLabel(hunt: Hunt, index: number): string {
  return index === finaleIndex(hunt) ? '★' : String(index + 1);
}

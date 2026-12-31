// Game engine: pure functions. All scoring, unlock order and answer checks live
// here so they can move to the API server unchanged ("never trust the client").
import { lockType } from './locks';
import * as C from './challenges';
import { effectiveHunt, featuresOf } from './features';
import { planGeo } from './planGeo';
import { haversineM } from './hotcold';
import { sealedAnswerMatches, sealedComboMatches, unsealDigit, unsealLetter, unsealSecondCode } from './seal';
import type { DeviceNeeds, EventKind, Hunt, HuntEvent, Phase, Player, SessionKind, SetupItem, Stop, StopGps, Team, PhysicalLock, VenueMapStyle, PlanFloor, PlanRoom, PlayerTheme } from './types';

export type NewEvent = Omit<HuntEvent, 'id' | 't' | 'session'>;

/** Every event kind (the server checks what organisers send against this). */
export const EVENT_KINDS: ReadonlySet<EventKind> = new Set<EventKind>(['join', 'found', 'challenge', 'solved', 'wrong', 'hint', 'ping', 'finale_wrong', 'finale_open', 'help', 'gm_unlock', 'gm_hint', 'gm_hotcold', 'gm_message', 'gm_lock', 'gm_approve', 'gm_reject', 'gm_points', 'announce', 'wave', 'pause', 'resume', 'end', 'unend', 'reveal', 'day']);

/** What a player's phone records (and may send to the server). The rest come from the Games Master. */
export const PLAYER_EVENT_KINDS: ReadonlySet<EventKind> = new Set<EventKind>(['found', 'challenge', 'solved', 'wrong', 'hint', 'ping', 'finale_wrong', 'finale_open', 'help', 'where']);

/** How often a phone shares where its team is, at most (the server drops more frequent ones). */
export const WHERE_EVERY_MS = 60_000;
export const WHERE_MIN_GAP_MS = 40_000;

/** A shared position worth keeping: a real place with a sensible accuracy. */
export function whereData(d: unknown): { lat: number; lng: number; acc: number } | null {
  const o = d && typeof d === 'object' ? d as Record<string, unknown> : {};
  const { lat, lng, acc } = o;
  if (typeof lat !== 'number' || typeof lng !== 'number' || typeof acc !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !(acc > 0 && acc < 5000)) return null;
  return { lat: +lat.toFixed(6), lng: +lng.toFixed(6), acc: Math.round(acc) };
}

/** Each team's latest shared position in a session. */
export function lastPositions(events: HuntEvent[], session: SessionKind): Map<string, { lat: number; lng: number; acc: number; t: number }> {
  const out = new Map<string, { lat: number; lng: number; acc: number; t: number }>();
  for (const e of events) {
    if (e.kind !== 'where' || e.session !== session || !e.teamId) continue;
    const w = whereData(e.data);
    if (w && (out.get(e.teamId)?.t ?? 0) <= e.t) out.set(e.teamId, { ...w, t: e.t });
  }
  return out;
}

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

export function checkAnswer(answer: NonNullable<Stop['answer']>, input: string, salt?: string): boolean {
  if (answer.hashes) return salt !== undefined && sealedAnswerMatches(answer, salt, input);
  if (answer.match === 'any') return !!input.trim();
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

/** Whether a stop gives a lockbox digit (plain in the organiser's copy, sealed in a player's). */
export function hasDigit(s: Stop): boolean {
  return s.digit !== undefined || !!s.sealedDigit?.length;
}

/** The digit a solving event earns: plain, unsealed by the answer or code, or carried by a GM unlock. */
function earnedDigit(hunt: Hunt, s: Stop, e: HuntEvent): number | null {
  if (s.digit !== undefined) return s.digit;
  if (!s.sealedDigit?.length) return null;
  if (typeof e.data?.digit === 'number') return e.data.digit;
  return hunt.seal ? unsealDigit(s, hunt.seal.salt, typeof e.data?.input === 'string' ? e.data.input : undefined) : null;
}

/** Whether a stop gives a letter of the mystery word (plain in the organiser's copy, sealed in a player's). */
export function hasLetter(s: Stop): boolean {
  return !!s.letter || !!s.sealedLetter?.length;
}

/** The letter a solving event earns, like earnedDigit. */
function earnedLetter(hunt: Hunt, s: Stop, e: HuntEvent): string | null {
  if (s.letter) return s.letter;
  if (!s.sealedLetter?.length) return null;
  if (typeof e.data?.letter === 'string') return e.data.letter;
  return hunt.seal ? unsealLetter(s, hunt.seal.salt, typeof e.data?.input === 'string' ? e.data.input : undefined) : null;
}

/** What players call the mystery word. */
export const mysteryTitle = (hunt: Hunt) => hunt.mysteryWord?.title?.trim() || 'Mystery Word';

/**
 * The checkpoints that give digits, in the organiser's order (Digit #1, #2, …), with
 * each one's place in this hunt's list. A team on a rotated route (routes.ts) finds
 * them in another order, but the cryptex always takes them in this one.
 */
export function digitSlots(hunt: Hunt): { s: Stop; i: number }[] {
  const at = (i: number) => hunt.order?.[i] ?? i;
  return hunt.stops.map((s, i) => ({ s, i })).filter(({ s }) => hasDigit(s)).sort((a, b) => at(a.i) - at(b.i));
}

/** Whether the finale's wheels are letters, set to the mystery word (else numbers: the checkpoints' digits). */
export function finaleOpensWithWord(hunt: Hunt): boolean {
  return hunt.stops[finaleIndex(hunt)]?.opensWith === 'word';
}

/** What opens the finale: the mystery word on letter wheels, or the digits in checkpoint order. */
export function combination(hunt: Hunt): string {
  if (finaleOpensWithWord(hunt)) return (hunt.mysteryWord?.word ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  return digitSlots(hunt).filter(({ s }) => s.digit !== undefined).map(({ s }) => String(s.digit)).join('');
}

/** The finale's real lock, if it has one (null: the cryptex on the phone, or no cryptex finale). */
export function physicalLock(hunt: Hunt): PhysicalLock | null {
  const i = finaleIndex(hunt);
  return i < 0 ? null : (hunt.stops[i].lock ?? null);
}

/** When a team reached the finale (the server's time, once its phone has synced), or null if it hasn't. */
export function finaleArrival(hunt: Hunt, st: TeamState): number | null {
  const fi = finaleIndex(hunt);
  if (fi < 0 || st.index < fi) return null;
  return fi === 0 ? st.startedAt : (st.solved.find((s) => s.index === fi - 1)?.t ?? null);
}

/**
 * At a finale with a second lock (lock.second): which lock this team opens. 'first' (the finale's own
 * cryptex or padlock) for the first team of its session to reach the finale, 'second' (the
 * combination padlock) for every team after it; null before it gets there or without a second lock.
 * The Games Master's choice (gm_lock) wins, and a team they give the first lock takes it from the others.
 */
export function finaleLock(hunt: Hunt, st: TeamState, states: TeamState[]): 'first' | 'second' | null {
  if (!physicalLock(hunt)?.second) return null;
  const mine = finaleArrival(hunt, st);
  if (mine === null) return null;
  if (st.lockChoice) return st.lockChoice;
  const rivals = states.filter((o) => o.team.id !== st.team.id && o.team.session === st.team.session);
  if (rivals.some((o) => o.lockChoice === 'first')) return 'second';
  const before = rivals.some((o) => {
    if (o.lockChoice === 'second') return false;
    const t = finaleArrival(hunt, o);
    return t !== null && (t < mine || (t === mine && o.team.id < st.team.id));
  });
  return before ? 'second' : 'first';
}

/** A second lock's code: digits for a padlock ('347'), or 2–6 numbers of one or two digits for a safe-style dial ('12-34-56'). */
export const SECOND_LOCK_CODE = /^(\d{2,10}|\d{1,2}(-\d{1,2}){1,5})$/;

/** What's typed as a second lock's code, tidied: spaces, commas, dots and dashes between numbers become one dash. */
export function cleanSecondLockCode(input: string): string {
  return input.replace(/[^\d\s,.\-–]/g, '').replace(/[\s,.\-–]+/g, '-').replace(/^-/, '').slice(0, 17);
}

/** A second lock's code as players see it: '12 – 34 – 56' for a dial, the digits for a padlock. */
export function secondLockCodeText(code: string): string {
  return code.split('-').join(' – ');
}

/** The second lock's code, if `combo` is the finale's combination (null: it isn't, or there's no second lock). */
export function secondLockCode(hunt: Hunt, combo: string): string | null {
  const second = physicalLock(hunt)?.second;
  if (!second) return null;
  const clean = finaleOpensWithWord(hunt) ? combo.toUpperCase().replace(/[^A-Z]/g, '') : combo.replace(/\D/g, '');
  if (hunt.seal) return sealedComboMatches(hunt, clean) ? unsealSecondCode(second.sealed ?? [], hunt.seal.salt, clean) : null;
  return clean && clean === combination(hunt) ? second.code : null;
}

/** "padlock" or "cryptex": what players open at the finale (locks.ts). */
export function lockName(hunt: Hunt): string {
  return lockType(physicalLock(hunt)).name;
}

/** The cryptex stop (the last one), or -1 when the game has no cryptex finale. */
export function finaleIndex(hunt: Hunt): number {
  return featuresOf(hunt).cryptex && hunt.stops.at(-1)?.type === 'Lockbox' ? hunt.stops.length - 1 : -1;
}

/** The mini-game a checkpoint's link opens. Never the finale's: players go straight to the lock. */
export function linkChallenge(hunt: Hunt, index: number) {
  return index === finaleIndex(hunt) ? undefined : hunt.stops[index]?.challenge;
}

/* ---------------- session-wide state ---------------- */

export interface SessionState {
  wavesStarted: Map<number, number>;
  paused: boolean;
  ended: boolean;
  endedAt: number | null; // when End hunt was pressed (null while it runs, or after Undo end)
  revealed: boolean;
  announcements: HuntEvent[];
}

export function sessionState(events: HuntEvent[], session: SessionKind): SessionState {
  const s: SessionState = { wavesStarted: new Map(), paused: false, ended: false, endedAt: null, revealed: false, announcements: [] };
  // An undo names what it takes back, so it works whatever order the events arrive in.
  const undone = new Set(events.flatMap((e) => (e.kind === 'unend' && e.session === session && Array.isArray(e.data?.undoes) ? e.data.undoes : [])));
  for (const e of events) {
    if (e.session !== session || undone.has(e.id)) continue;
    if (e.kind === 'wave') s.wavesStarted.set(Number(e.data?.n), e.t);
    else if (e.kind === 'pause') s.paused = true;
    else if (e.kind === 'resume') s.paused = false;
    else if (e.kind === 'end') {
      s.ended = true;
      s.endedAt = Math.min(s.endedAt ?? e.t, e.t); // pressed twice: the first one counts
    }
    else if (e.kind === 'reveal') s.revealed = true;
    else if (e.kind === 'announce') s.announcements.push(e);
  }
  return s;
}

/**
 * The session as it bears on something a phone recorded at `at`, perhaps without signal, and sent
 * later: a hunt ended or paused since then doesn't undo what a team had already done.
 */
export function sessionWhenRecorded(events: HuntEvent[], session: SessionKind, at: number): SessionState {
  const now = sessionState(events, session);
  if (!now.ended && !now.paused) return now;
  const then = sessionState(events.filter((e) => e.t <= at || !['end', 'pause', 'resume'].includes(e.kind)), session);
  const ended = now.ended && then.ended;
  return { ...now, ended, endedAt: ended ? now.endedAt : null, paused: now.paused && then.paused };
}

/** An End hunt that takes longer than this to reach the server is too old to act on. */
export const STALE_END_MS = 10 * MIN;

/* ---------------- event day (Games Master) ---------------- */

/**
 * The day itself, set by the Games Master (Games Master → Event day), not written into the hunt.
 * Every value is optional: a blank one is simply not shown or not applied.
 */
export interface EventDay {
  hosts: string; // shown under the title
  date: string; // as written, e.g. "Sat 19 December"
  windowStart: string; // HH:MM or ''
  windowEnd: string; // HH:MM or ''
  hideTopAfter: string; // HH:MM, or '' for 15 minutes before the window ends (never, with no window)
  timeLimitMin: number; // minutes from each wave's start; 0 = no limit
  /** Teams start in waves the Games Master starts one by one. Off (the default): one start for everyone, and late arrivals start as they join. */
  waves: boolean;
}

export const HIDE_BEFORE_END_MIN = 15;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = (v: unknown) => (typeof v === 'string' && HHMM.test(v.trim()) ? v.trim() : '');
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A day event's data, checked: bad times are dropped, the length kept to 0–1440 minutes. */
export function cleanDay(data: unknown): EventDay {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const m = Number(d.timeLimitMin);
  return {
    hosts: words(d.hosts, 120),
    date: words(d.date, 60),
    windowStart: time(d.windowStart),
    windowEnd: time(d.windowEnd),
    hideTopAfter: time(d.hideTopAfter),
    timeLimitMin: Number.isFinite(m) && m > 0 ? Math.round(Math.min(m, 1440)) : 0,
    waves: d.waves === true,
  };
}

/**
 * The wave a team made from a printed join code goes in, given the latest wave started (0: none).
 * With waves on, the next one to start. With waves off, the one running, so a late team starts
 * as it joins; unless it still needs a Builder team, when it waits for the Games Master.
 */
export function printedTeamWave(latestStarted: number, wavesOn: boolean, needsBuilderTeam: boolean): number {
  return wavesOn || needsBuilderTeam ? latestStarted + 1 : Math.max(1, latestStarted);
}

/** What a hunt written before the Games Master set the day said (published hunts carry these). */
export function dayFromHunt(hunt: Hunt): EventDay {
  return cleanDay({ hosts: hunt.couple, date: hunt.date, windowStart: hunt.windowStart, windowEnd: hunt.windowEnd, hideTopAfter: hunt.hideTopAfter, timeLimitMin: hunt.timeLimitMin });
}

/** The event day in force: the Games Master's latest setting, else what the hunt itself says. */
export function eventDay(hunt: Hunt, events: HuntEvent[]): EventDay {
  let set: HuntEvent | undefined;
  for (const e of events) if (e.kind === 'day' && e.session === 'live' && (!set || e.t >= set.t)) set = e;
  return set ? cleanDay(set.data) : dayFromHunt(hunt);
}

/** The day in one line, for pages that link to Event day: only what's set, then how teams start. */
export function daySummary(day: EventDay): string {
  return [
    day.hosts, day.date,
    day.windowStart && day.windowEnd ? `${day.windowStart}–${day.windowEnd}` : '',
    day.timeLimitMin ? `${day.timeLimitMin} minutes` : 'no time limit',
    day.waves ? 'starts in waves' : 'everyone starts together',
  ].filter(Boolean).join(' · ');
}

/** When the leaderboard hides the top three: the set time, else 15 minutes before the window ends, else never (''). */
export function hideTopAt(day: EventDay): string {
  if (day.hideTopAfter) return day.hideTopAfter;
  if (!day.windowEnd) return '';
  const [h, m] = day.windowEnd.split(':').map(Number);
  const t = (h * 60 + m - HIDE_BEFORE_END_MIN + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** Whether the top three are hidden now (until the Games Master reveals the results). */
export function topThreeHidden(day: EventDay, revealed: boolean, now: number): boolean {
  const at = hideTopAt(day);
  if (revealed || !at) return false;
  const d = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return hm >= at;
}

/** Hosts · date · venue, for under the title. */
export function dayLine(day: EventDay, venue: string): string {
  return [day.hosts, day.date, venue].filter(Boolean).join(' · ');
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
  huntEndedAt: number | null; // when the hunt ended for everyone: this team's clocks stop there
  arrivedAt: number | null; // when the current stop became active
  found: boolean; // current stop's trigger found
  challengeDone: boolean; // current stop's challenge solved (true when it has none)
  hintsShown: number; // for current stop
  solved: SolvedStop[];
  digits: { stop: Stop; index: number; digit: number }[];
  letters: { stop: Stop; index: number; letter: string }[]; // mystery-word letters, in the order found
  score: number;
  breakdown: { label: string; pts: number; stopId?: string }[]; // stopId: the checkpoint the points were won or lost at
  hintsUsed: number;
  wrongTotal: number;
  pings: number;
  hotColdUnlockedByGm: boolean;
  helpAt: number | null; // open help request at the current stop
  perStop: Record<string, StopStats>;
  messages: HuntEvent[];
  lastFound: { stop: Stop; t: number } | null;
  lockChoice: 'first' | 'second' | null; // the Games Master's choice of lock at a finale with a second lock
  /** Solved a checkpoint the Games Master checks (Stop.gmCheck), waiting for their Approve: the solve, held back. */
  awaiting: { stopId: string; t: number; by?: string; event: HuntEvent } | null;
  /** The Games Master's latest Send back at the current checkpoint (cleared on moving on). */
  sentBack: { t: number; reason: string } | null;
}

/** Biggest change one Games Master points adjustment may make, plus or minus. */
export const MAX_GM_POINTS = 1000;

/** A Games Master points adjustment's data, checked: a whole, non-zero number of points and a short reason. */
export function gmPointsData(d: unknown): { pts: number; reason?: string } | null {
  const o = d && typeof d === 'object' ? d as Record<string, unknown> : {};
  const pts = o.pts;
  if (typeof pts !== 'number' || !Number.isInteger(pts) || pts === 0 || Math.abs(pts) > MAX_GM_POINTS) return null;
  const reason = typeof o.reason === 'string' ? o.reason.trim().slice(0, 200) : '';
  return { pts, ...(reason ? { reason } : {}) };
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
    huntEndedAt: session.endedAt,
    arrivedAt: waveStart,
    found: false,
    challengeDone: !linkChallenge(hunt, 0),
    hintsShown: 0,
    solved: [],
    digits: [],
    letters: [],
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
    lockChoice: null,
    awaiting: null,
    sentBack: null,
  };

  const stopById = new Map(hunt.stops.map((s, i) => [s.id, { s, i }]));
  const solve = (e: HuntEvent, viaGm: boolean) => {
    const cur = hunt.stops[st.index];
    if (!cur || e.stopId !== cur.id) return;
    st.solved.push({ stopId: cur.id, index: st.index, t: e.t, by: e.playerId, viaGm, timeTakenMs: e.t - (st.arrivedAt ?? e.t) });
    st.score += scoring.solvePts;
    st.breakdown.push({ label: `${cur.name} solved${viaGm ? ' (GM unlock)' : ''}`, pts: scoring.solvePts, stopId: cur.id });
    const digit = hasDigit(cur) ? earnedDigit(hunt, cur, e) : null;
    if (digit !== null) st.digits.push({ stop: cur, index: st.index, digit });
    const letter = hasLetter(cur) ? earnedLetter(hunt, cur, e) : null;
    if (letter) st.letters.push({ stop: cur, index: st.index, letter });
    st.index += 1;
    st.stop = hunt.stops[st.index] ?? null;
    st.arrivedAt = e.t;
    st.found = false;
    st.challengeDone = !linkChallenge(hunt, st.index);
    st.hintsShown = 0;
    st.hotColdUnlockedByGm = false;
    st.helpAt = null;
    st.awaiting = null;
    st.sentBack = null;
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
      case 'challenge':
        if (onCurrent) st.challengeDone = true;
        break;
      case 'solved':
      case 'finale_open':
        if (st.awaiting) break; // already waiting for the Games Master here
        // A checkpoint the Games Master checks: the solve waits for their Approve.
        if (onCurrent && cur.gmCheck) st.awaiting = { stopId: cur.id, t: e.t, ...(e.playerId ? { by: e.playerId } : {}), event: e };
        else solve(e, false);
        break;
      case 'gm_unlock':
        solve(e, true);
        break;
      case 'gm_approve':
        // The held solve goes through now, with what it carried (the answer that unseals a digit, say).
        if (st.awaiting && e.stopId === st.awaiting.stopId) solve({ ...st.awaiting.event, t: e.t }, false);
        break;
      case 'gm_reject':
        if (st.awaiting && e.stopId === st.awaiting.stopId) {
          st.awaiting = null;
          st.sentBack = { t: e.t, reason: typeof e.data?.reason === 'string' ? e.data.reason : '' };
        }
        break;
      case 'gm_points': {
        const p = gmPointsData(e.data);
        if (!p) break;
        st.score += p.pts;
        st.breakdown.push({ label: p.reason ? `Games Master: ${p.reason}` : 'Games Master adjustment', pts: p.pts });
        break;
      }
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
          st.breakdown.push({ label: `Hint ${tier + 1} at ${cur.name}`, pts: -cost, stopId: cur.id });
        }
        break;
      }
      case 'wrong':
        st.wrongTotal += 1;
        if (e.stopId && st.perStop[e.stopId]) st.perStop[e.stopId].wrong += 1;
        if (scoring.wrongPenalty) {
          st.score -= scoring.wrongPenalty;
          st.breakdown.push({ label: `${e.data?.photo !== undefined ? 'Wrong photo' : 'Wrong answer'} at ${stopById.get(e.stopId ?? '')?.s.name ?? '?'}`, pts: -scoring.wrongPenalty, ...(e.stopId ? { stopId: e.stopId } : {}) });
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
      case 'gm_lock':
        st.lockChoice = e.data?.lock === 'first' || e.data?.lock === 'second' ? e.data.lock : null;
        break;
    }
  }
  return st;
}

/** The time a team's clocks show: now, or when the hunt ended. */
function clockAt(st: TeamState, now: number): number {
  return Math.min(now, st.huntEndedAt ?? now);
}

export function minutesAtStop(st: TeamState, now: number): number {
  if (!st.arrivedAt || st.finished) return 0;
  return Math.max(0, (clockAt(st, now) - st.arrivedAt) / MIN);
}

export function elapsedMs(st: TeamState, now: number): number {
  if (!st.startedAt) return 0;
  return Math.max(0, (st.finishedAt ?? clockAt(st, now)) - st.startedAt);
}

/** The countdown warnings phones give, in minutes left. */
export const COUNTDOWN_WARNINGS = [15, 5] as const;

/** Time left for a team under the hunt's time limit, or null with no limit (or not playing). */
export function timeLeftMs(hunt: Hunt, st: TeamState, now: number, limitMin = hunt.timeLimitMin): number | null {
  if (!limitMin || !st.startedAt || st.finished) return null;
  return st.startedAt + limitMin * MIN - now;
}

/** Which warning is due: 'up' at zero, else the smallest threshold reached (15, then 5), else null. */
export function countdownStage(leftMs: number | null): 15 | 5 | 'up' | null {
  if (leftMs === null) return null;
  if (leftMs <= 0) return 'up';
  const passed = COUNTDOWN_WARNINGS.filter((m) => leftMs <= m * MIN);
  return passed.length ? passed[passed.length - 1] : null;
}

/** Whether a team needs the Games Master now. Never once the hunt has ended. */
export function isFlagged(hunt: Hunt, st: TeamState, now: number): boolean {
  return st.started && !st.finished && !st.huntEndedAt && (st.helpAt !== null || st.awaiting !== null || minutesAtStop(st, now) >= hunt.scoring.flagAfterMin);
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
  const checked = new Set(hunt.stops.filter((s) => s.gmCheck).map((s) => s.id));
  const heldBy = new Map<string, string>(); // team:stop → who solved a checkpoint the Games Master checks
  for (const e of events) {
    if (e.session !== session) continue;
    // A checked checkpoint's solve counts for its solver once the Games Master approves it.
    if (e.kind === 'gm_approve') {
      const k = `${e.teamId}:${e.stopId}`;
      const r = rows.get(heldBy.get(k) ?? '');
      heldBy.delete(k);
      if (r) {
        r.pts += hunt.scoring.solvePts;
        r.solves += 1;
      }
      continue;
    }
    if (e.kind === 'gm_reject') heldBy.delete(`${e.teamId}:${e.stopId}`);
    if (!e.playerId) continue;
    const r = rows.get(e.playerId);
    if (!r) continue;
    if ((e.kind === 'solved' || e.kind === 'finale_open') && e.stopId && checked.has(e.stopId)) {
      const k = `${e.teamId}:${e.stopId}`;
      if (!heldBy.has(k)) heldBy.set(k, e.playerId);
    } else if (e.kind === 'solved' || e.kind === 'finale_open') {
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

/* ---------------- phases (time-based activation) ---------------- */

/** 'YYYY-MM-DDTHH:MM' local time → ms; blank or invalid → null (no limit). */
export function phaseTime(s?: string): number | null {
  if (!s) return null;
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? t : null;
}

export function toLocalInput(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export type PhaseOpen = 'open' | 'before' | 'between' | 'after';

function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : null;
}

function validWindows(phase: Phase): { from: number; to: number }[] {
  return (phase.daily ?? []).flatMap((w) => {
    const from = minutesOf(w.from);
    const to = minutesOf(w.to);
    return from === null || to === null || from === to ? [] : [{ from, to }];
  });
}

function inWindow(w: { from: number; to: number }, mins: number): boolean {
  return w.from < w.to ? mins >= w.from && mins < w.to : mins >= w.from || mins < w.to; // past midnight
}

export function phaseState(phase: Phase, now: number): PhaseOpen {
  const start = phaseTime(phase.start);
  const end = phaseTime(phase.end);
  if (start !== null && now < start) return 'before';
  if (end !== null && now >= end) return 'after';
  const wins = validWindows(phase);
  if (!wins.length) return 'open';
  const d = new Date(now);
  const mins = d.getHours() * 60 + d.getMinutes();
  if (wins.some((w) => inWindow(w, mins))) return 'open';
  return nextOpening(phase, now) === null ? 'after' : 'between';
}

/** The next moment the phase opens after `now`, or null if it never does again. */
export function nextOpening(phase: Phase, now: number): number | null {
  const start = phaseTime(phase.start);
  const end = phaseTime(phase.end);
  const wins = validWindows(phase);
  const from = start !== null && start > now ? start : now;
  if (!wins.length) return start !== null && start > now && (end === null || start < end) ? start : null;
  // Scan window starts over the next 8 days (and the start moment itself, if it lands inside a window).
  const candidates: number[] = [];
  const day0 = new Date(from);
  day0.setHours(0, 0, 0, 0);
  for (let k = 0; k <= 8; k++) {
    for (const w of wins) {
      const d = new Date(day0);
      d.setDate(d.getDate() + k);
      d.setHours(Math.floor(w.from / 60), w.from % 60, 0, 0);
      candidates.push(d.getTime());
    }
  }
  if (start !== null && start > now) {
    const sd = new Date(start);
    if (wins.some((w) => inWindow(w, sd.getHours() * 60 + sd.getMinutes()))) candidates.push(start);
  }
  const next = candidates.filter((t) => t > now && t >= from && (end === null || t < end)).sort((a, b) => a - b)[0];
  return next ?? null;
}

/** Plain-English schedule, e.g. "12 Jun 18:00 – 13 Jun 01:00 · daily 18:00–19:45, 20:00–23:00". */
export function describeSchedule(phase: Phase): string {
  const fmt = (s?: string) => {
    const t = phaseTime(s);
    return t === null ? null : `${new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${fmtClock(t)}`;
  };
  const a = fmt(phase.start);
  const b = fmt(phase.end);
  const range = a && b ? `${a} – ${b}` : a ? `From ${a}` : b ? `Until ${b}` : 'Any day';
  const wins = (phase.daily ?? []).filter((w) => minutesOf(w.from) !== null && minutesOf(w.to) !== null);
  return wins.length ? `${range} · daily ${wins.map((w) => `${w.from}–${w.to}`).join(', ')}` : `${range} · all day`;
}

export function phaseOf(hunt: Hunt, stop: Stop | null | undefined): Phase | undefined {
  return stop?.phaseId ? hunt.phases?.find((p) => p.id === stop.phaseId) : undefined;
}

/** A log entry's time: "19:15" today, otherwise with its date, "Sat 12 Jun 19:15". */
export function fmtLogTime(t: number, now: number): string {
  const d = new Date(t);
  if (d.toDateString() === new Date(now).toDateString()) return fmtClock(t);
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${fmtClock(t)}`;
}

/** "at 19:15" today, "tomorrow at 19:15", otherwise "on Sat 12 Jun at 19:15". */
export function fmtWhen(t: number, now: number): string {
  const d = new Date(t);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === new Date(now).toDateString()) return `at ${fmtClock(t)}`;
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow at ${fmtClock(t)}`;
  return `on ${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} at ${fmtClock(t)}`;
}

export interface PhaseBlock {
  phase: Phase;
  state: Exclude<PhaseOpen, 'open'>;
  opensAt: number | null; // next opening, if any
  title: string;
  message: string;
}

/** Why this stop can't be played right now because of its phase, or null. `now` null ignores phases (playtests, dry runs). */
export function phaseBlock(hunt: Hunt, stop: Stop | null | undefined, now: number | null): PhaseBlock | null {
  const phase = phaseOf(hunt, stop);
  if (!phase || now === null) return null;
  const state = phaseState(phase, now);
  if (state === 'open') return null;
  const opensAt = state === 'after' ? null : nextOpening(phase, now);
  const when = opensAt !== null ? `${phase.name} opens ${state === 'between' ? 'again ' : ''}${fmtWhen(opensAt, now)}.` : '';
  const title = state === 'before' ? `${phase.name} isn’t open yet` : state === 'between' ? `${phase.name} is closed right now` : `${phase.name} has closed`;
  const extra = state === 'before' ? phase.beforeMsg : state === 'between' ? phase.betweenMsg : phase.afterMsg;
  return { phase, state, opensAt, title, message: [when, extra].filter(Boolean).join(' ') };
}

export type CodeResult =
  | { kind: 'found'; stop: Stop; needsAnswer: boolean; events: NewEvent[] }
  | { kind: 'challenge'; stop: Stop; events: NewEvent[] } // found; now solve the link's puzzle
  | { kind: 'closed'; stop: Stop; block: PhaseBlock; events: NewEvent[] } // its phase isn't open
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
  if (st.awaiting) return 'Waiting for the Games Master to check this checkpoint.';
  return null;
}

export function submitCode(hunt: Hunt, st: TeamState, session: SessionState, rawCode: string, playerId: string, now: number | null = Date.now()): CodeResult {
  const code = normalizeCode(rawCode);
  const idx = hunt.stops.findIndex((s) => normalizeCode(s.code) === code);
  if (idx < 0) return { kind: 'unknown', events: [] };
  const stop = hunt.stops[idx];
  if (idx < st.index) return { kind: 'already', stop, events: [] };
  const pb = phaseBlock(hunt, stop, now);
  if (pb) return { kind: 'closed', stop, block: pb, events: [] };
  const blocked = blockReason(st, session);
  if (blocked) return { kind: 'blocked', reason: blocked, events: [] };
  if (idx > st.index) return { kind: 'later', events: [] };
  const base = { teamId: st.team.id, playerId, stopId: stop.id };
  const isFinale = idx === finaleIndex(hunt);
  const foundEv: NewEvent[] = st.found ? [] : [{ ...base, kind: 'found', data: { code } }];
  if (stop.type === 'Mini-game') {
    if (!stop.challenge) return { kind: 'blocked', reason: 'This mini-game checkpoint has no game set up yet.', events: [] };
    if (!st.challengeDone) return { kind: 'challenge', stop, events: foundEv };
  }
  if (!st.challengeDone) return { kind: 'challenge', stop, events: foundEv };
  if (stop.answer || isFinale) return { kind: 'found', stop, needsAnswer: true, events: foundEv };
  return { kind: 'solved', stop, events: [...foundEv, { ...base, kind: 'solved' }] };
}

export type ChallengeResult =
  | { kind: 'solved' | 'cleared'; stop: Stop; events: NewEvent[] } // cleared: answer or cryptex still to do
  | { kind: 'wrong' | 'not-found' | 'blocked'; reason?: string; events: NewEvent[] };

/** Check the moves a player made on the link's puzzle by replaying them. */
export function submitChallenge(hunt: Hunt, st: TeamState, session: SessionState, proof: C.Proof, playerId: string, now: number | null = Date.now()): ChallengeResult {
  const blocked = blockReason(st, session) ?? phaseBlock(hunt, st.stop, now)?.message;
  if (blocked) return { kind: 'blocked', reason: blocked, events: [] };
  const stop = st.stop!;
  if (!linkChallenge(hunt, st.index) || !stop.challenge || (!st.found && stop.type !== 'Mini-game')) return { kind: 'not-found', events: [] };
  if (st.challengeDone) return { kind: 'cleared', stop, events: [] };
  if (!C.verify(stop.challenge, stop.code, proof)) return { kind: 'wrong', reason: 'That didn’t check out. Try again.', events: [] };
  const base = { teamId: st.team.id, playerId, stopId: stop.id };
  const events: NewEvent[] = [
    ...(!st.found ? [{ ...base, kind: 'found' as const, data: { code: normalizeCode(stop.code) } }] : []),
    { ...base, kind: 'challenge', data: { proof } },
  ];
  if (stop.answer || st.index === finaleIndex(hunt)) return { kind: 'cleared', stop, events };
  return { kind: 'solved', stop, events: [...events, { ...base, kind: 'solved' }] };
}

export type PhotoResult = { kind: 'wrong' | 'ignored'; reason?: string; events: NewEvent[] };

/**
 * The camera recognised one of a Photo stop's decoys: a wrong guess, with the
 * usual wrong-answer penalty. (The target photo submits the stop's code.)
 */
export function submitPhotoDecoy(hunt: Hunt, st: TeamState, session: SessionState, decoy: number, playerId: string, now: number | null = Date.now()): PhotoResult {
  const stop = st.stop;
  if (!stop || stop.type !== 'Photo' || !stop.photo || st.found) return { kind: 'ignored', events: [] };
  if (!Number.isInteger(decoy) || decoy < 0 || decoy >= stop.photo.decoys.length) return { kind: 'ignored', events: [] };
  const blocked = blockReason(st, session) ?? phaseBlock(hunt, stop, now)?.message;
  if (blocked) return { kind: 'ignored', reason: blocked, events: [] };
  return { kind: 'wrong', events: [{ teamId: st.team.id, playerId, stopId: stop.id, kind: 'wrong', data: { photo: decoy } }] };
}

export type AnswerResult = { kind: 'solved' | 'wrong' | 'not-found' | 'blocked'; reason?: string; events: NewEvent[] };

export function submitAnswer(hunt: Hunt, st: TeamState, session: SessionState, input: string, playerId: string, now: number | null = Date.now()): AnswerResult {
  const blocked = blockReason(st, session) ?? phaseBlock(hunt, st.stop, now)?.message;
  if (blocked) return { kind: 'blocked', reason: blocked, events: [] };
  const stop = st.stop!;
  if (!stop.answer) return { kind: 'not-found', events: [] };
  // A real lock with a word inside: the word is the finale's answer, typed once the box is open.
  const wordFinale = st.index === finaleIndex(hunt) && stop.lock?.finish === 'word';
  if (!st.found && stop.type !== 'Clue' && !wordFinale) return { kind: 'not-found', events: [] };
  if (!st.challengeDone) return { kind: 'not-found', reason: `Solve the ${C.challengeName(stop.challenge!.kind).toLowerCase()} first.`, events: [] };
  const base = { teamId: st.team.id, playerId, stopId: stop.id };
  if (checkAnswer(stop.answer, input, hunt.seal?.salt)) return { kind: 'solved', events: [{ ...base, kind: 'solved', data: { input } }] };
  return { kind: 'wrong', events: [{ ...base, kind: 'wrong', data: { input } }] };
}

export function revealHint(hunt: Hunt, st: TeamState, session: SessionState, playerId: string, now: number | null = Date.now()): { ok: boolean; reason?: string; events: NewEvent[] } {
  const blocked = blockReason(st, session) ?? phaseBlock(hunt, st.stop, now)?.message;
  if (blocked) return { ok: false, reason: blocked, events: [] };
  if (!featuresOf(hunt).hints) return { ok: false, reason: 'This hunt has no hints.', events: [] };
  if (st.hintsShown >= 3) return { ok: false, reason: 'No hints left for this checkpoint.', events: [] };
  return { ok: true, events: [{ kind: 'hint', teamId: st.team.id, playerId, stopId: st.stop!.id, data: { tier: st.hintsShown + 1 } }] };
}

export function tryFinale(hunt: Hunt, st: TeamState, session: SessionState, combo: string, playerId: string, now: number | null = Date.now()): { ok: boolean; reason?: string; events: NewEvent[] } {
  const blocked = blockReason(st, session) ?? phaseBlock(hunt, st.stop, now)?.message;
  if (blocked) return { ok: false, reason: blocked, events: [] };
  const fin = hunt.stops[finaleIndex(hunt)];
  if (st.index !== finaleIndex(hunt)) return { ok: false, reason: 'Finish the other checkpoints first.', events: [] };
  if (!st.challengeDone) return { ok: false, reason: 'Scan the cryptex tag and solve its challenge first.', events: [] };
  // A real lock whose finish is recorded another way: the combination alone doesn't finish the hunt.
  if (fin.lock?.finish === 'word') return { ok: false, reason: `Open the ${lockName(hunt)}, then type the word you find inside.`, events: [] };
  if (fin.lock?.finish === 'host') return { ok: false, reason: `Show the host your open ${lockName(hunt)}: they’ll mark you finished.`, events: [] };
  const base = { teamId: st.team.id, playerId, stopId: fin.id };
  const word = fin.opensWith === 'word';
  if (word) combo = combo.toUpperCase().replace(/[^A-Z]/g, '');
  if (hunt.seal ? sealedComboMatches(hunt, combo) : combo === combination(hunt)) return { ok: true, events: [{ ...base, kind: 'finale_open', data: { combo } }] };
  return { ok: false, reason: word ? 'Not quite. Try your letters in another order.' : 'Not quite. Check the order of your digits.', events: [{ ...base, kind: 'finale_wrong', data: { combo } }] };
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
    const times = states.flatMap((s) => s.solved.filter((x) => x.stopId === stop.id).map((x) => x.timeTakenMs / MIN));
    const avgMin = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
    const hints = states.reduce((a, s) => a + s.perStop[stop.id].hints, 0);
    const wrong = states.reduce((a, s) => a + s.perStop[stop.id].wrong, 0);
    const over = avgMin - stop.estMin;
    const verdict = over >= 4 || wrong >= 4 ? 'Review' : over > 0 ? 'Watch' : 'Good';
    return { stop, index, avgMin, hints, wrong, teams: times.length, verdict };
  });
}

/** A placeholder's key: {checkpoint} is the newer name for {stop}, and both work. */
const placeholderKey = (k: string) => (k.toLowerCase() === 'team' ? 'team' : 'stop');

/** Fill a Games Master message's placeholders: {team} and {checkpoint} or {stop} (the team's current checkpoint). */
export function fillMessage(text: string, ctx: { team?: string; stop?: string }): string {
  return text.replace(/\{(team|stop|checkpoint)\}/gi, (m, k: string) => ctx[placeholderKey(k)] ?? m);
}

/** Placeholders a message uses that this context can't fill (e.g. {stop} in an announcement). */
export function unfilledPlaceholders(text: string, ctx: { team?: string; stop?: string }): string[] {
  return [...new Set([...text.matchAll(/\{(team|stop|checkpoint)\}/gi)].map((m) => m[1].toLowerCase()))].filter((k) => !ctx[placeholderKey(k)]);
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

// ---- Setup: GPS coordinates ----
// A hot-or-cold stop has no usable target until crew stand at the hiding spot and
// save a reading, so GPS is a required setup step for those items.
export function gpsRequired(hunt: Hunt, item: SetupItem): boolean {
  return !!hunt.stops.find((s) => s.id === item.stopId)?.hotCold.enabled;
}

export function gpsDone(item: SetupItem): boolean {
  return !!item.gpsSkipped || (!!item.gps && item.gpsCheck?.outcome !== 'mismatch');
}

/** What the signal check at an item's spot found, or null if it hasn't been done. */
export function signalAt(item: SetupItem): { level: 'good' | 'weak' | 'none'; text: string } | null {
  if (!item.signal) return null;
  const { ms } = item.signal;
  if (ms === null) return { level: 'none', text: 'No signal' };
  return ms > 1500 ? { level: 'weak', text: `Weak signal (${(ms / 1000).toFixed(1)} s)` } : { level: 'good', text: `Good signal (${ms} ms)` };
}

/** The stop's location (falls back to the legacy hot-or-cold target). */
export function stopGps(stop: Stop | null | undefined): StopGps | undefined {
  if (!stop) return undefined;
  if (stop.gps) return stop.gps;
  const { lat, lng } = stop.hotCold;
  return lat !== undefined && lng !== undefined ? { lat, lng, by: 'estimate' } : undefined;
}

const CAMERA_TYPES = new Set<Stop['type']>(['QR', 'QR + NFC', 'Lockbox', 'Photo', 'Sight']);

/**
 * What a player's phone must allow to play this hunt: the camera where a
 * checkpoint is scanned or recognised, location where hot or cold has a target
 * or a sight checkpoint has a geofence. A preview without stops carries its answer.
 */
export function deviceNeeds(hunt: Hunt): DeviceNeeds {
  if (!hunt.stops.length) return hunt.needs ?? { camera: false, location: false };
  const stops = effectiveHunt(hunt).stops;
  return {
    camera: stops.some((s) => CAMERA_TYPES.has(s.type)),
    location: stops.some((s) => (s.hotCold.enabled && !!stopGps(s)) || (!!s.sight && !!plannedGps(s))),
  };
}

/** A real planned location (walked, typed in or set on site), not a site-plan estimate. */
export function plannedGps(stop: Stop | null | undefined): StopGps | undefined {
  const g = stopGps(stop);
  return g && g.by !== 'estimate' ? g : undefined;
}

export const GPS_SOURCE: Record<StopGps['by'], string> = { walk: 'Route walk', setup: 'Set on site', manual: 'Typed in', estimate: 'Estimate from site plan', map: 'Placed on the map', photo: 'From a photo' };
/** How the venue is mapped: as chosen, or from what the hunt has (a plan and no GPS: the plan; GPS or hot or cold: the map). */
export function venueMapStyle(h: Hunt): VenueMapStyle {
  if (h.venueMap) return h.venueMap;
  const gps = h.stops.some((s) => plannedGps(s)) || featuresOf(h).hotCold;
  if (h.sitePlan) return gps ? 'both' : 'plan';
  return gps ? 'gps' : 'plan';
}
export const VENUE_MAP_STYLES: [VenueMapStyle, string, string][] = [
  ['gps', 'Real map (GPS)', 'Outdoor trails: checkpoints on a street or satellite map, with GPS locations'],
  ['plan', 'Site plan picture', 'A house, hall or table: your own picture of the venue, with pins on it'],
  ['both', 'Both', 'A site plan and a real map: each checkpoint on both'],
];
/** How players' phones look: as chosen, or Outdoor for GPS or hot-or-cold venues and Indoor (dark) otherwise. */
export function playerThemeOf(h: Hunt): PlayerTheme {
  if (h.playerTheme) return h.playerTheme;
  return venueMapStyle(h) !== 'plan' || featuresOf(h).hotCold ? 'outdoor' : 'indoor';
}
export const PLAYER_THEMES: [PlayerTheme, string, string][] = [
  ['outdoor', 'Outdoor', 'High contrast for daylight: black on white, bolder text'],
  ['indoor', 'Indoor', 'Dark, for dim rooms and evenings: easy on the eyes and the battery'],
  ['auto', 'Automatic', 'Follows each phone’s own light or dark setting'],
];

/** Every plan picture: the main one (id '') then any more floors. */
export function floorsOf(h: Hunt): PlanFloor[] {
  const more = h.moreFloors ?? [];
  return [{ id: '', name: h.sitePlanName || (more.length ? 'Ground floor' : 'Site plan'), plan: h.sitePlan, fit: h.sitePlanFit, rooms: h.planRooms, geo: h.planGeo }, ...more];
}
/** Which plan a checkpoint is on (one on a removed floor counts as the main plan). */
export function floorOf(h: Hunt, s: Stop): string {
  const f = s.map.floor ?? '';
  return f && (h.moreFloors ?? []).some((x) => x.id === f) ? f : '';
}
/** Change a plan's details, wherever they're kept. */
export function patchFloor(h: Hunt, id: string, patch: Partial<Omit<PlanFloor, 'id'>>) {
  if (!id) {
    const set = <K extends keyof Hunt>(k: K, v: Hunt[K] | undefined) => { if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete h[k]; else h[k] = v; };
    if ('name' in patch) set('sitePlanName', patch.name);
    if ('plan' in patch) set('sitePlan', patch.plan);
    if ('fit' in patch) set('sitePlanFit', patch.fit === 'shape' ? undefined : patch.fit);
    if ('rooms' in patch) set('planRooms', patch.rooms);
    if ('geo' in patch) set('planGeo', patch.geo);
    return;
  }
  const f = h.moreFloors?.find((x) => x.id === id);
  if (f) Object.assign(f, patch);
}
/** The room named nearest a point on a plan, if one is close (within 12 of 100). */
export function roomAt(floor: PlanFloor, x: number, y: number): PlanRoom | undefined {
  let best: PlanRoom | undefined; let d = 12;
  for (const r of floor.rooms ?? []) { const k = Math.hypot(r.x - x, r.y - y); if (k < d) { d = k; best = r; } }
  return best;
}

/**
 * Put a checkpoint's pin on a plan. Near a named room, the room becomes its location, if the location
 * is still a placeholder, empty, or another room's name (the pin moved rooms). Returns that room's name.
 */
/** Move pins already on the plan (lining up, spacing, nudging): only where they sit, not their floor or location. */
export function movePins(h: Hunt, moves: { id: string; x: number; y: number }[]) {
  for (const m of moves) {
    const s = h.stops.find((t) => t.id === m.id);
    if (s && onPlan(s)) s.map = { ...s.map, x: m.x, y: m.y };
  }
}

export function placeOnPlan(h: Hunt, stopId: string, floorId: string, x: number, y: number): string | undefined {
  const s = h.stops.find((t) => t.id === stopId);
  return s && pinStop(h, s, floorId, x, y);
}
/** placeOnPlan for a checkpoint in hand (`h` is only read, for its floors and rooms). */
export function pinStop(h: Hunt, s: Stop, floorId: string, x: number, y: number): string | undefined {
  s.map = { x, y, ...(floorId ? { floor: floorId } : {}) };
  const floors = floorsOf(h);
  // A plan lined up with the map: the pin gives an estimated place, unless there's a real one.
  const geo = planGeo(floors.find((f) => f.id === floorId)?.geo);
  if (geo && !plannedGps(s)) s.gps = { ...geo.toMap(x, y), by: 'estimate' };
  const room = roomAt(floors.find((f) => f.id === floorId) ?? floors[0], x, y);
  const loc = s.location.trim();
  const roomNames = new Set(floors.flatMap((f) => (f.rooms ?? []).map((r) => r.name)));
  if (room && (!loc || /^\[.*\]$/.test(loc) || roomNames.has(loc))) { s.location = room.name; return room.name; }
  return undefined;
}

/**
 * Catch up a lined-up plan with the map: checkpoints on it without a real GPS location get an estimate
 * from their pin, and checkpoints with a real location but not on any plan get a pin (if it falls on it).
 */
export function fillFromPlan(h: Hunt, floorId: string): { estimated: number; pinned: number } {
  const geo = planGeo(floorsOf(h).find((f) => f.id === floorId)?.geo);
  let estimated = 0; let pinned = 0;
  if (!geo) return { estimated, pinned };
  for (const s of h.stops) {
    const real = plannedGps(s);
    if (onPlan(s) && floorOf(h, s) === floorId && !real) {
      s.gps = { ...geo.toMap(s.map.x, s.map.y), by: 'estimate' };
      estimated++;
    } else if (!onPlan(s) && real) {
      const p = geo.toPlan(real.lat, real.lng);
      if (p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 70) { s.map = { ...p, ...(floorId ? { floor: floorId } : {}) }; pinned++; }
    }
  }
  return { estimated, pinned };
}

/** Checkpoints not on the site plan yet (added since the plan was drawn). */
/**
 * On the site plan: placed, and inside it (pins live in a 100 × 70 space). A pin outside it, from a
 * hand-edited hunt file, would be drawn off the plan's edge, where nobody can see or drag it.
 */
export const onPlan = (s: Pick<Stop, 'map'>) => !s.map.unplaced && s.map.x >= 0 && s.map.x <= 100 && s.map.y >= 0 && s.map.y <= 70;
export const offPlan = (h: Hunt) => h.stops.filter((s) => !onPlan(s));
/** Checkpoints without a real GPS location yet. */
export const offMap = (h: Hunt) => h.stops.filter((s) => !plannedGps(s));

/** Set from a desk, not by a phone at the spot: fine for planning; confirm on site for hot or cold. */
export const gpsFromDesk = (g: StopGps | undefined) => !!g && (g.by === 'map' || g.by === 'manual' || g.by === 'photo');

/** How far a setup reading may be from the plan and still count as the same spot. */
export function confirmToleranceM(planned: StopGps, readingAcc: number): number {
  return Math.round(Math.max(15, Math.min(40, (planned.acc ?? 10) + readingAcc)));
}

export function compareToPlan(planned: StopGps, reading: { lat: number; lng: number; acc: number }): { distM: number; tolM: number; within: boolean } {
  const distM = Math.round(haversineM(planned, reading));
  const tolM = confirmToleranceM(planned, reading.acc);
  return { distM, tolM, within: distM <= tolM };
}

// One hunt on this phone: kept in the phone's storage, played with the shared engine
// (src/shared), and kept in step with the hunt server. Everything here works without signal
// once the player has joined: what they do is stored first and sent when it can be.
//
// No React or React Native in here, so the tests run it against the real server code.
import * as E from '../../../src/shared/engine';
import { effectiveHunt } from '../../../src/shared/features';
import { huntForTeam } from '../../../src/shared/routes';
import { parseGameLink } from '../../../src/shared/slug';
import type { PlaySnapshot, PlaySync } from '../../../src/shared/api';
import type { Proof } from '../../../src/shared/challenges';
import type { Hunt, HuntEvent, Player, Team } from '../../../src/shared/types';
import { ApiFailure, type JoinBody, type PlayApi } from './api';

/** The phone's storage. Each write is saved before it returns. */
export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

interface Me {
  playerId: string;
  teamId: string;
  token: string;
  run?: number;
}

/** What changes while playing. Written in one go, so an event can never be kept without its place in the queue. */
interface Live {
  me: Me | null;
  teams: Team[];
  players: Player[];
  events: HuntEvent[];
  cursor: number;
  outbox: string[]; // events the server hasn't confirmed
  refused: HuntEvent[]; // solves the server turned down: told to the player, never dropped in silence
  signedOut: { name: string; code: string; run?: number } | null;
}

interface Published {
  version: number;
  hunt: Hunt;
}

export interface View {
  slug: string;
  published: Published | null;
  live: Live;
}

export type OpenResult = 'ok' | 'missing' | 'offline';
export type JoinResult = { ok: true } | { ok: false; error: string; sameName?: boolean };

const BLANK: Live = { me: null, teams: [], players: [], events: [], cursor: 0, outbox: [], refused: [], signedOut: null };
const BATCH = 200; // the server's limit per call

export const isSoloCode = (code: string) => E.normalizeCode(code).startsWith('SOLO');

export class Play {
  private v: View;
  private listeners = new Set<() => void>();
  private syncing: Promise<void> | null = null;
  private again = false;
  /** This phone has solved something and not yet heard back how every team stands since: see race. */
  private unsettled: boolean;

  constructor(readonly slug: string, private store: Store, private api: PlayApi, private now: () => number = Date.now) {
    this.v = { slug, published: this.read<Published>('hunt'), live: { ...BLANK, ...this.read<Live>('live') } };
    this.unsettled = this.solvesWaiting;
  }

  /* ---------------- state ---------------- */

  /** The current state. A new object each time anything changes. */
  get view(): View {
    return this.v;
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };

  private key = (part: 'hunt' | 'live') => `cluehunt.${part}.${this.slug}`;

  private read<T>(part: 'hunt' | 'live'): T | null {
    try {
      return JSON.parse(this.store.get(this.key(part)) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  private setLive(change: Partial<Live>) {
    const live = { ...this.v.live, ...change };
    this.store.set(this.key('live'), JSON.stringify(live));
    this.v = { ...this.v, live };
    this.listeners.forEach((l) => l());
  }

  private setPublished(snap: PlaySnapshot) {
    const published = { version: snap.version, hunt: snap.hunt };
    this.store.set(this.key('hunt'), JSON.stringify(published));
    this.v = { ...this.v, published };
    this.listeners.forEach((l) => l());
  }

  /** The hunt as published: a preview without checkpoints until this phone joins. */
  get hunt(): Hunt | null {
    return this.v.published && effectiveHunt(this.v.published.hunt);
  }

  get me(): { player: Player; team: Team } | null {
    const { me, players, teams } = this.v.live;
    const player = me && players.find((p) => p.id === me.playerId);
    const team = player && teams.find((t) => t.id === player.teamId);
    return player && team ? { player, team } : null;
  }

  /** This team's hunt (its own route; the server has already put in its own content), session and progress. */
  get state() {
    const me = this.me;
    const all = this.hunt;
    if (!me || !all) return null;
    const { events } = this.v.live;
    const hunt = huntForTeam(all, me.team, events);
    const session = E.sessionState(events, me.team.session);
    return { ...me, hunt, session, st: E.deriveTeam(hunt, me.team, events, session) };
  }

  /** How every team in this player's session stands, as far as this phone has heard. */
  get teamStates(): E.TeamState[] {
    const me = this.me;
    const all = this.hunt;
    if (!me || !all) return [];
    const { events, teams } = this.v.live;
    const session = E.sessionState(events, me.team.session);
    return teams.filter((t) => t.session === me.team.session).map((t) => E.deriveTeam(huntForTeam(all, t, events), t, events, session));
  }

  private get solvesWaiting(): boolean {
    const ids = new Set(this.v.live.outbox);
    return this.v.live.events.some((e) => e.kind === 'solved' && ids.has(e.id));
  }

  /**
   * At a finale with a second lock on the box: which lock this team opens, and who has the first. Null without one, or
   * before the team gets there. `checking` until the server has this team's arrival and has said who else was there
   * before it, so a phone never says "you're first" and then changes its mind.
   */
  get race(): { lock: 'first' | 'second'; first: string | null; chosen: boolean; checking: boolean } | null {
    const s = this.state;
    const all = this.hunt;
    if (!s || !all || !E.physicalLock(s.hunt)?.second) return null;
    const states = this.teamStates;
    const lock = E.finaleLock(s.hunt, s.st, states);
    if (!lock) return null;
    const first = states.find((o) => o.team.id !== s.team.id && E.finaleLock(s.hunt, o, states) === 'first')?.team.name ?? null;
    // chosen: the Games Master gave out a lock, so "got here first" may not be true.
    return { lock, first, chosen: states.some((o) => o.lockChoice), checking: this.unsettled };
  }

  /** Updates waiting for signal. */
  get waiting(): number {
    return this.v.live.outbox.length;
  }

  /** Solves the server refused and nobody on the team has solved since. */
  get refusedSolves(): HuntEvent[] {
    const s = this.state;
    return s ? this.v.live.refused.filter((e) => !s.st.solved.some((x) => x.stopId === e.stopId)) : [];
  }

  dismissRefused() {
    this.setLive({ refused: [] });
  }

  /* ---------------- opening, joining, leaving ---------------- */

  /** Fetch the hunt. Someone already playing carries on from this phone's copy, with or without signal. */
  async open(): Promise<OpenResult> {
    if (this.v.live.me) {
      await this.sync();
      if (this.v.live.me) return 'ok';
    }
    try {
      const snap = await this.api.snapshot(this.slug);
      if (this.v.live.me) return 'ok'; // joined while this was on its way
      this.setPublished(snap);
      // A new run has started since this phone was signed out: there's nothing to carry on.
      const out = this.v.live.signedOut;
      if (out && snap.hunt.liveRun !== undefined && out.run !== snap.hunt.liveRun) this.setLive({ signedOut: null });
      return 'ok';
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 404) return 'missing';
      return 'offline';
    }
  }

  async join(body: JoinBody): Promise<JoinResult> {
    const name = body.name.trim();
    if (!name) return { ok: false, error: 'Add your name so the Games Master knows who you are.' };
    const stuck = await this.sendFirst();
    if (stuck) return { ok: false, error: stuck };
    try {
      const r = await this.api.join(this.slug, { ...body, name });
      const run = this.v.published?.hunt.liveRun;
      // Kept at once: if signal goes before the hunt arrives, this phone is still this player.
      this.setLive({ ...BLANK, me: { playerId: r.player.id, teamId: r.team.id, token: r.token, ...(run !== undefined ? { run } : {}) }, players: [r.player], teams: [r.team] });
      await this.fetchAll(r.token).catch(() => {}); // no signal just then: the next sync fetches it
      return { ok: true };
    } catch (err) {
      const f = err instanceof ApiFailure ? err : null;
      if (f?.status === 0) return { ok: false, error: 'No signal right now. Join where you have signal or the venue Wi-Fi; after that the hunt works in dead spots too.' };
      if (f?.status === 409 && body.mode === 'solo') return { ok: false, error: f.message, sameName: true };
      return { ok: false, error: f?.message ?? 'Couldn’t join. Try again.' };
    }
  }

  /** Stop playing here. Refuses, with a message, while progress is still waiting to send. */
  async leave(): Promise<string | null> {
    const stuck = await this.sendFirst();
    if (stuck) return stuck;
    const token = this.v.live.me?.token;
    if (token) void this.api.leave(this.slug, token).catch(() => {});
    this.forgetPlayer(null);
    return null;
  }

  /** Tell the Games Master and whoever runs the site about a problem. Returns what went wrong, or null. */
  report(text: string, playerId?: string): Promise<string | null> {
    return this.ask((token) => this.api.report(this.slug, token, { text, ...(playerId ? { playerId } : {}) }));
  }

  /** Delete this player's own details from the server, and stop playing here. Progress still to send is sent first, as the team's. */
  async erase(): Promise<string | null> {
    const stuck = await this.sendFirst();
    if (stuck) return stuck;
    const wrong = await this.ask((token) => this.api.erase(this.slug, token));
    if (!wrong) this.forgetPlayer(null);
    return wrong;
  }

  private async ask(call: (token: string) => Promise<unknown>): Promise<string | null> {
    const token = this.v.live.me?.token;
    if (!token) return 'This phone isn’t playing now.';
    try {
      await call(token);
      return null;
    } catch (err) {
      return err instanceof ApiFailure && err.status ? err.message : 'No signal right now. Find signal or Wi-Fi, then try again.';
    }
  }

  private async sendFirst(): Promise<string | null> {
    if (!this.v.live.me || !this.waiting) return null;
    await this.sync();
    const n = this.waiting;
    return n ? `This phone has ${n} ${n === 1 ? 'update' : 'updates'} the hunt server hasn’t received yet. Find signal or the venue Wi-Fi, then try again; otherwise your team loses that progress.` : null;
  }

  private forgetPlayer(signedOut: Live['signedOut']) {
    // Keep only what anyone may see before joining.
    const p = this.v.published;
    if (p) this.setPublished({ version: p.version, hunt: { ...p.hunt, starterKey: '', stops: [], needs: E.deviceNeeds(p.hunt) } } as unknown as PlaySnapshot);
    this.setLive({ ...BLANK, signedOut });
  }

  private async fetchAll(token: string) {
    const snap = await this.api.snapshot(this.slug, token);
    if (this.v.live.me?.token !== token) return;
    this.setPublished(snap);
    this.merge(snap, snap.cursor);
  }

  /* ---------------- syncing ---------------- */

  /** Send what's waiting, then fetch what's new. Never throws; without signal it changes nothing. */
  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true; // something was recorded meanwhile: go round once more
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.again = false;
        try {
          await this.send();
          await this.fetchNew();
          if (this.unsettled && !this.solvesWaiting) {
            this.unsettled = false;
            this.v = { ...this.v };
            this.listeners.forEach((l) => l());
          }
        } catch (err) {
          // Asked to sync again meanwhile (signal may be back): the loop has another go, else it waits for the next one.
          if (!(err instanceof ApiFailure)) console.warn('Sync failed', err);
        }
      } while (this.again);
    })().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async send() {
    for (;;) {
      const { me, outbox, events } = this.v.live;
      if (!me || !outbox.length) return;
      const byId = new Map(events.map((e) => [e.id, e]));
      const ids = outbox.slice(0, BATCH);
      const batch = ids.flatMap((id) => byId.get(id) ?? []);
      let bad = new Set<string>();
      if (batch.length) {
        try {
          bad = new Set((await this.api.send(this.slug, me.token, batch)).rejected ?? []);
        } catch (err) {
          const status = err instanceof ApiFailure ? err.status : 0;
          // Only a clear "no" drops anything. Signed out (403) is dealt with by fetchNew; busy or restarting means later.
          if (status === 403) return;
          if (status < 400 || status >= 500 || status === 408 || status === 429) throw err;
          bad = new Set(batch.map((e) => e.id));
        }
      }
      const now = this.v.live;
      if (now.me?.token !== me.token) return;
      const done = new Set(ids);
      const solves = batch.filter((e) => bad.has(e.id) && (e.kind === 'solved' || e.kind === 'finale_open'));
      this.setLive({ outbox: now.outbox.filter((id) => !done.has(id)), events: now.events.filter((e) => !bad.has(e.id)), refused: [...now.refused, ...solves] });
    }
  }

  private async fetchNew() {
    for (let page = 0; page < 20; page++) {
      const { me, cursor } = this.v.live;
      if (!me) return;
      // Joined, but the hunt itself hasn't arrived yet.
      if (!this.v.published?.hunt.stops.length) return this.fetchAll(me.token);
      let r: PlaySync;
      try {
        r = await this.api.events(this.slug, cursor, me.token);
      } catch (err) {
        // Carried on elsewhere, removed by the Games Master, or a new run.
        if (err instanceof ApiFailure && err.status === 403 && this.v.live.me?.token === me.token) {
          const was = this.me;
          this.forgetPlayer(was?.team.code ? { name: was.player.name, code: was.team.code, ...(me.run !== undefined ? { run: me.run } : {}) } : null);
        }
        throw err;
      }
      if (this.v.live.me?.token !== me.token) return;
      const teamId = r.players.find((p) => p.id === me.playerId)?.teamId ?? me.teamId;
      const setNow = this.v.live.teams.find((t) => t.id === teamId)?.clueSetId;
      const setNext = r.teams.find((t) => t.id === teamId)?.clueSetId;
      // A newer version, or a different team or content: the hunt itself has changed for this phone.
      if (r.version > (this.v.published?.version ?? 0) || teamId !== me.teamId || setNow !== setNext) {
        const snap = await this.api.snapshot(this.slug, me.token);
        if (this.v.live.me?.token !== me.token) return;
        this.setPublished(snap);
      }
      this.merge(r, r.cursor);
      if (!r.more) return;
    }
  }

  private merge(r: PlaySync, cursor: number) {
    const live = this.v.live;
    const incoming = new Map(r.events.map((e) => [e.id, e]));
    // The server lists every team each time, so one that's missing was removed.
    const teams = new Set(r.teams.map((t) => t.id));
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (!r.events.length && cursor === live.cursor && same(r.teams, live.teams) && same(r.players, live.players)) return;
    const teamId = r.players.find((p) => p.id === live.me?.playerId)?.teamId;
    this.setLive({
      cursor,
      teams: r.teams,
      players: r.players,
      events: [...live.events.filter((e) => !incoming.has(e.id) && (!e.teamId || teams.has(e.teamId))), ...r.events].sort((a, b) => a.t - b.t),
      me: live.me && teamId ? { ...live.me, teamId } : live.me,
    });
  }

  /* ---------------- playing ---------------- */

  private uid = () => `e_${this.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

  private record(events: E.NewEvent[]) {
    const me = this.me;
    if (!me || !events.length) return;
    if (events.some((e) => e.kind === 'solved')) this.unsettled = true;
    let t = this.now();
    const added = events.map((e): HuntEvent => ({ ...e, id: this.uid(), t: t++, session: me.team.session }));
    const { live } = this.v;
    this.setLive({ events: [...live.events, ...added], outbox: [...live.outbox, ...added.map((e) => e.id)] });
    void this.sync();
  }

  /** Dry runs (test teams) ignore opening times. */
  get clock(): number | null {
    return this.me?.team.session === 'test' ? null : this.now();
  }

  private playing() {
    const s = this.state;
    if (!s) throw new Error('Not playing');
    return s;
  }

  scan(code: string): E.CodeResult {
    const link = parseGameLink(code);
    if (link && link.slug !== this.slug) return { kind: 'unknown', events: [] };
    const s = this.playing();
    const r = E.submitCode(s.hunt, s.st, s.session, code, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  /** A scanned code that is the answer itself (a QR tangram). Null if not: a wrong scan never costs points. */
  scanAnswer(text: string): boolean {
    const word = text.trim();
    if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(word)) return false;
    const s = this.playing();
    const want = s.st.stop?.answer;
    if (!want || want.match === 'any' || !E.checkAnswer(want, word, s.hunt.seal?.salt)) return false;
    return this.answer(word).kind === 'solved';
  }

  /** The camera recognised a wrong photo (a decoy). */
  photoDecoy(decoy: number): E.PhotoResult {
    const s = this.playing();
    const r = E.submitPhotoDecoy(s.hunt, s.st, s.session, decoy, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  answer(input: string): E.AnswerResult {
    const s = this.playing();
    const r = E.submitAnswer(s.hunt, s.st, s.session, input, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  challenge(proof: Proof): E.ChallengeResult {
    const s = this.playing();
    const r = E.submitChallenge(s.hunt, s.st, s.session, proof, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  hint() {
    const s = this.playing();
    const r = E.revealHint(s.hunt, s.st, s.session, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  finale(combo: string) {
    const s = this.playing();
    const r = E.tryFinale(s.hunt, s.st, s.session, combo, s.player.id, this.clock);
    this.record(r.events);
    return r;
  }

  /** The second lock's code, for the finale's combination. Null if that's wrong, which counts as a wrong try. */
  secondLockCode(combo: string): string | null {
    const s = this.playing();
    const code = E.secondLockCode(s.hunt, combo);
    if (code === null && s.st.stop && s.st.index === E.finaleIndex(s.hunt)) this.record([{ kind: 'finale_wrong', teamId: s.team.id, playerId: s.player.id, stopId: s.st.stop.id, data: { combo } }]);
    return code;
  }

  /** `radar`: how far and which way, which only the radar shows. */
  ping(stopId: string, band: string, acc: number | null, radar?: { dist: number; bearing: number | null }) {
    const s = this.playing();
    const where = radar ? { dist: Math.round(radar.dist), ...(radar.bearing === null ? {} : { bearing: Math.round(radar.bearing) }) } : {};
    this.record([{ kind: 'ping', teamId: s.team.id, playerId: s.player.id, stopId, data: { band, acc, ...where } }]);
  }

  help(text: string) {
    const s = this.playing();
    this.record([{ kind: 'help', teamId: s.team.id, playerId: s.player.id, ...(s.st.started && s.st.stop ? { stopId: s.st.stop.id } : {}), data: { text } }]);
  }

  /** Tell the Games Master where the team is, unless one of its phones just did. Only in hunts that share positions. */
  where(fix: { lat: number; lng: number; acc: number }) {
    const s = this.state;
    if (!s?.hunt.trackTeams || !s.st.started || s.st.finished || s.session.ended || s.session.paused) return;
    const now = this.now();
    if (this.v.live.events.some((e) => e.kind === 'where' && e.teamId === s.team.id && now - e.t < E.WHERE_EVERY_MS)) return;
    const data = E.whereData(fix);
    if (data) this.record([{ kind: 'where', teamId: s.team.id, playerId: s.player.id, data }]);
  }
}

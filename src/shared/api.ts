// The phone's side of the play API (server/play.ts). Same origin: Caddy proxies
// /api/* to the API, and Vite does in development.
import type { FoundPlayer, YoungGame, YoungSettings } from './young';
import type { SupportVisit } from './supportVisit';
import { deviceLabel } from './deviceLabel';
import type { PlayerReport } from './reports';
import type { RunLogEntry } from './runLog';
import type { DB, Hunt, HuntEvent, KitItem, Player, RehearsalCheck, ScheduledAnnouncement, SetupItem, StopGps, Team } from './types';
import type { MadePuzzle } from './puzzles';
import type { SiteMessages } from './messages';
import type { PrivacySettings } from './privacy';
import type { ActivityEntry } from './activity';

export class ApiFailure extends Error {
  /** status 0: no answer (no signal, or no API running). */
  constructor(public status: number, message: string) {
    super(message);
  }
}

const ORG_KEY = 'cluehunt.org';
/** The organisation picked in the top bar, for someone in several (this device). The server ignores one you've left. */
export const pickedOrg = {
  get: (): string => { try { return localStorage.getItem(ORG_KEY) ?? ''; } catch { return ''; } },
  set: (id: string) => { try { localStorage.setItem(ORG_KEY, id); } catch { /* private window: this page only */ } },
};
/** The organisation the switcher shows: the one picked, else the first (the server's choice too). */
export const currentOrg = (orgs: MyOrg[]): MyOrg | undefined => orgs.find((o) => o.id === pickedOrg.get()) ?? orgs[0];
/** Sent only where it matters: what an organiser makes or lists. */
const orgHeader = (path: string): Record<string, string> => {
  const id = path.startsWith('/organiser/') || path === '/auth/api-keys' ? pickedOrg.get() : '';
  return id ? { 'x-cluehunt-org': id } : {};
};

async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, token?: string, timeoutMs = 10_000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      signal: ctl.signal,
      headers: { ...orgHeader(path), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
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

/** A puzzle in the Workshop (server/workshop.ts). */
export interface WorkshopPuzzle {
  id: string;
  puzzle: MadePuzzle;
  ownerId: string;
  ownerName: string;
  mine: boolean; // else someone else in your organisation: you can use it, not change it
  updatedAt: string;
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

export type Role = 'owner' | 'editor' | 'gm' | 'crew';
/** Someone who can open a game, and what they can do in it. */
export interface Member { id: string; email: string; name: string; role: Role }

export interface Organiser {
  id: string;
  email: string;
  name: string;
  /** May use administrator powers now: false while `secondStep` is 'needed'. */
  siteAdmin: boolean;
  /** Site administrators: no passkey yet, one to confirm in this sign-in, or confirmed. */
  secondStep?: SecondStepState;
  /** The organisations you're in (from the sign-in calls). Empty: a guest on the games you're on. */
  orgs?: MyOrg[];
}
export type SecondStepState = 'none' | 'needed' | 'done';
export interface PasskeyInfo { id: string; name: string; createdAt: string; lastUsedAt: string | null }
export interface SecondStepInfo { state: SecondStepState; passkeys: PasskeyInfo[]; codesLeft: number }
export type OrgRole = 'admin' | 'member';
/** An organisation, and your role in it (null: you manage it as a site administrator). */
export interface MyOrg { id: string; name: string; role: OrgRole | null }
export interface OrgPerson { id: string; email: string; name: string; role: OrgRole | 'guest'; games: number; suspended: boolean }
export interface Invite { id: string; email: string; role: string; gameTitle: string | null; invitedBy: string | null; expiresAt: string; expired: boolean }
export interface OrgDetail { org: { id: string; name: string; guestInvites: boolean; role: OrgRole | null }; people: OrgPerson[]; invites: Invite[]; you: string; limits: Limits; usage: Usage; closing: Closing; young: YoungSettings }
/** Deleting an organisation: asked for by its admin; `goesAt`, once started, is when it goes for good. `permanent`: it can't be deleted. */
export interface Closing { askedAt: string | null; askedBy: string | null; goesAt: string | null; permanent: boolean }
/** An invite was made: whether its email went, and (site administrators only) the link if it didn't. */
export interface Invited { invited: string; emailed: boolean; link?: string }
export interface InviteInfo { email: string; role: string; org: string; game: string | null; inviter: string | null; hasAccount: boolean; young?: boolean }

/** An account as site administrators see it in the Accounts list. */
export interface Account extends Organiser {
  createdAt: string;
  games: number;
  suspended: boolean;
  lastSignInAt: string | null;
}

export type { PasswordRule as PasswordPolicy } from './password';
import type { PasswordRule as PasswordPolicy } from './password';
import type { Limits, Usage } from './limits';
import type { SiteGamesQuery } from './siteGames';

export interface ServerGame {
  id: string;
  slug: string;
  title: string;
  role: Role;
  version: number | null;
  publishedAt: string | null;
  savedAt: string | null;
  createdAt?: string | null;
  demo?: boolean;
  /** Its organisation's name. */
  org?: string;
  orgId?: string;
  /** Organisers' labels for finding it in the games lists (gameList.ts). */
  tags?: string[];
  /** Where its live run is: not started (waiting), live, paused or ended; who has joined. */
  run?: { status: 'waiting' | 'live' | 'paused' | 'ended'; teams: number; players: number; startedAt: number | null };
}

/** An organisation and a game as site administrators see them (server/oversight.ts). */
export interface SiteOrg { id: string; name: string; createdAt: string; admins: string[]; members: number; games: number; bytes: number; invites: number; limits: Limits; usage: Usage; closing: Closing; young: boolean }
export interface SiteGame { id: string; slug: string; title: string; org: string; orgId: string; lastActivityAt: string; demo: boolean; version: number | null; createdAt: string; bytes: number; owners: string[]; ownerless: boolean; deletedAt: string | null; run: NonNullable<ServerGame['run']> }

/** A page of them; `running` counts every game, whatever is picked. */
export interface SiteGamesPage { games: SiteGame[]; page: number; pages: number; matched: number; total: number; running: number; visits: boolean }

/** A deleted game, kept 30 days. */
export interface BinnedGame { id: string; slug: string; title: string; org: string; deletedAt: string; deletedBy: string; goesAt: string }

/** A finished run's final standings, kept when the game is cleared for the next group. */
export interface RunResults {
  title: string;
  stops: number;
  startedAt: number | null;
  endedAt: number;
  teams: { name: string; players: string[]; score: number; solved: number; finished: boolean; finishedAt: number | null; hintsUsed: number;
    elapsedMs?: number | null; pings?: number; wrongTotal?: number; breakdown?: { label: string; pts: number }[]; tieBreak?: string }[];
}
export interface PastRun {
  run: number;
  endedAt: number;
  results: RunResults;
}

/** An example hunt the server offers to start a game from. */
export interface ExampleHunt {
  name: string;
  title: string;
  venue: string;
  stops: number;
  puzzles: string[];
}

export interface GameState {
  setup: SetupItem[];
  kit: KitItem[];
  rehearsal: RehearsalCheck[];
  rehearsalNotes: string[];
  scheduled: ScheduledAnnouncement[];
}

export interface OrgSync {
  game: { slug: string; title: string; role: Role; demo?: boolean; young?: YoungGame };
  savedAt: string;
  draft?: Hunt;
  versions: { version: number; publishedAt: string }[];
  latest?: { version: number; publishedAt: string; hunt: Hunt };
  stateAt: string;
  state?: GameState;
  teams: Team[];
  players: Player[];
  events: HuntEvent[];
  testEventIds: string[];
  /** Goes up each time the owner clears the live session. */
  liveEpoch?: number;
  cursor: number;
  more: boolean;
}

export interface StatePatch extends Partial<Pick<GameState, 'setup' | 'kit' | 'rehearsal' | 'rehearsalNotes' | 'scheduled'>> {
  removed?: { setup?: string[]; kit?: string[]; rehearsal?: string[] };
}

const s = encodeURIComponent;
const org = (slug: string) => `/organiser/games/${s(slug)}`;
/** Change notices for an organiser's game (server-sent events). */
export const orgStreamUrl = (slug: string) => `/api${org(slug)}/stream`;

/** An API key as its owner sees it (the key itself is shown only when made). */
export interface ApiKeyInfo { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; canEdit: boolean }

export const api = {
  snapshot: (slug: string, token?: string) => call<PlaySnapshot>('GET', `/play/${s(slug)}`, undefined, token),
  events: (slug: string, after: number, token: string) => call<PlaySync>('GET', `/play/${s(slug)}/events?after=${after}`, undefined, token),
  join: (slug: string, body: { name: string; mode: 'solo' | 'team' | 'rejoin'; teamCode?: string; starterKey?: string; newPlayer?: boolean; carryOn?: boolean }) => call<Joined>('POST', `/play/${s(slug)}/join`, body),
  send: (slug: string, token: string, events: HuntEvent[]) => call<{ stored: number; rejected?: string[] }>('POST', `/play/${s(slug)}/events`, { events }, token),
  report: (slug: string, token: string, r: { playerId?: string; text: string }) => call<{ ok: true }>('POST', `/play/${s(slug)}/report`, r, token),
  eraseMe: (slug: string, token: string) => call<{ ok: true }>('POST', `/play/${s(slug)}/erase`, {}, token),
  leave: (slug: string, token: string) => call<{ ok: true }>('POST', `/play/${s(slug)}/leave`, {}, token),
  lookup: (code: string) => call<{ slug: string; teamCode?: string; starterKey?: string }>('POST', '/lookup', { code }),
  tag: (code: string) => call<{ slug: string }>('GET', `/tags/${s(code)}`),

  /* organisers (session cookie) */
  me: () => call<{ organiser: Organiser }>('GET', '/auth/me'),
  login: (email: string, password: string) => call<{ organiser: Organiser }>('POST', '/auth/login', { email, password }),
  logout: () => call<{ ok: true }>('POST', '/auth/logout', {}),
  startRemoteSignIn: () => call<{ id: string; verifier: string; displayCode: string; expiresAt: string }>('POST', '/auth/remote', {}),
  remoteSignInInfo: (id: string) => call<{ displayCode: string; approved: boolean }>('GET', `/auth/remote/${s(id)}`),
  approveRemoteSignIn: (id: string) => call<{ ok: true }>('POST', `/auth/remote/${s(id)}/approve`, {}),
  claimRemoteSignIn: (id: string, verifier: string) => call<{ status: 'pending' | 'expired' | 'approved' }>('POST', `/auth/remote/${s(id)}/claim`, { verifier }),
  secondStep: () => call<SecondStepInfo>('GET', '/auth/second-step'),
  passkeyOptions: (password?: string) => call<PublicKeyCredentialCreationOptionsJSON>('POST', '/auth/second-step/passkeys/options', { password }),
  addPasskey: (response: unknown, name: string) => call<{ codes?: string[] }>('POST', '/auth/second-step/passkeys', { response, name }),
  removePasskey: (id: string) => call<{ ok: true }>('DELETE', `/auth/second-step/passkeys/${s(id)}`),
  newRecoveryCodes: () => call<{ codes: string[] }>('POST', '/auth/second-step/codes', {}),
  confirmOptions: () => call<PublicKeyCredentialRequestOptionsJSON>('POST', '/auth/second-step/options', {}),
  confirmPasskey: (response: unknown) => call<{ ok: true }>('POST', '/auth/second-step/confirm', { response }),
  confirmCode: (code: string) => call<{ ok: true }>('POST', '/auth/second-step/confirm', { code }),
  siteOrgs: () => call<{ orgs: SiteOrg[]; lock: boolean }>('GET', '/auth/orgs'),
  makeOrg: (name: string, email: string, young: boolean) => call<{ id: string } | ({ id: string } & Invited)>('POST', '/auth/orgs', { name, email, young }, undefined, 20_000),
  setYoung: (id: string, young: Partial<YoungSettings>) => call<{ ok: true }>('PATCH', `/orgs/${s(id)}`, { young }),
  findPlayers: (id: string, name: string) => call<{ players: FoundPlayer[] }>('POST', `/orgs/${s(id)}/players/find`, { name }),
  erasePlayer: (id: string, p: FoundPlayer) => call<{ ok: true }>('POST', `/orgs/${s(id)}/players/erase`, p),
  allowWhere: (slug: string, reason: string | null) => call<{ ok: true }>('PUT', `${org(slug)}/location`, { reason }),
  askOrgDelete: (id: string, confirm: string) => call<{ ok: true }>('POST', `/orgs/${s(id)}/delete-request`, { confirm }),
  unaskOrgDelete: (id: string) => call<{ ok: true }>('DELETE', `/orgs/${s(id)}/delete-request`),
  closeOrg: (id: string, confirm: string) => call<{ ok: true }>('POST', `/auth/orgs/${s(id)}/close`, { confirm }),
  keepOrg: (id: string) => call<{ ok: true }>('POST', `/auth/orgs/${s(id)}/keep`, {}),
  setOrgLimits: (id: string, limits: Limits) => call<{ ok: true }>('PUT', `/auth/orgs/${s(id)}/limits`, limits),
  siteGames: (q: SiteGamesQuery) => call<SiteGamesPage>('GET', `/auth/games?${new URLSearchParams({ text: q.text, org: q.org, show: q.show, sort: q.sort, page: String(q.page) })}`),
  readVisit: (id: string) => call<SupportVisit>('GET', `/auth/games/${s(id)}/visit`),
  startVisit: (id: string, reason: string) => call<{ until: string }>('POST', `/auth/games/${s(id)}/visit`, { reason }),
  endVisit: (id: string) => call<{ ok: true }>('DELETE', `/auth/games/${s(id)}/visit`),
  siteRestoreGame: (id: string) => call<{ ok: true }>('POST', `/auth/games/${s(id)}/restore`, {}),
  giveOwner: (id: string, email: string) => call<{ ok: true }>('PUT', `/auth/games/${s(id)}/owner`, { email }),
  suspendAccount: (id: string, suspended: boolean) => call<{ accounts: Account[] }>('PUT', `/auth/accounts/${s(id)}`, { suspended }),
  changeAccountEmail: (id: string, email: string) => call<{ accounts: Account[]; emailed: boolean; setupLink?: string }>('PUT', `/auth/accounts/${s(id)}/email`, { email }, undefined, 20_000),
  signOutAccount: (id: string) => call<{ signedOut: number }>('POST', `/auth/accounts/${s(id)}/sign-out`, {}),
  signOutOthers: () => call<{ signedOut: number }>('POST', '/auth/sign-out-others', {}),
  /** Newest first; `orgId` null for the whole site (site administrators). `before`: the last id you have. */
  activity: (orgId: string | null, before?: number) => call<{ entries: ActivityEntry[]; more: boolean }>('GET', `${orgId ? `/orgs/${s(orgId)}` : '/auth'}/activity${before ? `?before=${before}` : ''}`),
  accounts: () => call<{ accounts: Account[] }>('GET', '/auth/accounts'),
  addAccount: (email: string, name: string, siteAdmin: boolean) => call<{ organiser: Organiser; emailed: boolean; setupLink?: string }>('POST', '/auth/accounts', { email, name, siteAdmin }),
  setAccountRole: (id: string, siteAdmin: boolean) => call<{ accounts: Account[] }>('PUT', `/auth/accounts/${s(id)}`, { siteAdmin }),
  passwordPolicy: () => call<PasswordPolicy>('GET', '/auth/password-policy'),
  savePasswordPolicy: (rule: Omit<PasswordPolicy, 'maxLength'>) => call<PasswordPolicy>('PUT', '/auth/password-policy', rule),
  siteMessages: () => call<SiteMessages & { builtIn: boolean }>('GET', '/site/messages'),
  siteReports: () => call<{ reports: PlayerReport[] }>('GET', '/site/reports'),
  siteReportDone: (id: number) => call<{ ok: true }>('POST', `/site/reports/${id}/done`, {}),
  reports: (slug: string) => call<{ reports: PlayerReport[] }>('GET', `${org(slug)}/reports`),
  reportDone: (slug: string, id: number) => call<{ ok: true }>('POST', `${org(slug)}/reports/${id}/done`, {}),
  sitePrivacy: () => call<PrivacySettings>('GET', '/site/privacy'),
  saveSitePrivacy: (p: PrivacySettings) => call<PrivacySettings>('PUT', '/site/privacy', p),
  saveSiteMessages: (m: SiteMessages | null) => call<SiteMessages & { builtIn: boolean }>('PUT', '/site/messages', m ?? { reset: true }),
  forgotPassword: (email: string) => call<{ ok: true; message: string }>('POST', '/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => call<{ ok: true }>('POST', '/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) => call<{ ok: true }>('POST', '/auth/change-password', { currentPassword, newPassword }),
  apiKeys: () => call<{ keys: ApiKeyInfo[] }>('GET', '/auth/api-keys'),
  createApiKey: (name: string, canEdit = false) => call<{ key: string; apiKey: ApiKeyInfo }>('POST', '/auth/api-keys', { name, canEdit }),
  revokeApiKey: (id: string) => call<{ ok: true }>('DELETE', `/auth/api-keys/${encodeURIComponent(id)}`),
  myGames: () => call<{ games: ServerGame[] }>('GET', '/organiser/games'),
  slugFree: (slug: string) => call<{ ok: boolean; problem: string | null }>('GET', `/organiser/slugs/${s(slug)}`),
  sync: (slug: string, since: { after: number; version: number; savedAt?: string; stateAt?: string }) =>
    call<OrgSync>('GET', `${org(slug)}/sync?after=${since.after}&version=${since.version}&savedAt=${s(since.savedAt ?? '')}&stateAt=${s(since.stateAt ?? '')}`, undefined, undefined, 30_000),
  saveDraft: (slug: string, hunt: Hunt, baseSavedAt?: string) => call<{ savedAt: string; warnings: string[]; picturesStored?: number }>('PUT', `${org(slug)}/draft`, { hunt, baseSavedAt }, undefined, 30_000),
  members: (slug: string) => call<{ members: Member[]; you: string }>('GET', `${org(slug)}/members`),
  setMember: (slug: string, email: string, role: Role) => call<{ ok: true }>('PUT', `${org(slug)}/members`, { email, role }),
  gameInvites: (slug: string) => call<{ invites: Invite[] }>('GET', `${org(slug)}/invites`),
  /** Add someone at once if they're in the game's organisation, else email them an invite. */
  addToGame: (slug: string, email: string, role: Role) => call<{ added: true } | Invited>('POST', `${org(slug)}/invites`, { email, role }, undefined, 20_000),
  resendGameInvite: (slug: string, id: string) => call<Invited>('POST', `${org(slug)}/invites/${s(id)}/resend`, {}, undefined, 20_000),
  cancelGameInvite: (slug: string, id: string) => call<{ ok: true }>('DELETE', `${org(slug)}/invites/${s(id)}`),
  orgs: () => call<{ orgs: MyOrg[] }>('GET', '/orgs'),
  orgDetail: (id: string) => call<OrgDetail>('GET', `/orgs/${s(id)}`),
  changeOrg: (id: string, change: { name?: string; guestInvites?: boolean }) => call<{ ok: true }>('PATCH', `/orgs/${s(id)}`, change),
  setOrgRole: (id: string, person: string, role: OrgRole) => call<{ ok: true }>('PUT', `/orgs/${s(id)}/people/${s(person)}`, { role }),
  removeFromOrg: (id: string, person: string) => call<{ ok: true }>('DELETE', `/orgs/${s(id)}/people/${s(person)}`),
  inviteToOrg: (id: string, email: string, role: OrgRole) => call<Invited>('POST', `/orgs/${s(id)}/invites`, { email, role }, undefined, 20_000),
  resendOrgInvite: (id: string, invite: string) => call<Invited>('POST', `/orgs/${s(id)}/invites/${s(invite)}/resend`, {}, undefined, 20_000),
  cancelOrgInvite: (id: string, invite: string) => call<{ ok: true }>('DELETE', `/orgs/${s(id)}/invites/${s(invite)}`),
  lookInvite: (token: string) => call<InviteInfo>('POST', '/invites/look', { token }),
  acceptInvite: (token: string, account: { name?: string; password?: string; adult?: boolean } = {}) => call<{ slug: string | null }>('POST', '/invites/accept', { token, ...account }),
  removeMember: (slug: string, organiserId: string) => call<{ ok: true }>('DELETE', `${org(slug)}/members/${encodeURIComponent(organiserId)}`),
  bin: () => call<{ games: BinnedGame[] }>('GET', '/organiser/bin'),
  restoreGame: (id: string) => call<{ slug: string }>('POST', `/organiser/bin/${s(id)}/restore`, {}),
  purgeGame: (g: BinnedGame) => call<{ ok: true }>('DELETE', `/organiser/bin/${s(g.id)}`, { confirm: g.slug }),
  deleteGame: (slug: string) => call<{ ok: true }>('DELETE', `${org(slug)}`, { confirm: slug }),
  changeSlug: (slug: string, to: string) => call<{ slug: string }>('PATCH', `${org(slug)}`, { slug: to }),
  setTags: (slug: string, tags: string[]) => call<{ tags: string[] }>('PUT', `${org(slug)}/tags`, { tags }),
  examples: () => call<{ examples: ExampleHunt[] }>('GET', '/organiser/examples'),
  exampleFile: async (name: string): Promise<string> => {
    const res = await fetch(`/api/organiser/examples/${encodeURIComponent(name)}`, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('That example couldn’t be loaded.');
    return res.text();
  },
  workshop: () => call<{ puzzles: WorkshopPuzzle[] }>('GET', '/organiser/workshop'),
  addWorkshopPuzzle: (puzzle: MadePuzzle) => call<WorkshopPuzzle>('POST', '/organiser/workshop', { puzzle }),
  saveWorkshopPuzzle: (id: string, puzzle: MadePuzzle) => call<WorkshopPuzzle>('PUT', `/organiser/workshop/${encodeURIComponent(id)}`, { puzzle }),
  removeWorkshopPuzzle: (id: string) => call<{ ok: true }>('DELETE', `/organiser/workshop/${encodeURIComponent(id)}`),
  uploadWorkshopMedia: (type: string, data: string) => call<{ url: string; size: number }>('POST', '/organiser/workshop/media', { type, data }, undefined, 60_000),
  uploadMedia: (slug: string, type: string, data: string) => call<{ url: string; size: number }>('POST', `${org(slug)}/media`, { type, data }, undefined, 60_000),
  /** A web picture fetched by the server (for sites that don't let the browser read it). */
  webPicture: async (slug: string, url: string): Promise<Blob> => {
    let res: Response;
    try {
      res = await fetch(`/api${org(slug)}/web-picture`, { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
    } catch {
      throw new ApiFailure(0, 'No connection to the hunt server.');
    }
    if (!res.ok) throw new ApiFailure(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Couldn’t fetch that picture.');
    return res.blob();
  },
  publish: (slug: string) => call<{ version: number; publishedAt: string }>('POST', `${org(slug)}/publish`, {}),
  putState: (slug: string, patch: StatePatch) => call<{ stateAt: string; before: string }>('PUT', `${org(slug)}/state`, patch, undefined, 30_000),
  setStopGps: (slug: string, stopId: string, gps: StopGps | null) => call<{ savedAt: string; before: string }>('PUT', `${org(slug)}/stops/${s(stopId)}/gps`, { gps }),
  putTeams: (slug: string, teams: Team[]) => call<{ ok: true }>('PUT', `${org(slug)}/teams`, { teams }),
  orgEvents: (slug: string, events: HuntEvent[]) => call<{ stored: number; dropped?: string[]; refused?: { ids: string[]; reason: string } }>('POST', `${org(slug)}/events`, { events, sentAt: Date.now(), device: deviceLabel() }),
  clearTest: (slug: string) => call<{ ok: true }>('POST', `${org(slug)}/clear-test`, {}),
  removePlayer: (slug: string, playerId: string) => call<{ ok: true; teamRemoved: boolean }>('POST', `${org(slug)}/players/${encodeURIComponent(playerId)}/remove`, {}),
  removeTeam: (slug: string, teamId: string) => call<{ ok: true; players: number }>('DELETE', `${org(slug)}/teams/${encodeURIComponent(teamId)}`),
  movePlayer: (slug: string, playerId: string, teamId: string) => call<{ ok: true; teamRemoved: boolean }>('POST', `${org(slug)}/players/${encodeURIComponent(playerId)}/move`, { teamId }),
  resetLive: (slug: string, results?: RunResults, clearedAt = Date.now()) => call<{ ok: true; teams: number; run?: number }>('POST', `${org(slug)}/reset-live`, { ...(results ? { results } : {}), clearedAt, device: deviceLabel() }),
  runLog: (slug: string) => call<{ log: RunLogEntry[] }>('GET', `${org(slug)}/log`),
  pastRuns: (slug: string) => call<{ runs: PastRun[] }>('GET', `${org(slug)}/runs`),
  importGame: (slug: string, game: DB, demo = false) => call<{ id: string; slug: string; title: string }>('POST', '/organiser/import', { slug, game, demo }, undefined, 60_000),
  copyAsDemo: (slug: string, newSlug: string) => call<{ slug: string; title: string }>('POST', `${org(slug)}/copy-as-demo`, { slug: newSlug }),
};

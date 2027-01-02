// The Cluehunt API (Hono). Caddy in the web container proxies /api/* here, so
// the app, its cookies and its service worker stay on one origin.
//
//   GET  /api/health                         liveness + database check
//   GET  /api/games/:slug                    a published game's public details
//   POST /api/lookup        {code}           team code / starter key → game slug
//   GET  /api/tags/:code                     old /t/<CODE> link → game slug
//   GET  /api/media/:id                      an uploaded picture (immutable; organisers only unless players' phones load it)
//   GET  /api/play/:slug                     published hunt + live teams, players, events
//   GET  /api/play/:slug/events?after=<seq>  what's new since a cursor
//   POST /api/play/:slug/join {name,mode,teamCode?,starterKey?} → player + token (mode 'rejoin': carry on with a team code / SOLO code)
//   POST /api/play/:slug/events {events}     a player's events (Authorization: Bearer <token>)
//   POST /api/auth/login    {email,password} organiser sign-in (session cookie)
//   POST /api/auth/logout
//   GET  /api/auth/me
//   GET/PUT /api/auth/password-policy {minLength, requireLower?, requireUpper?, requireNumber?, requireSymbol?}
//   GET  /api/auth/accounts                  site administrators: every account
//   POST /api/auth/accounts {email,name,siteAdmin}   site administrators: add one; emails a setup link
//   PUT  /api/auth/accounts/:id {siteAdmin?, suspended?}  site administrators: change an account's role, suspend it
//   PUT  /api/auth/accounts/:id/email {email}   site administrators: give an account another email; its owner gets a password link there
//   POST /api/auth/accounts/:id/sign-out     site administrators: sign it out everywhere
//   GET  /api/auth/second-step               site administrators: my passkeys and recovery codes left
//   POST /api/auth/second-step/passkeys/options {password?}, POST …/passkeys {response, name}   add a passkey
//   DELETE /api/auth/second-step/passkeys/:id, POST …/codes   remove one; ten new recovery codes
//   POST /api/auth/second-step/options, POST …/confirm {response} | {code}   confirm it's me, for this sign-in
//   POST /api/auth/sign-out-others           sign out my other devices
//   GET/POST /api/auth/orgs {name, email}    site administrators: every organisation; make one, inviting its first admin
//   PUT  /api/auth/orgs/:id/limits {people, games, bytes}   site administrators: its limits (null: none)
//   POST /api/auth/orgs/:id/close {confirm}, POST …/keep   site administrators: delete one in 30 days; keep it after all
//   GET  /api/auth/games?text&org&show&sort&page   site administrators: a page of every organisation's games: name, status
//                                            and people, never contents; and how many run now, whatever is picked
//   POST /api/auth/games/:id/restore, PUT /api/auth/games/:id/owner {email}   out of the bin; a new owner when it has none
//   GET/POST/DELETE /api/auth/games/:id/visit {reason}   a support visit: read one hunt for an hour (CLUEHUNT_SUPPORT_VISITS)
//   GET  /api/auth/activity?before           site administrators: everything in the activity log
//   GET  /api/orgs/:id/activity?before       an organisation's activity (its admins)
//   GET  /api/orgs                           organisations I manage (site administrators: all)
//   POST /api/orgs/:id/players/find {name}, …/erase {gameId, playerId | run, name, team}   (its admins) one player's data
//   PUT  /api/organiser/games/:slug/location {reason|null}   (organisation admins) allow location sharing, young people setting on
//   GET/PATCH /api/orgs/:id {name?, guestInvites?, young?}   its people, guests and invites; change its settings
//   GET  /api/orgs/:id/export                (its admins) everything it has, as a ZIP
//   POST /api/orgs/:id/delete-request {confirm}, DELETE …   (its admins) ask for it to be deleted; take that back
//   PUT/DELETE /api/orgs/:id/people/:organiserId {role}   (admins) change a role, take someone out
//   POST /api/orgs/:id/invites {email, role}   (admins) invite by email; …/:invite/resend, DELETE …/:invite
//   POST /api/invites/look {token}           what an invite is for
//   POST /api/invites/accept {token, name?, password?}   take it up, signed in or making the account
//   GET  /api/site/reports              site administrators: problems players reported; POST …/:id/done
//   GET  /api/site/messages             the messages every game shares (standard GM messages, players' help choices); anyone
//   PUT  /api/site/messages {standard,help} | {reset:true}   site administrators: change them, or go back to the built-in ones
//   GET  /api/organiser/games                my games, with my role
//   GET  /api/organiser/workshop             the Workshop: my puzzles, then my organisations'
//   POST /api/organiser/workshop {puzzle}    add a puzzle to my Workshop
//   PUT  /api/organiser/workshop/:id {puzzle}    change one of mine
//   DELETE /api/organiser/workshop/:id       remove one of mine
//   POST /api/organiser/workshop/media {type,data}  a picture for a Workshop puzzle (mine, not a game's)
//   GET  /api/organiser/bin                  deleted games I can put back (30 days)
//   POST /api/organiser/bin/:id/restore, DELETE /api/organiser/bin/:id {confirm}   put one back; delete it for good
//   GET  /api/organiser/examples             example hunts to start a game from (hunts/*.hunt.json)
//   GET  /api/organiser/examples/:name       one example's hunt file
//   POST /api/organiser/games {title,slug?,hunt?}
//   GET  /api/organiser/slugs/:slug          is this slug free?
//   GET  /api/organiser/games/:slug          draft and versions
//   PUT  /api/organiser/games/:slug/draft {hunt, baseSavedAt?}
//   POST /api/organiser/games/:slug/publish
//   PATCH /api/organiser/games/:slug {slug}  change the link (old links stop working)
//   PUT  /api/organiser/games/:slug/tags {tags}      (owners, editors) replace its tags, for finding it in the games lists
//   GET  /api/organiser/games/:slug/members          who can open the game, and their roles
//   PUT  /api/organiser/games/:slug/members {email, role}   (owners) add someone or change their role
//   GET/POST /api/organiser/games/:slug/invites {email, role}   (owners) add someone, by invite if they're
//                                            outside the organisation; …/:invite/resend, DELETE …/:invite
//   DELETE /api/organiser/games/:slug/members/:organiserId  (owners) take someone off
//   GET  /api/organiser/games/:slug/sync?after&savedAt&version&stateAt   what changed (device copies)
//   PUT  /api/organiser/games/:slug/state {setup?,kit?,rehearsal?,removed?,rehearsalNotes?,scheduled?}
//   PUT  /api/organiser/games/:slug/stops/:stopId/gps {gps}
//   PUT  /api/organiser/games/:slug/teams {teams}
//   DELETE /api/organiser/games/:slug/teams/:teamId   a team and its players (not once its wave has started, while it has players)
//   POST /api/organiser/games/:slug/events {events}
//   POST /api/organiser/games/:slug/players/:playerId/remove   a duplicate player out (and their empty solo team)
//   POST /api/organiser/games/:slug/players/:playerId/move     a player to another team, before either team's wave starts
//   POST /api/organiser/games/:slug/clear-test
//   POST /api/organiser/games/:slug/reset-live   owner: remove every live team, player and event
//   GET  /api/organiser/games/:slug/log          the diagnostic log, newest first (owner, editor, gm)
//   POST /api/organiser/games/:slug/copy-as-demo {slug}  owner: copy it, progress and all, as a demo game
//   GET  /api/organiser/games/:slug/stream  server-sent events: `change` when the game changes (then sync)
//   POST /api/organiser/import {slug, game}   move a device's game to the server
//   API keys (Bearer chk_…): GET routes; a key made to edit also POST games, PUT draft, POST media
import { fetchWebPicture, WebPictureError } from './webPicture';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { randomBytes } from 'node:crypto';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import { HTTPException } from 'hono/http-exception';
import { cleanDevice, note, runLog } from './runLog';
import { act, readActivity } from './activity';
import * as A from './auth';
import { binnedGame, binnedGames, purgeGame, restoreGame } from './bin';
import type { Db, Queryable } from './db';
import { asOrganiser, lockSwitch } from './scope';
import { organiserMaySee } from './pictureAccess';
import * as G from './games';
import * as O from './organiser';
import * as Orgs from './orgs';
import { setLimits } from './limits';
import { askToDelete, closeOrg, keepOrg } from './orgClose';
import { exportOrg } from './orgExport';
import { listReports, makeReport, reportDone } from './reports';
import { eraseMe, allowWhere, erasePlayer, findPlayers, setYoung } from './young';
import * as Site from './oversight';
import { pickSiteGames, siteQuery } from '../src/shared/siteGames';
import * as S from './secondStep';
import { endVisit, readVisit, startVisit, visitorMaySee } from './visits';
import * as P from './play';
import * as W from './workshop';
import * as L from './live';
import { exampleFile, listExamples } from './examples';
import { saveSiteMessages, saveSitePrivacy, siteMessages, sitePrivacy } from './site';
import { sendInviteEmail, sendNotice, sendPasswordResetEmail } from './mail';

/** Keep-alive comment on a quiet stream, and how long a stream lasts before the device reconnects. */
const STREAM_PING_MS = 25_000;
const STREAM_MAX_MS = 15 * 60_000;

export interface AppOptions {
  /** Public origin (https://hunt.shortcentral.com): cookies are Secure when it's HTTPS. */
  publicUrl?: string;
  limiter?: A.LoginLimiter;
  /** Joins per address. Generous: a whole event may share the venue Wi-Fi. */
  joinLimiter?: A.LoginLimiter;
  lookupLimiter?: A.LoginLimiter;
  forgotLimiter?: A.LoginLimiter;
  sendPasswordResetEmail?: (to: string, link: string) => Promise<void>;
  sendInviteEmail?: (to: string, link: string, inviter: string, place: string) => Promise<void>;
  sendNotice?: (to: string, subject: string, text: string) => Promise<void>;
  /** Where the example hunt files are (default: CLUEHUNT_HUNTS_DIR, else ./hunts). */
  examplesDir?: string;
  /** The database lock (row-level security) on organiser routes. Default: CLUEHUNT_RLS=on. */
  rls?: boolean;
  /** Site administrators' support visits. Default: CLUEHUNT_SUPPORT_VISITS=on. */
  supportVisits?: boolean;
}

/** `org`: where what they make goes, and whose Workshop they see: an API key's organisation, or the one picked in the app. Null: not said. */
type Env = { Variables: { organiser: A.Organiser; keyOrg: string | null; org: string | null } };

export function createApp(db: Db, opts: AppOptions = {}) {
  const app = new Hono<Env>().basePath('/api');
  const limiter = opts.limiter ?? new A.LoginLimiter();
  const joinLimiter = opts.joinLimiter ?? new A.LoginLimiter(300);
  const lookupLimiter = opts.lookupLimiter ?? new A.LoginLimiter(100);
  const forgotLimiter = opts.forgotLimiter ?? new A.LoginLimiter(10);
  const remoteLimiter = new A.LoginLimiter(20);
  // Caddy overwrites this header with its trusted client_ip before proxying.
  const clientIp = (c: Context) => c.req.header('x-cluehunt-client-ip') || 'local';
  const secure = (opts.publicUrl ?? '').startsWith('https://');

  app.onError((err, c) => {
    if (err instanceof G.ApiError) return c.json({ error: err.message }, err.status);
    if (err instanceof A.PasswordPolicyError || err instanceof A.AccountError) return c.json({ error: err.message }, 400);
    if (err instanceof HTTPException) return c.json({ error: err.message || 'Request refused.' }, err.status);
    console.error(err);
    return c.json({ error: 'Something went wrong on the server.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found.' }, 404));

  app.use('*', async (c, next) => {
    await next();
    // Nothing from the API is cached, except what a route marks itself (pictures).
    if (!c.res.headers.has('cache-control')) c.header('Cache-Control', 'no-store');
  });
  // Cross-site requests can't act with an organiser's cookie: refuse a foreign
  // Origin, and (in body()) accept only JSON, which a cross-site form can't send.
  const allowedOrigin = opts.publicUrl ? new URL(opts.publicUrl).origin : null;
  app.use('*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      const site = c.req.header('sec-fetch-site');
      if (site === 'cross-site' || (origin && origin !== (allowedOrigin ?? new URL(c.req.url).origin))) {
        return c.json({ error: 'Cross-site request refused.' }, 403);
      }
    }
    await next();
  });
  // Hunts carry pictures as data URLs (jigsaws, photo stops), so drafts can be a few MB.
  app.use('*', bodyLimit({ maxSize: 8 * 1024 * 1024, onError: (c) => c.json({ error: 'That’s too big to save.' }, 413) }));

  const body = async (c: Context): Promise<Record<string, unknown>> => {
    if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json')) throw new G.ApiError(400, 'Send JSON (Content-Type: application/json).');
    try {
      const b = await c.req.json();
      if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>;
    } catch {
      /* fall through */
    }
    throw new G.ApiError(400, 'Send a JSON object.');
  };
  const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

  // A write that worked tells the game's organiser devices to sync now (L.changed).
  // It runs after the route, so the write's transaction has committed.
  const announce = async (c: Context, next: () => Promise<void>) => {
    await next();
    if (c.req.method === 'GET' || c.res.status >= 300) return;
    const slug = c.req.param('slug');
    if (!slug) return;
    const r = (await db.query<{ id: string }>('select id from games where slug = $1', [slug]).catch(() => ({ rows: [] }))).rows[0];
    if (r) L.changed(r.id);
  };
  app.use('/play/:slug/*', announce);
  app.use('/organiser/games/:slug', announce);
  app.use('/organiser/games/:slug/*', announce);

  /* ---------------- public ---------------- */

  app.get('/health', async (c) => {
    try {
      await db.query('select 1');
      return c.json({ status: 'ok', db: 'ok' });
    } catch {
      return c.json({ status: 'degraded', db: 'unreachable' }, 503);
    }
  });

  app.get('/games/:slug', async (c) => {
    const g = await G.publicGame(db, c.req.param('slug'));
    return g ? c.json(g) : c.json({ error: 'No published hunt with that link.' }, 404);
  });

  app.post('/lookup', async (c) => {
    const keys = [`lookup:${clientIp(c)}`];
    if (lookupLimiter.blocked(keys)) return c.json({ error: 'Too many code lookups. Wait a few minutes and try again.' }, 429);
    try {
      const found = await G.gameForJoinCode(db, text((await body(c)).code, 64));
      return found ? c.json(found) : c.json({ error: 'We don’t recognise that code.' }, 404);
    } finally {
      lookupLimiter.fail(keys);
    }
  });

  // Uploaded pictures. Ids are random and a picture never changes, so phones may cache it forever.
  // Those players' phones load are open to anyone with the link; the rest only to organisers who
  // can open them, by session or API key (server/pictureAccess.ts). Refused looks like missing.
  const visitsOn = opts.supportVisits ?? process.env.CLUEHUNT_SUPPORT_VISITS === 'on';
  app.get('/media/:id', async (c) => {
    const id = c.req.param('id');
    const m = await G.media(db, id);
    if (!m) return c.json({ error: 'No such picture.' }, 404);
    if (!m.players) {
      const key = c.req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
      const viaKey = key ? await A.apiKeyOrganiser(db, key) : null;
      const o = viaKey?.organiser ?? (await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE)));
      if (!o || !(await organiserMaySee(db, id, { id: o.id, keyOrg: viaKey?.orgId ?? null }))) {
        // On a support visit, by signing in only, and not kept by the browser once it's over.
        if (!o || viaKey || !visitsOn || !o.siteAdmin || o.secondStep !== 'done' || !(await visitorMaySee(db, id, o.id))) return c.json({ error: 'No such picture.' }, 404);
        return c.body(new Uint8Array(m.bytes), 200, { 'content-type': m.contentType, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      }
      return c.body(new Uint8Array(m.bytes), 200, { 'content-type': m.contentType, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
    }
    return c.body(new Uint8Array(m.bytes), 200, { 'content-type': m.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
  });

  app.get('/tags/:code', async (c) => {
    const slug = await G.gameForTag(db, c.req.param('code'));
    return slug ? c.json({ slug }) : c.json({ error: 'We can’t tell which hunt that tag belongs to.' }, 404);
  });

  /* ---------------- play ---------------- */

  const bearer = (c: Context) => c.req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  app.get('/play/:slug', async (c) => c.json(await P.playSnapshot(db, c.req.param('slug'), bearer(c))));

  app.get('/play/:slug/events', async (c) => {
    const after = Number(c.req.query('after') ?? 0);
    return c.json(await P.playSync(db, c.req.param('slug'), Number.isSafeInteger(after) && after > 0 ? after : 0, bearer(c)));
  });

  app.post('/play/:slug/join', async (c) => {
    const keys = [`join:${clientIp(c)}`];
    if (joinLimiter.blocked(keys)) return c.json({ error: 'Too many people have joined from this connection. Wait a few minutes and try again.' }, 429);
    const b = await body(c);
    try {
      const out = await db.tx((q) => P.join(q, c.req.param('slug'), b));
      return c.json(out, 201);
    } finally {
      joinLimiter.fail(keys); // failed guesses count too
    }
  });

  app.post('/play/:slug/events', async (c) => {
    const b = await body(c);
    return c.json(await db.tx((q) => P.recordEvents(q, c.req.param('slug'), bearer(c), b.events)));
  });

  // A problem: for the Games Master and whoever runs the site, who is emailed if they've said where.
  const reportLimiter = new A.LoginLimiter(20);
  app.post('/play/:slug/report', async (c) => {
    const keys = [`report:${clientIp(c)}`];
    if (reportLimiter.blocked(keys)) return c.json({ error: 'That’s a lot of reports. Wait a few minutes and try again.' }, 429);
    const b = await body(c);
    const { title } = await db.tx((q) => makeReport(q, c.req.param('slug'), bearer(c), b));
    reportLimiter.fail(keys);
    const { contactEmail } = await sitePrivacy(db);
    if (contactEmail) void (opts.sendNotice ?? sendNotice)(contactEmail, 'A player reported a problem', `Someone playing “${title}” reported a problem.\n\nRead it in Site settings → Reports.`).catch((err) => console.error('cluehunt: could not email about a report', err));
    return c.json({ ok: true }, 201);
  });

  app.post('/play/:slug/erase', async (c) => c.json(await db.tx((q) => eraseMe(q, c.req.param('slug'), bearer(c)))));

  app.post('/play/:slug/leave', async (c) => c.json(await db.tx((q) => P.leave(q, c.req.param('slug'), bearer(c)))));

  /* ---------------- organiser sign-in ---------------- */

  app.post('/auth/login', async (c) => {
    const b = await body(c);
    const email = text(b.email).trim().toLowerCase();
    const keys = [`e:${email}`, `ip:${clientIp(c)}`];
    if (limiter.blocked(keys)) return c.json({ error: 'Too many attempts. Wait 15 minutes and try again.' }, 429);
    const o = await A.checkLogin(db, email, text(b.password));
    if (!o) {
      limiter.fail(keys);
      return c.json({ error: 'That email and password don’t match.' }, 401);
    }
    const token = await A.startSession(db, o.id);
    setCookie(c, A.SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: A.SESSION_DAYS * 86_400 });
    // As the new sign-in sees it: administrator powers may wait for a second step.
    const me = (await A.sessionOrganiser(db, token)) ?? o;
    return c.json({ organiser: { ...me, orgs: await Orgs.myOrgs(db, o.id) } });
  });

  app.post('/auth/logout', async (c) => {
    await A.endSession(db, getCookie(c, A.SESSION_COOKIE));
    deleteCookie(c, A.SESSION_COOKIE, { path: '/api', secure });
    return c.json({ ok: true });
  });

  app.get('/auth/me', async (c) => {
    const o = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    return o ? c.json({ organiser: { ...o, orgs: await Orgs.myOrgs(db, o.id) } }) : c.json({ error: 'Not signed in.' }, 401);
  });

  app.post('/auth/remote', async (c) => {
    await body(c);
    const keys = [`remote:${clientIp(c)}`];
    if (remoteLimiter.blocked(keys)) return c.json({ error: 'Too many sign-in requests. Wait 15 minutes and try again.' }, 429);
    remoteLimiter.fail(keys);
    return c.json(await A.createRemoteSignIn(db), 201);
  });

  app.get('/auth/remote/:id', async (c) => {
    const pair = await A.remoteSignInInfo(db, c.req.param('id'));
    return pair ? c.json({ displayCode: pair.display_code, approved: !!pair.approved_by }) : c.json({ error: 'This sign-in request has expired. Start again on the TV.' }, 404);
  });

  app.post('/auth/remote/:id/approve', async (c) => {
    await body(c);
    const organiser = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!organiser) return c.json({ error: 'Sign in on your phone first.' }, 401);
    const approved = await A.approveRemoteSignIn(db, c.req.param('id'), organiser.id);
    return approved ? c.json({ ok: true }) : c.json({ error: 'This sign-in request has expired or was already approved.' }, 409);
  });

  app.post('/auth/remote/:id/claim', async (c) => {
    const b = await body(c);
    const result = await db.tx((q) => A.claimRemoteSignIn(q, c.req.param('id'), text(b.verifier, 100)));
    if (result.status === 'approved') {
      setCookie(c, A.SESSION_COOKIE, result.token!, { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: A.SESSION_DAYS * 86_400 });
      return c.json({ status: 'approved' });
    }
    return c.json({ status: result.status });
  });

  app.get('/auth/password-policy', async (c) => c.json(await A.passwordRule(db)));

  app.put('/auth/password-policy', async (c) => {
    const organiser = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!organiser?.siteAdmin) return c.json({ error: 'Only the site administrator can change password rules.' }, 403);
    const b = await body(c);
    if (!Number.isInteger(b.minLength) || (b.minLength as number) < 4 || (b.minLength as number) > 128) throw new G.ApiError(400, 'Choose a minimum from 4 to 128 characters.');
    // Each character class is optional in the request: left out, it stays as it is.
    const cur = await A.passwordRule(db);
    const flag = (k: 'requireLower' | 'requireUpper' | 'requireNumber' | 'requireSymbol') => (typeof b[k] === 'boolean' ? (b[k] as boolean) : cur[k]);
    return c.json(await A.savePasswordRule(db, { minLength: b.minLength as number, requireLower: flag('requireLower'), requireUpper: flag('requireUpper'), requireNumber: flag('requireNumber'), requireSymbol: flag('requireSymbol') }));
  });

  /* ---------------- site settings: messages every game shares ---------------- */

  // Anyone may read them: players' phones show the help choices. Nothing in them is private.
  app.get('/site/messages', async (c) => c.json(await siteMessages(db)));

  app.put('/site/messages', async (c) => {
    const organiser = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!organiser?.siteAdmin) return c.json({ error: 'Only site administrators can change the shared messages.' }, 403);
    const b = await body(c);
    return c.json(await saveSiteMessages(db, b.reset === true ? null : b));
  });

  /* ---------------- site administrators: accounts ---------------- */

  const admin = async (c: Context) => {
    const o = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!o) throw new G.ApiError(401, 'Sign in first.');
    if (o.secondStep === 'needed') throw new G.ApiError(403, 'Confirm it’s you first: reload this page.');
    if (!o.siteAdmin) throw new G.ApiError(403, 'Only site administrators can manage accounts.');
    return o;
  };

  /* ---------------- site settings: who runs the site (the privacy notice) ---------------- */

  app.get('/site/privacy', async (c) => c.json(await sitePrivacy(db)));

  app.put('/site/privacy', async (c) => {
    await admin(c);
    return c.json(await saveSitePrivacy(db, await body(c)));
  });

  app.get('/site/reports', async (c) => {
    await admin(c);
    return c.json({ reports: await listReports(db, null) });
  });

  app.post('/site/reports/:id/done', async (c) => {
    const o = await admin(c);
    await reportDone(db, null, Number(c.req.param('id')), o.name || o.email);
    return c.json({ ok: true });
  });

  /* ---------------- site administrators: second sign-in step ---------------- */

  const site = (c: Context): S.Site => ({ origin: allowedOrigin ?? c.req.header('origin') ?? new URL(c.req.url).origin });
  const stepper = async (c: Context) => {
    const token = getCookie(c, A.SESSION_COOKIE);
    const o = await A.sessionOrganiser(db, token);
    if (!o || !token) throw new G.ApiError(401, 'Sign in first.');
    if (!o.secondStep) throw new G.ApiError(403, 'Passkeys are for site administrators.');
    return { o, token };
  };
  /** Ten wrong tries in 15 minutes, then wait. */
  const guess = async (key: string, wrong: string, check: () => Promise<boolean>) => {
    if (limiter.blocked([key])) throw new G.ApiError(429, 'Too many attempts. Wait 15 minutes and try again.');
    if (await check()) return;
    limiter.fail([key]);
    throw new G.ApiError(400, wrong);
  };
  app.get('/auth/second-step', async (c) => c.json(await S.secondStepInfo(db, (await stepper(c)).o)));
  app.post('/auth/second-step/passkeys/options', async (c) => {
    const { o, token } = await stepper(c);
    const b = await body(c);
    if (o.secondStep === 'none') await guess(`change:${o.id}`, 'That isn’t your password.', () => S.passwordIs(db, o.id, typeof b.password === 'string' ? b.password : ''));
    return c.json(await S.addOptions(db, o, token, site(c)));
  });
  app.post('/auth/second-step/passkeys', async (c) => {
    const { o, token } = await stepper(c);
    const b = await body(c);
    return c.json(await S.addPasskey(db, o, token, site(c), b.response, text(b.name)), 201);
  });
  app.delete('/auth/second-step/passkeys/:id', async (c) => {
    const { o } = await stepper(c);
    await db.tx((q) => S.removePasskey(q, o, c.req.param('id')));
    return c.json({ ok: true });
  });
  app.post('/auth/second-step/codes', async (c) => {
    const { o } = await stepper(c);
    await body(c);
    return c.json({ codes: await db.tx((q) => S.replaceCodes(q, o)) });
  });
  app.post('/auth/second-step/options', async (c) => {
    const { o, token } = await stepper(c);
    await body(c);
    return c.json(await S.confirmOptions(db, o, token, site(c)));
  });
  app.post('/auth/second-step/confirm', async (c) => {
    const { o, token } = await stepper(c);
    const b = await body(c);
    if (typeof b.code === 'string') await guess(`recover:${o.id}`, 'That recovery code isn’t right, or has been used.', () => db.tx((q) => S.useCode(q, o, token, text(b.code))));
    else await S.confirmPasskey(db, o, token, site(c), b.response);
    return c.json({ ok: true });
  });

  app.get('/auth/accounts', async (c) => {
    await admin(c);
    return c.json({ accounts: await A.listAccounts(db) });
  });

  // A new account has no password: its owner gets a one-use setup link by email. If the email
  // can't be sent, the administrator is given the link to pass on themselves.
  app.post('/auth/accounts', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    const created = await db.tx(async (q) => {
      const o = await A.addOrganiser(q, text(b.email, 200), text(b.name, 100), randomBytes(32).toString('base64url'), b.siteAdmin === true, true);
      await act(q, by, 'account_new', null, o.email);
      return { organiser: o, reset: (await A.createPasswordReset(q, o.email))! };
    });
    const link = new URL(`/account/reset?token=${encodeURIComponent(created.reset.token)}`, opts.publicUrl ?? new URL(c.req.url).origin).toString();
    try {
      await (opts.sendPasswordResetEmail ?? sendPasswordResetEmail)(created.organiser.email, link);
      return c.json({ organiser: created.organiser, emailed: true }, 201);
    } catch (err) {
      console.error('Could not deliver account setup email', err);
      return c.json({ organiser: created.organiser, emailed: false, setupLink: link }, 201);
    }
  });

  app.put('/auth/accounts/:id', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    const id = c.req.param('id');
    if (typeof b.siteAdmin !== 'boolean' && typeof b.suspended !== 'boolean') throw new G.ApiError(400, 'Say whether the account is an administrator, or suspended.');
    await db.tx(async (q) => {
      if (typeof b.siteAdmin === 'boolean') {
        await A.setSiteAdmin(q, id, b.siteAdmin);
        await act(q, by, 'account_role', null, `${await A.emailOf(q, id)} ${b.siteAdmin ? 'a site administrator' : 'an organiser'}`);
      }
      if (typeof b.suspended === 'boolean') {
        const o = await A.setSuspended(q, id, by, b.suspended);
        await act(q, by, b.suspended ? 'suspend' : 'unsuspend', null, o.email);
      }
    });
    return c.json({ accounts: await A.listAccounts(db) });
  });
  /** Tell someone by email. What it's about has already happened, so a failure is only noted. */
  const notify = async (to: string, subject: string, message: string) => {
    try { await (opts.sendNotice ?? sendNotice)(to, subject, message); }
    catch (err) { console.error('Could not deliver notice email', err); }
  };
  // Its owner gets a link to set a password at the new address (or the administrator does, to pass on),
  // and a note goes to the old one in case nobody should have done this.
  app.put('/auth/accounts/:id/email', async (c) => {
    const by = await admin(c);
    const id = c.req.param('id');
    const mine = id === by.id;
    const email = text((await body(c)).email, 200).trim();
    const { was, reset } = await db.tx(async (q) => {
      const was = await A.changeEmail(q, id, email, mine ? getCookie(c, A.SESSION_COOKIE) : undefined);
      await act(q, by, 'account_email', null, `${was} to ${email}`);
      return { was, reset: mine ? null : await A.createPasswordReset(q, email) };
    });
    await notify(was, 'Your Cluehunt email address was changed', 'A site administrator has changed the email address on your Cluehunt organiser account, so this one no longer signs in.\n\nIf you didn’t expect this, contact whoever runs your Cluehunt site.');
    const accounts = await A.listAccounts(db);
    if (!reset) return c.json({ accounts, emailed: false });
    const link = new URL(`/account/reset?token=${encodeURIComponent(reset.token)}`, opts.publicUrl ?? new URL(c.req.url).origin).toString();
    try {
      await (opts.sendPasswordResetEmail ?? sendPasswordResetEmail)(email, link);
      return c.json({ accounts, emailed: true });
    } catch (err) {
      console.error('Could not deliver password email', err);
      return c.json({ accounts, emailed: false, setupLink: link });
    }
  });
  app.post('/auth/accounts/:id/sign-out', async (c) => {
    const by = await admin(c);
    const id = c.req.param('id');
    const n = await db.tx(async (q) => {
      const email = await A.emailOf(q, id);
      if (!email) throw new G.ApiError(404, 'That account no longer exists.');
      const n = await A.signOutEverywhere(q, id, id === by.id ? getCookie(c, A.SESSION_COOKIE) : undefined);
      await act(q, by, 'sign_out', null, email);
      return n;
    });
    return c.json({ signedOut: n });
  });
  app.post('/auth/sign-out-others', async (c) => {
    const token = getCookie(c, A.SESSION_COOKIE);
    const o = await A.sessionOrganiser(db, token);
    if (!o) return c.json({ error: 'Sign in first.' }, 401);
    return c.json({ signedOut: await db.tx((q) => A.signOutEverywhere(q, o.id, token)) });
  });
  const before = (c: Context<Env>) => {
    const n = Number(c.req.query('before'));
    return Number.isSafeInteger(n) && n > 0 ? n : undefined;
  };
  app.get('/auth/orgs', async (c) => {
    await admin(c);
    return c.json({ orgs: await Site.siteOrgs(db), lock: await lock() });
  });
  app.post('/auth/orgs', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    const made = await db.tx((q) => Site.createOrg(q, by, text(b.name, 100), text(b.email), b.young === true));
    return c.json({ id: made.id, ...(made.invite ? await deliver(c, by, made.invite) : {}) }, 201);
  });
  app.put('/auth/orgs/:id/limits', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    await db.tx((q) => setLimits(q, by, c.req.param('id'), b));
    return c.json({ ok: true });
  });
  app.post('/auth/orgs/:id/close', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    await db.tx((q) => closeOrg(q, c.req.param('id'), by, text(b.confirm)));
    return c.json({ ok: true });
  });
  app.post('/auth/orgs/:id/keep', async (c) => {
    const by = await admin(c);
    await db.tx((q) => keepOrg(q, c.req.param('id'), by));
    return c.json({ ok: true });
  });
  app.get('/auth/games', async (c) => {
    await admin(c);
    const all = await Site.siteGames(db);
    return c.json({ ...pickSiteGames(all, siteQuery((k) => c.req.query(k))), visits: visitsOn });
  });
  const visitor = async (c: Context) => {
    const by = await admin(c);
    if (!visitsOn) throw new G.ApiError(403, 'Support visits are switched off on this server.');
    if (by.secondStep !== 'done') throw new G.ApiError(403, 'Support visits need a passkey. Add one under Your account.');
    c.header('cache-control', 'no-store');
    return by;
  };
  app.get('/auth/games/:id/visit', async (c) => c.json(await readVisit(db, await visitor(c), c.req.param('id'))));
  app.post('/auth/games/:id/visit', async (c) => {
    const by = await visitor(c);
    const b = await body(c);
    return c.json(await db.tx((q) => startVisit(q, by, c.req.param('id'), text(b.reason, 1000))), 201);
  });
  app.delete('/auth/games/:id/visit', async (c) => {
    const by = await visitor(c);
    await db.tx((q) => endVisit(q, by, c.req.param('id')));
    return c.json({ ok: true });
  });
  app.post('/auth/games/:id/restore', async (c) => {
    const by = await admin(c);
    await db.tx((q) => Site.siteRestore(q, by, c.req.param('id')));
    return c.json({ ok: true });
  });
  app.put('/auth/games/:id/owner', async (c) => {
    const by = await admin(c);
    const b = await body(c);
    await db.tx((q) => Site.giveOwner(q, by, c.req.param('id'), text(b.email)));
    return c.json({ ok: true });
  });
  app.get('/auth/activity', async (c) => {
    await admin(c);
    return c.json(await db.tx((q) => readActivity(q, null, before(c))));
  });

  app.post('/auth/forgot-password', async (c) => {
    const b = await body(c);
    const email = text(b.email).trim().toLowerCase();
    const keys = [`forgot-email:${email}`, `forgot-ip:${clientIp(c)}`];
    const result = { ok: true, message: 'If that email belongs to an organiser, a reset link is on its way.' };
    if (forgotLimiter.blocked(keys)) return c.json({ error: 'Too many reset requests. Wait 15 minutes and try again.' }, 429);
    forgotLimiter.fail(keys);
    const reset = await db.tx((q) => A.createPasswordReset(q, email));
    if (reset) {
      const base = opts.publicUrl ?? new URL(c.req.url).origin;
      const link = new URL(`/account/reset?token=${encodeURIComponent(reset.token)}`, base).toString();
      try {
        await (opts.sendPasswordResetEmail ?? sendPasswordResetEmail)(reset.email, link);
      } catch (err) {
        await A.revokePasswordReset(db, reset.token).catch(() => {});
        console.error('Could not deliver password reset email', err);
        return c.json({ error: 'Could not send the reset email. Please try again later.' }, 503);
      }
    }
    return c.json(result);
  });

  app.post('/auth/reset-password', async (c) => {
    const b = await body(c);
    const token = typeof b.token === 'string' ? b.token : '';
    const password = typeof b.password === 'string' ? b.password : '';
    const ok = await db.tx((q) => A.resetPassword(q, token, password));
    if (!ok) throw new G.ApiError(400, 'That reset link has expired or has already been used. Request a new one.');
    return c.json({ ok: true });
  });

  app.post('/auth/change-password', async (c) => {
    const organiser = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!organiser) return c.json({ error: 'Sign in first.' }, 401);
    const b = await body(c);
    const current = typeof b.currentPassword === 'string' ? b.currentPassword : '';
    const nextPassword = typeof b.newPassword === 'string' ? b.newPassword : '';
    const keys = [`change:${organiser.id}`];
    if (limiter.blocked(keys)) return c.json({ error: 'Too many attempts. Wait 15 minutes and try again.' }, 429);
    const token = await db.tx((q) => A.changePassword(q, organiser.id, current, nextPassword));
    if (!token) {
      limiter.fail(keys);
      return c.json({ error: 'Current password is incorrect.' }, 401);
    }
    setCookie(c, A.SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: A.SESSION_DAYS * 86_400 });
    return c.json({ ok: true });
  });

  /** The organisation picked in the app's switcher, if they're (still) in it. */
  const pickedOrg = async (c: Context<Env>, o: A.Organiser) => {
    const id = c.req.header('x-cluehunt-org');
    return id && (await Orgs.myOrgs(db, o.id)).some((x) => x.id === id) ? id : null;
  };

  /* ---------------- API keys (managed when signed in, never with a key) ---------------- */

  const signedIn = async (c: Context<Env>) => A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
  app.get('/auth/api-keys', async (c) => {
    const o = await signedIn(c);
    if (!o) return c.json({ error: 'Sign in first.' }, 401);
    return c.json({ keys: await A.listApiKeys(db, o.id) });
  });
  app.post('/auth/api-keys', async (c) => {
    const o = await signedIn(c);
    if (!o) return c.json({ error: 'Sign in first.' }, 401);
    const b = await body(c);
    const picked = await pickedOrg(c, o);
    return c.json(await db.tx(async (q) => {
      await Orgs.mustBeMember(q, o.id);
      const made = await A.createApiKey(q, o.id, text(b.name, 60), b.canEdit === true, picked);
      const at = (await q.query<{ org_id: string }>('select org_id from api_keys where id = $1', [made.apiKey.id])).rows[0].org_id;
      await act(q, o, 'key_new', { orgId: at }, made.apiKey.name);
      return made;
    }), 201);
  });
  app.delete('/auth/api-keys/:id', async (c) => {
    const o = await signedIn(c);
    if (!o) return c.json({ error: 'Sign in first.' }, 401);
    const gone = await db.tx(async (q) => {
      const k = await A.revokeApiKey(q, o.id, c.req.param('id'));
      if (k) await act(q, o, 'key_revoke', { orgId: k.org_id }, k.name);
      return k;
    });
    if (!gone) return c.json({ error: 'No such key.' }, 404);
    return c.json({ ok: true });
  });

  /* ---------------- organisations and invites (signed in, never with a key) ---------------- */

  const inviteLimiter = new A.LoginLimiter(40);
  const lookInviteLimiter = new A.LoginLimiter(30);
  const need = async (c: Context<Env>) => {
    const o = await signedIn(c);
    if (!o) throw new G.ApiError(401, 'Sign in first.');
    return o;
  };
  const mayInvite = (o: A.Organiser) => {
    const keys = [`invite:${o.id}`];
    if (inviteLimiter.blocked(keys)) throw new G.ApiError(429, 'That’s a lot of invites. Wait 15 minutes and try again.');
    inviteLimiter.fail(keys);
  };
  /** Email an invite, once its transaction is saved. A site administrator can pass the link on if the email fails. */
  const deliver = async (c: Context<Env>, by: A.Organiser, inv: Orgs.SentInvite) => {
    const link = new URL(`/account/invite?token=${encodeURIComponent(inv.token)}`, opts.publicUrl ?? new URL(c.req.url).origin).toString();
    try {
      await (opts.sendInviteEmail ?? sendInviteEmail)(inv.email, link, inv.inviter, inv.place);
      return { invited: inv.email, emailed: true };
    } catch (err) {
      console.error('Could not deliver invite email', err);
      return { invited: inv.email, emailed: false, ...(by.siteAdmin ? { link } : {}) };
    }
  };

  app.get('/orgs', async (c) => c.json({ orgs: await Orgs.managedOrgs(db, await need(c)) }));
  app.get('/orgs/:id', async (c) => {
    const o = await need(c);
    return c.json(await db.tx((q) => Orgs.orgDetail(q, c.req.param('id'), o)));
  });
  app.get('/orgs/:id/activity', async (c) => {
    const o = await need(c);
    return c.json(await db.tx(async (q) => {
      await Orgs.manage(q, c.req.param('id'), o);
      return readActivity(q, c.req.param('id'), before(c));
    }));
  });
  app.get('/orgs/:id/export', async (c) => {
    const o = await need(c);
    const org = await db.tx((q) => Orgs.manage(q, c.req.param('id'), o));
    if (org.role !== 'admin') throw new G.ApiError(403, 'Only the organisation’s own admins can download it: it holds every answer.');
    const { filename, body } = await exportOrg(db, org);
    await db.tx((q) => act(q, o, 'org_change', { orgId: org.id }, 'downloaded everything the organisation has'));
    return c.body(body, 200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store' });
  });
  app.post('/orgs/:id/delete-request', async (c) => {
    const o = await need(c);
    const b = await body(c);
    const asked = await db.tx((q) => askToDelete(q, c.req.param('id'), o, text(b.confirm)));
    if (asked) {
      const page = new URL('/account/admin/organisations', opts.publicUrl ?? new URL(c.req.url).origin).toString();
      const admins = (await db.query<{ email: string }>('select email from organisers where is_site_admin and suspended_at is null and id <> $1', [o.id])).rows;
      await Promise.all(admins.map((a) => notify(a.email, `${asked}: asked to be deleted`, `${o.name || o.email} has asked for the organisation ${asked}, and everything in it, to be deleted from Cluehunt.\n\nNothing has changed yet. To delete it, or to see the request, open ${page}`)));
    }
    return c.json({ ok: true });
  });
  app.delete('/orgs/:id/delete-request', async (c) => {
    const o = await need(c);
    await db.tx((q) => askToDelete(q, c.req.param('id'), o, null));
    return c.json({ ok: true });
  });
  app.patch('/orgs/:id', async (c) => {
    const o = await need(c);
    const b = await body(c);
    await db.tx(async (q) => {
      await Orgs.changeOrg(q, c.req.param('id'), o, { name: b.name, guestInvites: b.guestInvites });
      if (b.young && typeof b.young === 'object') await setYoung(q, c.req.param('id'), o, b.young as Record<string, unknown>);
    });
    return c.json({ ok: true });
  });
  // The name comes in the body, so it isn't in any server's request log.
  app.post('/orgs/:id/players/find', async (c) => {
    const o = await need(c);
    const b = await body(c);
    return c.json({ players: await db.tx((q) => findPlayers(q, c.req.param('id'), o, text(b.name, 100))) });
  });
  app.post('/orgs/:id/players/erase', async (c) => {
    const o = await need(c);
    const b = await body(c);
    await db.tx((q) => erasePlayer(q, c.req.param('id'), o, { gameId: text(b.gameId), ...(typeof b.playerId === 'string' ? { playerId: b.playerId } : { run: Number(b.run), name: text(b.name, 200), team: text(b.team, 200) }) }));
    return c.json({ ok: true });
  });
  app.put('/orgs/:id/people/:organiserId', async (c) => {
    const o = await need(c);
    const role = text((await body(c)).role);
    if (!Orgs.isOrgRole(role)) throw new G.ApiError(400, 'Role must be admin or member.');
    await db.tx((q) => Orgs.setOrgRole(q, c.req.param('id'), o, c.req.param('organiserId'), role));
    return c.json({ ok: true });
  });
  app.delete('/orgs/:id/people/:organiserId', async (c) => {
    const o = await need(c);
    await db.tx((q) => Orgs.removeFromOrg(q, c.req.param('id'), o, c.req.param('organiserId')));
    return c.json({ ok: true });
  });
  app.post('/orgs/:id/invites', async (c) => {
    const o = await need(c);
    const b = await body(c);
    const role = text(b.role);
    if (!Orgs.isOrgRole(role)) throw new G.ApiError(400, 'Role must be admin or member.');
    mayInvite(o);
    return c.json(await deliver(c, o, await db.tx((q) => Orgs.inviteToOrg(q, c.req.param('id'), o, text(b.email), role))), 201);
  });
  app.post('/orgs/:id/invites/:invite/resend', async (c) => {
    const o = await need(c);
    mayInvite(o);
    return c.json(await deliver(c, o, await db.tx((q) => Orgs.renewInvite(q, { orgId: c.req.param('id') }, c.req.param('invite'), o))));
  });
  app.delete('/orgs/:id/invites/:invite', async (c) => {
    const o = await need(c);
    await db.tx((q) => Orgs.cancelInvite(q, { orgId: c.req.param('id') }, c.req.param('invite'), o));
    return c.json({ ok: true });
  });

  // The token comes in the body, so it isn't in any server's request log.
  const inviteToken = async (c: Context<Env>) => {
    const keys = [`invite-ip:${clientIp(c)}`];
    if (lookInviteLimiter.blocked(keys)) throw new G.ApiError(429, 'Too many attempts. Wait 15 minutes and try again.');
    const b = await body(c);
    return { b, token: text(b.token, 100), miss: (err: unknown) => { if (err instanceof G.ApiError && err.status === 404) lookInviteLimiter.fail(keys); throw err; } };
  };
  app.post('/invites/look', async (c) => {
    const { token, miss } = await inviteToken(c);
    return c.json(await Orgs.inviteInfo(db, token).catch(miss));
  });
  app.post('/invites/accept', async (c) => {
    const { b, token, miss } = await inviteToken(c);
    const o = await signedIn(c);
    const done = await db.tx((q) => Orgs.acceptInvite(q, token, o, { name: text(b.name, 100), password: typeof b.password === 'string' ? b.password : '', adult: b.adult === true })).catch(miss);
    if (done.session) setCookie(c, A.SESSION_COOKIE, done.session, { httpOnly: true, secure, sameSite: 'Lax', path: '/api', maxAge: A.SESSION_DAYS * 86_400 });
    return c.json({ slug: done.slug });
  });

  /* ---------------- organiser: games ---------------- */

  /** What an edit key may change: make a game, save its draft, store a picture for it. */
  const KEY_WRITES: [string, RegExp][] = [
    ['POST', /^\/organiser\/games$/],
    ['PUT', /^\/organiser\/games\/[^/]+\/draft$/],
    ['POST', /^\/organiser\/games\/[^/]+\/media$/],
  ];
  app.use('/organiser/*', async (c, next) => {
    // A script's API key (Authorization: Bearer chk_…) reads: listing and exporting games. A key made
    // to edit can also save hunts (KEY_WRITES); nothing else, so never publish, delete, manage people
    // or touch a live game. The game's own role check still applies (editors and owners).
    const bearer = c.req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (bearer) {
      const k = await A.apiKeyOrganiser(db, bearer);
      if (!k) return c.json({ error: 'That API key isn’t valid (revoked, or mistyped).' }, 401);
      if (c.req.method !== 'GET') {
        if (!k.canEdit) return c.json({ error: 'This API key is read-only.' }, 403);
        const path = c.req.path.replace(/^\/api/, '');
        if (!KEY_WRITES.some(([method, re]) => method === c.req.method && re.test(path))) return c.json({ error: 'API keys can only save hunts: publish, delete and other changes are done in the app.' }, 403);
      }
      c.set('organiser', k.organiser);
      c.set('keyOrg', k.orgId);
      c.set('org', k.orgId);
      return next();
    }
    const o = await A.sessionOrganiser(db, getCookie(c, A.SESSION_COOKIE));
    if (!o) return c.json({ error: 'Sign in first.' }, 401);
    c.set('organiser', o);
    c.set('keyOrg', null);
    c.set('org', await pickedOrg(c, o));
    await next();
  });
  const me = (c: Context<Env>) => c.get('organiser');
  /** The organiser, and the one organisation their API key works for, if they came with one. */
  const who = (c: Context<Env>): G.Who => ({ id: me(c).id, keyOrg: c.get('keyOrg') });
  // The database lock, when asked for and this login can use it (server/scope.ts).
  const lock = lockSwitch(db, opts.rls ?? process.env.CLUEHUNT_RLS === 'on');
  /** Every organiser route's queries: one transaction that names who is asking (server/scope.ts). */
  const org = async <T>(c: Context<Env>, fn: (q: Queryable) => Promise<T>) => asOrganiser(db, who(c), fn, await lock());
  const EDIT: A.Role[] = ['owner', 'editor'];

  app.get('/organiser/games', async (c) => c.json({ games: await org(c, (q) => G.myGames(q, who(c))) }));

  app.get('/organiser/bin', async (c) => c.json({ games: await org(c, (q) => binnedGames(q, who(c))) }));
  app.post('/organiser/bin/:id/restore', async (c) => {
    const g = await org(c, async (q) => {
      const g = await restoreGame(q, c.req.param('id'), who(c));
      await act(q, me(c), 'game_restore', { game: g });
      return g;
    });
    return c.json({ slug: g.slug });
  });
  app.delete('/organiser/bin/:id', async (c) => {
    const b = await body(c);
    await org(c, async (q) => {
      await act(q, me(c), 'game_purge', { game: await binnedGame(q, c.req.param('id'), who(c)) }); // while its organisation can be looked up
      await purgeGame(q, c.req.param('id'), who(c), text(b.confirm, 64));
    });
    return c.json({ ok: true });
  });

  // Example hunts carry their answers, so organisers only.
  const examplesDir = opts.examplesDir ?? process.env.CLUEHUNT_HUNTS_DIR ?? 'hunts';
  app.get('/organiser/examples', async (c) => c.json({ examples: await listExamples(examplesDir) }));
  app.get('/organiser/examples/:name', async (c) => {
    const text = await exampleFile(examplesDir, c.req.param('name'));
    if (!text) return c.json({ error: 'No such example.' }, 404);
    return c.body(text, 200, { 'content-type': 'application/json; charset=utf-8' });
  });

  app.post('/organiser/games', async (c) => {
    const b = await body(c);
    const created = await org(c, async (q) => {
      await Orgs.mustBeMember(q, me(c).id);
      const g = await G.createGame(q, me(c).id, { title: text(b.title), slug: text(b.slug, 64) || undefined, hunt: b.hunt, orgId: c.get('org') });
      await act(q, me(c), 'game_new', { game: g }, c.get('keyOrg') ? 'with an API key' : '');
      return g;
    });
    return c.json(created, 201);
  });

  app.get('/organiser/slugs/:slug', async (c) => {
    const problem = await org(c, (q) => G.slugProblem(q, c.req.param('slug')));
    return c.json({ ok: !problem, problem });
  });

  // The game as a hunt file (?setup=0: the hunt alone), for scripts that keep hunts in a repo.
  app.get('/organiser/games/:slug/export', async (c) => {
    const { game, text } = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), A.ROLES);
      return { game, text: await G.exportGame(q, game, c.req.query('setup') !== '0') };
    });
    return c.body(text, 200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${game.slug}.hunt.json"`, 'cache-control': 'no-store' });
  });

  app.get('/organiser/games/:slug', async (c) => {
    return c.json(await org(c, async (q) => G.gameDetail(q, await G.gameFor(q, c.req.param('slug'), who(c), A.ROLES))));
  });

  app.put('/organiser/games/:slug/draft', async (c) => {
    const b = await body(c);
    const out = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), EDIT);
      return G.saveDraft(q, game, me(c).id, b.hunt, typeof b.baseSavedAt === 'string' ? b.baseSavedAt : undefined);
    });
    return c.json(out);
  });

  app.post('/organiser/games/:slug/publish', async (c) => {
    const out = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), EDIT);
      const v = await G.publish(q, game, me(c).id);
      await act(q, me(c), 'publish', { game }, `version ${v.version}`);
      return v;
    });
    return c.json(out, 201);
  });

  // A picture for this game (compressed on the organiser's device): base64 in JSON.
  app.get('/organiser/workshop', async (c) => c.json({ puzzles: await org(c, (q) => W.listWorkshop(q, me(c).id, c.get('org'))) }));
  app.post('/organiser/workshop', async (c) => {
    const b = await body(c);
    return c.json(await org(c, (q) => W.createWorkshopPuzzle(q, me(c).id, b.puzzle, c.get('org'))), 201);
  });
  app.put('/organiser/workshop/:id', async (c) => {
    const b = await body(c);
    return c.json(await org(c, (q) => W.updateWorkshopPuzzle(q, me(c).id, c.req.param('id'), b.puzzle)));
  });
  app.delete('/organiser/workshop/:id', async (c) => {
    await org(c, (q) => W.deleteWorkshopPuzzle(q, me(c).id, c.req.param('id')));
    return c.json({ ok: true });
  });
  app.post('/organiser/workshop/media', async (c) => {
    const b = await body(c);
    return c.json(await org(c, (q) => W.saveWorkshopMedia(q, me(c).id, b.type, b.data, c.get('org'))), 201);
  });

  app.post('/organiser/games/:slug/media', async (c) => {
    const b = await body(c);
    const out = await org(c, async (q) => G.saveMedia(q, await G.gameFor(q, c.req.param('slug'), who(c), EDIT), me(c).id, b.type, b.data));
    return c.json(out, 201);
  });

  // A web picture the Builder can't read itself (its site sends no CORS header): fetched here, sent
  // back as the picture, for the Builder to shrink and store as one of this game's pictures.
  app.post('/organiser/games/:slug/web-picture', async (c) => {
    const b = await body(c);
    await org(c, async (q) => G.gameFor(q, c.req.param('slug'), who(c), EDIT));
    try {
      const pic = await fetchWebPicture(text(b.url, 2000));
      return new Response(new Uint8Array(pic.bytes), { headers: { 'content-type': pic.type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    } catch (err) {
      if (err instanceof WebPictureError) throw new G.ApiError(400, err.message);
      throw err;
    }
  });

  app.patch('/organiser/games/:slug', async (c) => {
    const b = await body(c);
    const slug = text(b.slug, 64);
    await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      await G.changeSlug(q, game, slug);
      await act(q, me(c), 'game_link', { game }, slug);
    });
    return c.json({ slug });
  });

  app.put('/organiser/games/:slug/tags', async (c) => {
    const b = await body(c);
    return c.json({ tags: await org(c, async (q) => G.setTags(q, await G.gameFor(q, c.req.param('slug'), who(c), EDIT), b.tags)) });
  });

  app.delete('/organiser/games/:slug', async (c) => {
    const b = (c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json') ? await body(c) : {};
    await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      await G.deleteGame(q, game, text(b.confirm, 64), me(c).name || me(c).email);
      await act(q, me(c), 'game_delete', { game });
    });
    return c.json({ ok: true });
  });

  app.get('/organiser/games/:slug/members', async (c) => {
    const members = await org(c, async (q) => G.listMembers(q, await G.gameFor(q, c.req.param('slug'), who(c), O.ANY)));
    return c.json({ members, you: me(c).id });
  });

  // Adding someone: at once if they're in the game's organisation, else an emailed invite as a Guest.
  app.get('/organiser/games/:slug/invites', async (c) => c.json({ invites: await org(c, async (q) => Orgs.gameInvites(q, await G.gameFor(q, c.req.param('slug'), who(c), ['owner']))) }));
  app.post('/organiser/games/:slug/invites', async (c) => {
    const b = await body(c);
    const role = text(b.role);
    if (!Orgs.isGameRole(role)) throw new G.ApiError(400, `Role must be one of ${A.ROLES.join(', ')}.`);
    const out = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      const r = await Orgs.addToGame(q, game, me(c), text(b.email), role);
      if ('added' in r) {
        await G.setMember(q, game, text(b.email), role);
        await act(q, me(c), 'share', { game }, `${text(b.email).trim()} the role ${Orgs.ROLE_NAME[role]}`);
      } else mayInvite(me(c));
      return r;
    });
    return 'added' in out ? c.json({ added: true }) : c.json(await deliver(c, me(c), out.invite), 201);
  });
  app.post('/organiser/games/:slug/invites/:invite/resend', async (c) => {
    const inv = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      mayInvite(me(c));
      return Orgs.renewInvite(q, { gameId: game.id }, c.req.param('invite'), me(c));
    });
    return c.json(await deliver(c, me(c), inv));
  });
  app.delete('/organiser/games/:slug/invites/:invite', async (c) => {
    await org(c, async (q) => Orgs.cancelInvite(q, { gameId: (await G.gameFor(q, c.req.param('slug'), who(c), ['owner'])).id }, c.req.param('invite'), me(c)));
    return c.json({ ok: true });
  });

  app.delete('/organiser/games/:slug/members/:organiserId', async (c) => {
    await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      await G.removeMember(q, game, c.req.param('organiserId'));
      await act(q, me(c), 'unshare', { game }, await A.emailOf(q, c.req.param('organiserId')));
    });
    return c.json({ ok: true });
  });

  app.put('/organiser/games/:slug/members', async (c) => {
    const b = await body(c);
    const role = text(b.role) as A.Role;
    if (!A.ROLES.includes(role)) throw new G.ApiError(400, `Role must be one of ${A.ROLES.join(', ')}.`);
    await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      await G.setMember(q, game, text(b.email), role);
      await act(q, me(c), 'share', { game }, `${text(b.email).trim()} the role ${Orgs.ROLE_NAME[role]}`);
    });
    return c.json({ ok: true });
  });

  app.get('/organiser/games/:slug/sync', async (c) => {
    const n = (k: string) => {
      const v = Number(c.req.query(k) ?? 0);
      return Number.isSafeInteger(v) && v > 0 ? v : 0;
    };
    return c.json(await org(c, async (q) => O.orgSync(q, await G.gameFor(q, c.req.param('slug'), who(c), O.ANY), { after: n('after'), version: n('version'), savedAt: c.req.query('savedAt'), stateAt: c.req.query('stateAt') }, me(c).id)));
  });

  // Change notices for this game, while the page is open. The device syncs on
  // each one; it reconnects by itself (EventSource), so streams end after a
  // while and the session is checked again.
  app.get('/organiser/games/:slug/stream', async (c) => {
    // Checked once, in a short transaction: the stream itself carries no data and holds no connection.
    const game = await org(c, (q) => G.gameFor(q, c.req.param('slug'), who(c), O.ANY));
    return streamSSE(c, async (stream) => {
      let wake: () => void = () => {};
      let pending = false;
      const stop = L.listen(game.id, () => {
        pending = true;
        wake();
      });
      if (!stop) {
        await stream.writeSSE({ event: 'busy', data: '', retry: 60_000 });
        return;
      }
      stream.onAbort(() => {
        stop();
        wake();
      });
      const until = Date.now() + STREAM_MAX_MS;
      try {
        await stream.writeSSE({ event: 'hello', data: '', retry: 3000 });
        while (!stream.aborted && Date.now() < until) {
          // Wait for a change or the next keep-alive, whichever is first
          // (unless one came in while the last notice was being written).
          if (!pending) await new Promise<void>((res) => {
            const t = setTimeout(res, STREAM_PING_MS);
            wake = () => {
              clearTimeout(t);
              res();
            };
          });
          if (stream.aborted) break;
          if (pending) {
            pending = false;
            await stream.writeSSE({ event: 'change', data: '' });
          } else {
            await stream.write(': ping\n\n'); // keeps proxies from closing a quiet stream
          }
        }
      } finally {
        stop();
      }
    });
  });

  app.put('/organiser/games/:slug/state', async (c) => {
    const b = await body(c);
    return c.json(await org(c, async (q) => O.putState(q, await G.gameFor(q, c.req.param('slug'), who(c), O.ANY), b)));
  });

  app.put('/organiser/games/:slug/stops/:stopId/gps', async (c) => {
    const b = await body(c);
    return c.json(await org(c, async (q) => O.setStopGps(q, await G.gameFor(q, c.req.param('slug'), who(c), O.LOCATE), c.req.param('stopId'), b.gps ?? null)));
  });

  app.delete('/organiser/games/:slug/teams/:teamId', async (c) => {
    return c.json(await org(c, async (q) => O.removeTeam(q, await G.gameFor(q, c.req.param('slug'), who(c), O.RUN), c.req.param('teamId'))));
  });

  app.put('/organiser/games/:slug/teams', async (c) => {
    const b = await body(c);
    return c.json(await org(c, async (q) => O.putTeams(q, await G.gameFor(q, c.req.param('slug'), who(c), O.RUN), b.teams)));
  });

  app.post('/organiser/games/:slug/events', async (c) => {
    const b = await body(c);
    return c.json(await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), O.RUN);
      return O.orgEvents(q, game, b.events, me(c).name || me(c).email, b.sentAt, b.device, (kind) => act(q, me(c), kind, { game }));
    }));
  });

  app.put('/organiser/games/:slug/location', async (c) => {
    const b = await body(c);
    await org(c, async (q) => allowWhere(q, await G.gameFor(q, c.req.param('slug'), who(c), EDIT), me(c), b.reason === null ? null : text(b.reason, 300)));
    return c.json({ ok: true });
  });

  app.post('/organiser/games/:slug/players/:playerId/revoke', async (c) => {
    const changed = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), O.RUN);
      return q.query('update players set token_hash = null where game_id = $1 and id = $2 returning id', [game.id, c.req.param('playerId')]);
    });
    if (!changed.rows.length) throw new G.ApiError(404, 'No such player.');
    return c.json({ ok: true });
  });

  app.post('/organiser/games/:slug/players/:playerId/remove', async (c) => {
    return c.json(await org(c, async (q) => P.removePlayer(q, (await G.gameFor(q, c.req.param('slug'), who(c), O.RUN)).id, c.req.param('playerId'))));
  });

  app.get('/organiser/games/:slug/reports', async (c) => c.json({ reports: await org(c, async (q) => listReports(q, (await G.gameFor(q, c.req.param('slug'), who(c), O.RUN)).id)) }));

  app.post('/organiser/games/:slug/reports/:id/done', async (c) => {
    await org(c, async (q) => reportDone(q, (await G.gameFor(q, c.req.param('slug'), who(c), O.RUN)).id, Number(c.req.param('id')), me(c).name || me(c).email));
    return c.json({ ok: true });
  });

  app.post('/organiser/games/:slug/players/:playerId/move', async (c) => {
    const b = await body(c);
    return c.json(await org(c, async (q) => P.movePlayer(q, (await G.gameFor(q, c.req.param('slug'), who(c), O.RUN)).id, c.req.param('playerId'), b.teamId)));
  });

  app.post('/organiser/games/:slug/copy-as-demo', async (c) => {
    const b = await body(c);
    const out = await org(c, async (q) => {
      const game = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
      const made = await O.copyAsDemo(q, game, me(c).id, text(b.slug, 64));
      await act(q, me(c), 'game_new', { game: made }, `a demo copy of ${game.title}`);
      return made;
    });
    return c.json(out, 201);
  });

  app.post('/organiser/games/:slug/reset-live', async (c) => {
    const b = (c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json') ? await body(c) : {};
    const out = await org(c, async (q) => {
      // Clearing without keeping results is the owner's call. Starting the next run after the
      // hunt has ended keeps the results, so any Games Master on the game may do it.
      const noted = (game: { id: string }) => note(q, game.id, 'new_run', { by: me(c).name || me(c).email, device: cleanDevice(b.device) });
      if (b.results === undefined) {
        const own = await G.gameFor(q, c.req.param('slug'), who(c), ['owner']);
        await noted(own);
        await act(q, me(c), 'run_clear', { game: own });
        return O.resetLive(q, own, undefined, b.clearedAt);
      }
      const game = await G.gameFor(q, c.req.param('slug'), who(c), O.RUN);
      if (game.role !== 'owner' && !(await O.liveEnded(q, game))) throw new G.ApiError(403, 'End the hunt first, or ask the game’s owner.');
      await noted(game);
      await act(q, me(c), 'run_new', { game });
      return O.resetLive(q, game, b.results, b.clearedAt);
    });
    return c.json(out);
  });

  app.get('/organiser/games/:slug/log', async (c) => {
    return c.json(await org(c, async (q) => runLog(q, (await G.gameFor(q, c.req.param('slug'), who(c), O.RUN)).id)));
  });

  app.get('/organiser/games/:slug/runs', async (c) => {
    return c.json(await org(c, async (q) => O.pastRuns(q, await G.gameFor(q, c.req.param('slug'), who(c), O.RUN))));
  });

  app.post('/organiser/games/:slug/clear-test', async (c) => {
    return c.json(await org(c, async (q) => O.clearTest(q, await G.gameFor(q, c.req.param('slug'), who(c), O.RUN))));
  });

  app.post('/organiser/import', async (c) => {
    const b = await body(c);
    const created = await org(c, async (q) => {
      const g = await O.importGame(q, me(c).id, text(b.slug, 64), b.game, b.demo === true, c.get('org'));
      await act(q, me(c), 'game_new', { game: g }, 'moved from a device');
      return g;
    });
    return c.json(created, 201);
  });

  return app;
}

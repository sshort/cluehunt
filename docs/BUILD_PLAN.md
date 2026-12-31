# Cluehunt build plan

Status: **plan** (written 2026-12-02). Replaces `docs/DEPLOYMENT_PLAN.md`; its content is in
Phase 1 (static deploy), Phase 2 (backend services) and Phase 7 (wedding-week rules).

Sources: `treasure-hunt-design/HANDOFF.md` (design, architecture, tech stack), `README.md`
(what the working model does), `sedgeford_hunt.md` (clues; now `cluehunt-hunts/sedgeford/sources/`).

## Overview

| Phase | What | Depends on | Outcome |
|---|---|---|---|
| 0 | Working model | — | Done: every screen, engine, localStorage stand-in |
| 1 | Static deploy (Hetzner / Coolify) | domain decision | Real-phone testing at the venue |
| 2 | Backend foundation | 1 | Postgres + API + auth, engine on the server |
| 3 | Builder on the backend | 2 | Organisers author and publish a shared hunt |
| 4 | Play on the backend | 2 | Server-validated play, offline outbox |
| 5 | Live Games Master | 4 | Realtime console, overrides, dry runs |
| 6 | Venue content and on-site work | 1 (start early) | Final clues, GPS, printed tags |
| 7 | Hardening, rehearsal, event | 3–6 | Load-tested, backed-up, frozen |
| 8 | Printable pack and tabletop games | 1, 3 (0 for local prints) | Print-and-play hunts from the Builder |
| 9 | New mini-games, first wave | 0, 3 | More link puzzles, checked by the engine |

Order: Phase 1 can ship now. Phase 2 comes before 3–5; 3 and 4 can run in parallel; 5 needs 4.
Start Phase 6 early: GPS capture and tag printing depend on venue visits, and printing
depends on the domain. Phases 8 and 9 can start after Phase 3 and run alongside 4–7; a
tabletop game can be printed from this device even earlier, as the bundled example shows.

### Completion pass (from 2026-12-03)

The first-wave mini-games are built; hardware and location experiments continue separately. The
focus is finishing the four apps people actually use. Done items are ticked; the rest is the
working order.

**Landing page**
- [x] Real landing page at `/`: guests continue or join, organisers sign in and reach the
  Builder, Games Master and crew setup. No per-screen index, no sample walkthrough (PR #25).

**Player**
- [x] Coming back never loses progress: *Welcome back* on the join link, the rejoin code
  (team code or `SOLO-…`) on the clue screen, *Carry on with your code* on a new phone or
  browser, and Leave / *Join as someone else* wait for unsent updates.
- [x] Answers off the phone (sealed copy) and server-side phase checks (Phase 4).
- [x] Hot or cold: *Demo controls* hidden in published hunts (pings were already stored on
  the server as `ping` events).

- [x] Sounds and haptic clicks (2026-12-04, from `cluehunt_todo.txt`). `src/shared/feedback.ts`:
  sounds made with Web Audio (no files), clicks via `navigator.vibrate` on Android and the
  Safari 18+ switch-control Taptic tick on iPhone. Dial and wheel notches tick, the safe dial's
  right number catches with a heavier click, switches flip, jigsaw tiles pick and swap, sequence
  panes play notes, the marble rolls and bumps, the hold button hums as it fills, the cryptex
  wheels tick; solved, wrong and scan results chime or buzz. A button on each challenge cycles
  **Sound on → Vibrate only → Silent** (remembered on the phone). Still to judge on real phones:
  volume and how the iPhone clicks feel.
- [x] Marble run rolls like a marble (2026-12-04): a shaded 3D ball whose surface turns as it
  rolls, with a contact shadow; it sets off gently, picks up speed, hits the wall with a small
  squash and bounce, and the board tilts a few degrees toward the roll (not with reduced
  motion). Moved per frame without re-rendering the board, so it no longer jumps on phones.
  Every mini-game now ends with a fanfare (trill, rising run, held chord); the cryptex gets a
  grander one.
**Builder**
- [x] `/build/<slug>` and `/gm/<slug>` URLs (old links redirect; page names can't be slugs),
  and **New game → On the hunt server** (Phase 3 leftovers).
- [x] Crew-only view: on a server game, crew get the Setup plan, Route walk, Setup walk and
  Rehearsal only (other Builder and Games Master pages redirect to the Setup plan). Import
  and Publish show only for owners and editors.
- [x] Picture upload for the site plan and jigsaw pictures (Phase 3): shrunk on the device,
  stored in Postgres (`media`), served immutable from `/api/media/:id`, precached by phones.
  `POST /api/organiser/games/:slug/web-picture {url}` (editors) fetches a web picture the Builder can't
  read itself (no CORS header) for it to store as media: https only, every resolved address public
  (checked at connect time, on each redirect), at most 4 redirects, 15 MB, 15 s, JPEG/PNG/WebP/GIF only.
- [ ] Print studio (Phase 8).

**Venue as data** (from `cluehunt_todo.txt`: the code mustn't know about any venue)
- [x] Stop zones are free text per hunt (suggested from the hunt's other stops), not a fixed
  list; new stops take the previous stop's zone. The drawn Sedgeford plan moved from the map
  component into the sample hunt's data (an SVG picture in `sitePlan`); games with no plan
  show a blank grid. Placeholders no longer use the sample's codes. The bundled sample
  itself (`seed.ts`) is data and stays.
- [x] No venue in app code (2026-12-04). `src/shared/seed.ts` is gone: the Sedgeford hunt is
  `hunts/sedgeford.hunt.json`, an ordinary hunt file, and the app ships no built-in game. A
  device's first run makes a blank *New hunt*, not the sample; **New game** offers Blank, a
  copy, or **A hunt file** (the Sedgeford option and *Reset to sample* are gone). Default GM
  messages, placeholders and help text no longer mention rooms, bars, speeches or weddings
  (now shared standard presets in `messages.ts`); the Settings field *Couple* is now *Hosts*
  (stored as `couple`). Tests build their game from the same file plus made-up teams
  (`test/fixtures/sedgeford.ts`). The CLI's `seed-sample` became
  `import <hunt-file> <slug> [owner-email] [--publish] [--demo]`; the API image carries `hunts/`.
- [x] The hunt file carries the hunt design (format version 2; version 1 still imports): hunt (incl.
  site plan, phases, messages, features, challenges), setup plan **with photos**, kit list,
  and every uploaded picture inside the file (`media`: `/api/media/…` → data URL).
  No teams, players, scheduled announcements, progress or rehearsal.
  On import the server stores carried pictures as the new game's uploads (`importDeviceGame`),
  so hunts keep referring to `/api/media/…`. A picture that couldn't be fetched stays a link,
  with a warning. Importing into an existing game still replaces the draft (and optionally
  setup and kit) but not its teams.
- [x] Hunt files never carry live data (2026-12-04, follow-up to the v2 package): no teams of
  any kind (the first v2 export let a player's own SOLO-… team through), players, events,
  scheduled announcements, or setup and packing progress (setup goes out *Not placed*, kit
  unpacked). Importing an older file leaves the same things behind, with a warning.
- [x] Example hunts on the server (2026-12-04): `GET /api/organiser/examples` lists `hunts/`
  (from the API image) and **New game → An example hunt** starts a game from one.
- [x] Opening a server game twice at once (a page effect running twice) no longer leaves a
  stray `<slug>-2` device copy that synced against a game that doesn't exist.
- [x] Duplicate players (2026-12-04; two "Steve"s from one phone in the live Sedgeford hunt).
  Every **Play solo** makes a new player and SOLO team, and a phone only remembers its player in
  that browser's storage, so Safari vs the home-screen app, a private tab or cleared data made a
  second one. Now: a solo join with a name already playing solo is asked **"Are you the Steve
  already playing?"**. **Yes** carries on with the SOLO code; **No, I'm a different Steve**
  joins anyway (`newPlayer`). The Games Master's leaderboard marks such teams **Possible
  duplicate**, and **Players → Remove** takes one out
  (`POST …/players/:playerId/remove`). The phone goes back to the join screen on its next sync;
  an emptied solo team goes with its events; a real team keeps its progress. Phones and
  organiser devices drop removed teams and their events when they sync.
- ~~Venue map: add locations as pin drops on the site plan~~ — dropped (2026-12-04): the Builder's
  Venue map pins are enough.

**Games Master**
- [x] Server games only (2026-12-04). `/gm` and `/build` start from **Your games** on the hunt
  server (Run / Edit / + New game); the device-only and practice copies are gone from the
  organiser apps, and new games are created on the server. Phones play only the server's copy
  of a game: a sample a phone once made for itself with the same link moves aside, which was
  why a phone showed made-up teams and never reached the console. The example hunt
  (`seed-sample`, *New game → Sedgeford example*) has no teams or progress; `seed-sample
  --demo` keeps the made-up ones for demos and tests. The console dropped *Simulate sample
  teams* (simulated teams to come back later as a deliberate feature) and gained a
  **Before / After** strip (no hunt editing: the Builder is its own app): teams & codes, setup plan & kit, setup walk, rehearsal, test
  mode, pack-up list, clear live teams & progress, switch game; and a *Not published yet*
  warning.
- [ ] Simulated teams for a rehearsal or demo, kept out of live play.
- [x] Rehearsal and Setup walk stay in the Games Master (2026-12-04): phone-sized pages under
  its header and tabs; on a laptop a QR code beside them opens the same page on a phone.
- [x] QR scanning on iPhone (2026-12-04). The in-app scanner missed codes the phone's own
  camera read: Safari has no BarcodeDetector, so jsQR ran on frames shrunk to 480 px, and
  iPhones open the camera at 640×480 unless asked. Now the camera asks for 1080p with
  continuous focus; jsQR reads the middle of the frame at full resolution, then the whole frame
  at up to 1280 px; the native detector is used only where it lists QR support (some Androids
  have the API without the model). Checked with a fake camera feed in Chromium: a code 123 px
  across a 720p frame went from never found to found in ~150 ms. Confirmed working on an iPhone.
- [x] Camera permission once (2026-12-04). The join page asks for the camera up front (with the
  iPhone tip: **aA → Website Settings → Camera → Allow**); scanners start by themselves once
  it's allowed; one shared camera stays open a minute after the last scanner closes, so moving
  between screens doesn't open it again. Closed at once when the page is hidden or left.
- [x] Three apps with separate jobs (2026-12-04). The **Builder** writes the hunt (owners and
  editors only). The **Games Master** has its own tabs: Console, Teams (codes, waves, joined players), Setup (setup plan, setup walk,
  kit), Rehearsal, Test mode, Pack up (collect items route by route, clear live teams), Switch
  game, and no links into the Builder. The crew role is now the **Setup** role (still stored as
  `crew`; `grant <slug> <email> setup`): only the Setup and Pack up tabs, and it may pack the kit.
  Every organiser page names its game; `/setup/walk`, `/test/rehearsal`, `/build/:slug/setup`
  and `/gm/:slug/dry-run` redirect. The landing page offers Builder and Games Master only.
- [x] Demo data kept apart from real play (2026-12-03). Games carry a `demo` flag
  (migration 006): `seed-sample` and a moved Sedgeford sample make demo games, shown everywhere
  as **DEMO GAME** with a note that the teams are made up. A real game that still holds the
  sample's made-up teams says so on the console, with two owner actions: **Keep them as a demo
  game** (`copy-as-demo`: a separate game, progress and all, with fresh `DEMO-…` team codes)
  and **Clear them from this game** (`reset-live`: every live team, player and event goes;
  other organiser devices drop theirs via `liveEpoch`). The console also gained **From the
  phones** (joins and players' messages, with Reply) and players' names on team rows, and
  players can message the Games Master before their team starts.
  *Production:* the live `sedgeford` predates the flag, so its console shows the warning:
  keep the demo, then clear.
- [x] Never show a device copy as if it were the live game (2026-12-03, found when a phone's
  join didn't appear: the console was the laptop's own sample, which looks identical).
  Signed out, `/build/<slug>` and `/gm/<slug>` show a sign-in card that opens the server
  game; the practice copy is a separate, named choice. Headers carry **Hunt server · synced
  hh:mm** or **This device only**, with a warning strip on device-only games.
- [x] Realtime push for organiser devices (Phase 5): `GET /api/organiser/games/:slug/stream`
  (SSE) says when the game changed and the device syncs at once (~0.3 s); polling drops to a
  30 s backstop, or 5 s with no stream. Phones still poll every 4 s.
- [x] Dry runs on a server game: testers' phones join a test team with its code (join or
  *Carry on*) and play in the test session only. They sync and record test events, the server
  checks them with phase times ignored (as the phone does), and live phones and the live
  console never see them. The Dry run page's report reads the synced test events. Test team
  codes are long and random (`TEST-A-XXXX-XXXX`), as new live codes must be; older short
  test codes can't be joined. *Clear test data* removes testers and signs their phones out.
- [x] Phase status: the console's Phases panel shows each phase's state and how many teams
  wait at a closed phase's stop, from synced server data. (Seen with no team waiting; the
  count's logic is unchanged from the working model.)

## Decisions to make first

1. **Domain.** Proposal: `hunt.shortcentral.com` (Selecta is `selecta.shortcentral.com`).
   Use its own subdomain, not a path under Selecta, so the service worker and storage stay
   separate. **This address is printed on every QR code and written to every NFC tag
   (`https://<domain>/t/<CODE>`), so settle it before printing anything.**
2. **Branch.** Default branch is `main`; current work is on `feat/working-model`. Publish
   `:production` from `main` only. Optionally publish `:staging` from `feat/*` with
   `workflow_dispatch`.
3. **GHCR package visibility.** Private, like Selecta (reuse the GHCR credentials Coolify
   already has), or public (no credentials needed). Once Phase 4 removes answers from the
   bundle, either is safe; until then the image contains the sample answers.
4. **Offline answer checking** (needed by Phase 4): **decided: salted hash on the phone**, as
   HANDOFF "Answers offline" recommends. Built 2026-12-03 (`src/shared/seal.ts`).
5. **Realtime transport** (needed by Phase 5): SSE (simpler, works through Caddy and
   Cloudflare as-is) or WebSocket. **Decided 2026-12-03: SSE**, as change notices only (no
   data): the device then uses its usual sync, so permissions stay in one place. One API
   process, so notices go through an in-process list (`server/live.ts`); several processes
   would need Postgres `LISTEN/NOTIFY`. Streams send a keep-alive every 25 s (Cloudflare
   closes idle ones at 100 s) and end after 15 min so the session is checked again; the
   browser reconnects by itself. At most 500 streams; past that, devices poll. Checked
   through the production Caddyfile: notices arrive in ~30 ms, compressed or not.

---

## Phase 0: Working model (done)

- One React + Vite TypeScript app with every screen from the handoff: play (`/play/*`, `/t/:code`),
  Builder (`/build/*`), Games Master (`/gm`, `/gm/dry-run`), tools (`/test/rehearsal`, `/setup/walk`).
- `src/shared/engine.ts`: pure game logic deriving team state from events. Already the
  intended server boundary.
- `src/shared/challenges.ts`: link challenges generated from the stop code and verified by
  replaying moves.
- Phases (time-based activation), GPS route walk, import/export, offline service worker.
- `src/shared/store.ts`: localStorage + `storage` events standing in for the API and realtime.

Limitation: every browser has its own copy of the data, and answers live in the client bundle.

---

## Phase 1: Static deploy (Hetzner / Coolify, alongside Selecta)

Status (2026-12-02): **deployed** at https://hunt.shortcentral.com.
- Coolify project "Cluehunt", service `cluehunt` (uuid `at1peruhweir70lpdfxj0guy`), with
  `CLUEHUNT_IMAGE_TAG=production` and `DATABASE_URL` set. Coolify is at
  `https://deploy.shortcentral.com` (its API is reachable from GitHub Actions without
  Cloudflare Access).
- Cloudflare DNS: `hunt` proxied to the server. Let's Encrypt via Coolify's Traefik.
- GitHub: secrets `COOLIFY_API_BASE_URL`, `COOLIFY_API_TOKEN` and `COOLIFY_SERVICE_UUID`,
  plus the variable `GHCR_DEPLOY_READY=true`. **Every merge to `main` tests, publishes
  and deploys.**
- The checks in 1.6 passed through Cloudflare. Known quirk: Cloudflare's zone Browser Cache
  TTL rewrites `/sw.js` to `max-age=14400`. It's harmless, because Cloudflare revalidates
  with the server on every request and browsers bypass the HTTP cache when checking for a
  service-worker update. To make it exact, add a cache rule for `hunt.shortcentral.com`
  with "Browser TTL: respect origin".
- Still to do: 1.6 on real phones at the venue (camera, GPS, NFC, offline, install).
- First-deploy gotcha: a resolver that looked the name up before the DNS record existed
  (e.g. the home router) keeps answering "doesn't exist" for up to 30 minutes, the
  negative-cache time in Cloudflare's SOA record.

Goal: the current app on the same Hetzner server and Coolify instance as Selecta, using
Selecta's deployment pattern, for **testing on real phones at the venue** (camera scanning,
NFC links, GPS, offline). Not for the live event: phones don't share state yet.

### The pattern we're copying (from `~/dev/selecta`)

| Selecta file | What it does | Cluehunt equivalent |
|---|---|---|
| `Dockerfile` (multi-stage, `node:24-bookworm-slim`) | Builds the app image | `Dockerfile`: Node build stage, then Caddy serving `dist/` |
| `.github/workflows/publish-image.yml` | On push to `master`: build, push to `ghcr.io/sshort/selecta-*:production` and `:sha-<sha>`, then deploy if `vars.GHCR_DEPLOY_READY == 'true'` | `.github/workflows/publish-image.yml`, triggered by `main` |
| `.github/scripts/deploy-coolify-service.sh` | Calls the Coolify API: optional image-tag override, then **stop and start** (works around a Coolify 4.0.0 bug where restart cleans up layers during the pull), then polls a health URL. Supports Cloudflare Access headers. | Copy it, renaming `SELECTA_IMAGE_TAG` to `CLUEHUNT_IMAGE_TAG` and `SELECTA_HEALTH_URL` to `CLUEHUNT_HEALTH_URL` |
| `compose.production.yaml` | Coolify Docker Compose resource: image from GHCR, `pull_policy: always`, `mem_limit`, external `coolify` network, `expose` (no published ports) | `compose.production.yaml` with one `web` service |
| Coolify secrets | `COOLIFY_API_BASE_URL`, `COOLIFY_API_TOKEN`, `COOLIFY_SERVICE_UUID` (and optionally `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`) | Same names; the base URL and token can be reused, but the service UUID is new |

### 1.1 Files to add to the repo

**`Dockerfile`**
```dockerfile
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build            # tsc -p . && vite build → dist/ (includes public/sw.js)

FROM caddy:2-alpine AS runtime
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1/healthz || exit 1
```

**`docker/Caddyfile`**: plain HTTP on :80. Coolify's Traefik terminates TLS.
```caddyfile
:80 {
	root * /srv
	encode zstd gzip

	respond /healthz 200
	# Setup signal check (src/shared/offline.ts): tiny and never cached
	@ping path /__ping
	header @ping Cache-Control "no-store"
	respond @ping 204

	# Service worker and app shell must revalidate, or phones keep old versions
	@fresh path /sw.js / /index.html
	header @fresh Cache-Control "no-cache"
	# Hashed build assets never change
	header /assets/* Cache-Control "public, max-age=31536000, immutable"

	# Single-page app: /t/<CODE>, /play/*, /build/* … all serve index.html
	try_files {path} /index.html
	header /index.html Cache-Control "no-cache"
	file_server
}
```
(Check that SPA-fallback responses get `no-cache`. If not, add a `handle` block for
non-asset paths.)

**`.dockerignore`**: `node_modules`, `dist`, `.git`, `*.zip`, `treasure-hunt-design/`.

**`compose.production.yaml`**
```yaml
# Coolify Docker Compose resource. GitHub Actions builds and publishes the image.
services:
  web:
    image: ghcr.io/sshort/cluehunt-web:${CLUEHUNT_IMAGE_TAG:-production}
    pull_policy: always
    mem_limit: 64m
    networks: [coolify]
    expose:
      - "80"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1/healthz"]
      interval: 30s
      timeout: 5s
    restart: unless-stopped
networks:
  coolify:
    external: true
```

**`.github/workflows/publish-image.yml`**: copy Selecta's, then:
- trigger on `push: branches: [main]` and `workflow_dispatch`
- one build step with no `target`/build-args (or `target: runtime`), tags
  `ghcr.io/sshort/cluehunt-web:production` and `:sha-${{ github.sha }}`
- cache scope `cluehunt-web`, concurrency group `cluehunt-production-image`
- a `npm ci && npm test` job before publishing (the engine tests take under a second)
- deploy step unchanged: `if: vars.GHCR_DEPLOY_READY == 'true'`, runs
  `bash .github/scripts/deploy-coolify-service.sh`

**`.github/scripts/deploy-coolify-service.sh`**: copy from Selecta, with the renames above.
Default the health URL to `https://hunt.shortcentral.com/healthz`.

**README**: add a short "Deploy" section pointing to this file.

### 1.2 One-off setup in Coolify (UI)
1. Same project/server as Selecta → **New resource → Docker Compose** → paste
   `compose.production.yaml` (or point it at the repo file).
2. Set the domain on the `web` service: `https://hunt.shortcentral.com` (container port 80).
3. Add GHCR registry credentials if the package is private (reuse Selecta's).
4. Optional env var: `CLUEHUNT_IMAGE_TAG` (defaults to `production`).
5. Copy the **service UUID** for the GitHub secret.

### 1.3 DNS / Cloudflare
- Add an `A`/`CNAME` record for `hunt` pointing to the Hetzner server, set up the same way
  as `selecta`.
- If Cloudflare proxies it, don't let Cloudflare cache `/`, `/index.html` or `/sw.js`
  (Caddy's `no-cache` should be respected; add a cache rule if not).
- **Don't** put Cloudflare Access in front of the public site: guests open tag links without
  logging in. (Access in front of the Coolify API is fine; the script handles it.)

### 1.4 GitHub repo settings (sshort/cluehunt)
- Secrets: `COOLIFY_API_BASE_URL`, `COOLIFY_API_TOKEN`, `COOLIFY_SERVICE_UUID`
  (+ `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` if Selecta uses them).
- Variable: `GHCR_DEPLOY_READY=true`, set only after the first manual deploy works.
- Allow Actions to write packages (`permissions: packages: write` in the workflow).

### 1.5 First deploy
1. Merge `feat/working-model` into `main` (or run the workflow manually from the branch).
2. Wait for the image at `ghcr.io/sshort/cluehunt-web:production`.
3. Deploy once by hand in Coolify, then set `GHCR_DEPLOY_READY=true`.

### 1.6 Verify
- `curl -I https://hunt.shortcentral.com/` → 200 and `cache-control: no-cache`
- `curl -I https://hunt.shortcentral.com/t/KIT-01` → 200 (SPA fallback, not 404)
- `curl -I https://hunt.shortcentral.com/sw.js` → 200, `no-cache`, JavaScript
- `curl -I https://hunt.shortcentral.com/__ping` → 204, `no-store`
- `curl -I https://hunt.shortcentral.com/play.webmanifest` → 200, `application/manifest+json`
  (also `/build.webmanifest`, `/gm.webmanifest`); Chrome DevTools → Application → Manifest
  shows no installability errors on `/play/join`, `/build` and `/gm`
- `curl -I https://hunt.shortcentral.com/assets/<file>.js` → `immutable`
- On a real phone: camera QR scan works (needs HTTPS); GPS prompt on the route walk or hot
  or cold; the home page loads.
- Install: on Android the Player app installs from the Join page's **Install the hunt app**
  button (Chrome's install dialog), and tapping an NFC tag then opens the installed app. On
  an iPhone the Join page shows no install button (players use Safari). Builder and Games
  Master install from their header buttons (Share → Add to Home Screen on iPad).
- Offline: open the site, enable airplane mode, then open `/t/LNK-05` from history or a tag.
  It should load from the cache and the hold-button puzzle should work.
- Selecta still healthy; check memory on the server (`docker stats`).

### 1.7 Rollback
Set `CLUEHUNT_IMAGE_TAG=sha-<previous sha>` in Coolify (or run the deploy script with
`COOLIFY_IMAGE_TAG`), then stop and start the service. Applies to every later phase too.

**Done when:** the site serves on the final domain, deploys on push to `main`, and passes 1.6
on an iPhone and an Android phone at the venue.

---

## Phase 2: Backend foundation

Goal: one shared backend (HANDOFF "Architecture"): Postgres + a TypeScript API, with the
engine running on the server.

### 2.0 How a phone knows which game it's in (do first)

Status (2026-12-02): **client side built** on the localStorage store (`src/shared/slug.ts`,
`src/play/GameRoutes.tsx`). Slugs, `/g/<slug>/…` player URLs, per-tab game choice, the
remembered game, "Which hunt?" (link or team code / starter key), the `/t/<CODE>` redirect and
the Builder's printed URLs all work. Still needing the API: looking a slug, team code or
starter key up across every game (today only this device's games, plus the sample, which any
phone can create), the server's uniqueness check, and `/build/<slug>`, `/gm/<slug>`.

Today every game lives in one browser (`localStorage`), and the player app plays whichever
game is open there. A guest's own phone has no game saved, so on first visit it creates the
Sedgeford sample and joins that. Nothing in the links names a game (`/play/join`,
`/t/<CODE>`). Settle game addressing before anything is printed, because the QR codes and
NFC tags carry these URLs.

- **Every game gets an id and a short, unique slug** (e.g. `sedgeford`), chosen in the
  Builder (Settings, or New game) and checked for uniqueness by the API. The slug stays put
  once the game is published or anything is printed; renaming the title doesn't change it.
- **The game is in every player URL:**
  - `/g/<slug>/join` to join; this is the link behind the QR code on invitations and team
    cards
  - `/g/<slug>/play/…` for the player screens
  - `/g/<slug>/t/<CODE>` behind each printed QR code and NFC tag
- **The phone remembers the game it joined** (and its player id) per game. Plain `/play`
  goes to the game this phone last joined. With no game remembered, it asks for the game
  link or a team code.
- **Stop codes only need to be unique within their game.** The slug in the tag URL picks the
  game, so a guest who taps a tag before joining lands in the right game's Join screen and
  then on that stop.
- **A fallback for typing:** a team code or starter key also identifies its game on the
  server, so a guest typing one at `/play/join` is sent to `/g/<slug>/join`.
- **The Builder prints the game URLs:** the QR designer, tag sheet, NFC writer and setup plan
  all use `/g/<slug>/…`. The join QR in **Builder → Settings → Game link** can be copied,
  shared, printed as a card, or downloaded as PNG/SVG, and **Games Master → Join QR** shows the
  same code at the door for late arrivals.
- **Organiser apps:** the Builder and Games Master choose a game from the organiser's games
  on the server (`/build/<slug>/…`, `/gm/<slug>`). This replaces this device's game list
  (Builder → Games).
- **Existing links:** keep `/t/<CODE>` working as a redirect while there's only one
  published game, for anything printed during the prototype.

### Status (2026-12-02): API foundation built

Done in code (`server/`, see README "API"):
- **Hono API** on Node 24, bundled by esbuild into the `cluehunt-api` image (Dockerfile target
  `api`), with an admin CLI in the same image (`node dist-server/cli.js …`).
- **Schema and migrations**: plain SQL in `server/migrations.ts`, applied in order by the
  `migrate` service under an advisory lock and recorded in `schema_migrations`. After the
  schema, `migrate` also stores any pictures still carried inside hunts (data URLs, from hunt
  files and examples made before pictures were stored on create and save) as the game's
  uploads (`moveInlinePictures`); a no-op once done. Decision:
  plain SQL rather than Drizzle/Kysely. The engine already defines the data shapes (`types.ts`),
  so the hunt is stored as JSON (one draft per game, immutable published versions). Teams,
  players and events are rows, because many phones write them at once. Setup, kit and rehearsal
  are JSON per game until Phase 3.
- **Organiser auth**: email + password (scrypt), server-side sessions (only the token's
  SHA-256 is stored), HttpOnly `Secure` `SameSite=Lax` cookie on `/api`, sign-in throttling.
  Roles per game: owner, editor, games master, crew. There is no public sign-up. The first
  organiser (added with the CLI) becomes a site administrator.
  - Site roles: Administrator or Organiser (`organisers.is_site_admin`). There can be several
    administrators; the last one can't be demoted.
  - Administrators see **Site settings** (`/account/admin`, in the menu under their name), with a
    tab each for Accounts, the Password rule and Messages. On Accounts they list every account,
    add one (email, optional name, role), and change roles.
  - A new account has no usable password and is emailed a one-use, 30-minute setup link. If the
    email can't be sent, the administrator is shown the link to pass on.
  - Administrators also set the password rule: a minimum length (15 by default) plus optional
    lowercase, uppercase, number and symbol requirements (migration `011_password_classes`; all
    off by default). The rule lives in `src/shared/password.ts`: the server enforces it and the
    forms show it as a live checklist. Everyone can change their own password there.
  - Placeholder passwords (CLI `organiser add`, Accounts → Add) skip the rule; their owners set a
    real one through the setup link.
  - Site settings → Messages: the standard Games Master messages and players' help choices every
    game shares (migration `016_site_settings`, `site_settings.messages`; null means the built-in
    lists in `src/shared/messages.ts`, so changes to those still arrive). `GET /api/site/messages`
    is public (phones need the help choices); `PUT` is for site administrators. Clients keep the
    last copy in localStorage (`src/shared/siteMessages.ts`).
  - Access to someone else's game is still given with `cli grant` (or `PUT …/members`, owners
    only). There's no screen for it yet. Forgot-password emails use single-use, 30-minute links sent through Resend.
- **Endpoints**: health; public game by slug, team code / starter key lookup, old-tag lookup
  (all published games only); organiser games, create, draft save (validated like a hunt
  import, with a "changed since you opened it" check), publish, slug change (refused once
  published), members.
- **Infrastructure**: `compose.production.yaml` has `migrate` and `api` (network alias
  `cluehunt-api`, because the `coolify` network is shared). Caddy proxies `/api/*` to it.
  CI publishes `cluehunt-api` alongside `cluehunt-web`; retention covers both.
- Tests: `server/api.test.ts` runs against PGlite. The images and CLI were also checked
  against a local Postgres 18.

**Live (2026-12-02):** compose updated through the Coolify API, `migrate` and `api` healthy,
organiser added and the sample seeded. Note: GitHub didn't start the publish run for the
PR #9 merge commit; it was started by hand (`gh workflow run publish-image.yml --ref main`).
If a merge shows no run within a few minutes, do the same.

### Status (2026-12-02): phones play from the server

Done in code (`server/play.ts`, `src/shared/api.ts`, `store.ts`, `GameRoutes.tsx`):
- **Play endpoints** (README "API"): load a published game, poll for what's new since a
  `seq` cursor, join (team code or solo; starter key checked), and send the phone's own player
  events with a player token (SHA-256 stored). Events keep the phone's id, so a retry stores
  them once. Phones may only send player kinds for their own team. Joins are limited per
  address (300 per 15 minutes, since a wedding shares the venue Wi-Fi). Migration
  `002_play_sync`.
- **Phones:** a player link for a game that isn't on the phone loads it from the server
  ("Loading the hunt…") and marks it as a server game. Joining goes through the server. The
  phone's own events go to an outbox in `localStorage` and are sent at once, or when signal
  returns; every 4 seconds (while the page is visible) the phone fetches what's new from
  everyone else. The no-signal banner counts updates waiting to send. A newer published
  version replaces the phone's copy of the hunt.
- **Fresh phones:** a phone's first visit made a local Sedgeford sample for the Builder (since
  2026-12-04 a blank game instead).
  It's now marked as one, and a player link prefers the server's copy (the local one moves
  aside to `sedgeford-2`). Phones that played a local sample before this keep it: clear the
  site's data, or delete it in Builder → Games, to switch to the server's.
- **"Which hunt?"** and old `/t/<CODE>` links fall back to `/api/lookup` and `/api/tags`.
- **Without the API** (offline on first visit, or `npm run dev` with no `dev:api`), the
  sample is made locally as before. Any other unknown link says it can't find the hunt, or
  that there's no signal.
- Checked with a local Postgres and four fresh browser profiles. Two phones joined one team
  (by link, and by typing the team code at `/play/join`) and each saw the other's progress. A
  tag tapped on a fresh phone opened that game's Join screen and then the stop. An old
  `/t/DRW-03` link found its game. Events recorded offline were sent when the phone came back
  online.

Still to do in Phase 2:
- **Engine on the server:** player commands checked by the server rather than trusted from
  the phone (overlaps Phase 4, which also takes answers out of what the phone loads).
- The Builder and Games Master on the server are Phases 3 and 5. Until then, the Games
  Master's console shows only its own device's games, so server players don't appear there.

**Turning it on in Coolify (done 2026-12-02; for reference):**
1. Service `cluehunt` → edit the compose file: paste the new `compose.production.yaml`. Keep
   the domain on `web` only; `api` and `migrate` get none. `DATABASE_URL` is already set.
   `CLUEHUNT_PUBLIC_URL` defaults to `https://hunt.shortcentral.com`.
2. Deploy. `migrate` runs and exits 0, then `api` starts. Check
   `curl https://hunt.shortcentral.com/api/health` → `{"status":"ok","db":"ok"}`. Before
   this step, `/api/*` returns 502 and the rest of the site is unaffected.
3. In the `api` container's terminal (Coolify → service → Terminal), add yourself and,
   optionally, load an example hunt file (the image carries `hunts/`, which holds only the two
   desk hunts since 2026-12-14; other hunts are in the sibling `cluehunt-hunts` repo, so start
   those from the Builder with **New game → A hunt file**):
   ```sh
   node dist-server/cli.js organiser add you@example.com "Your Name"   # emails a password setup link
   node dist-server/cli.js import hunts/desk-general-knowledge.hunt.json desk you@example.com --publish
   ```
   Then `curl https://hunt.shortcentral.com/api/games/desk` returns the example game.
4. If `/api/*` stays 502 while `api` is healthy, Coolify dropped the network alias: set
   `CLUEHUNT_API_UPSTREAM=<api container name>:3000` on `web`, or restore the alias.

Rollback: as 1.7. `CLUEHUNT_IMAGE_TAG` pins both images to the same `sha-…`. Migrations only
add, so an older API runs on a newer schema.

**Password delivery setup:** Before deploying the password self-service image, set
`RESEND_API_KEY` and a verified `MAIL_FROM` in the Cluehunt Coolify Compose environment.
The API service passes both to Resend. `CLUEHUNT_PUBLIC_URL` supplies the HTTPS origin for
reset links. The API image requires both delivery values at Compose interpolation time;
restore the previous image tag if delivery configuration or rollout fails. Password minimum
is stored in `auth_settings` and edited in Account security, not an environment variable.

**Auth rollback note:** the hardened player API requires a bearer token for sync and requires
code/challenge evidence on progress events. Roll back the web and API images together using
the same `CLUEHUNT_IMAGE_TAG`; an old web image cannot submit compatible events to the new API.
New Games Master team codes are 12 characters after normalization. Rotate any previously issued
short live team codes in Games Master and reprint their cards before relying on them as invitations.

### 2.1 Infrastructure (same server, same compose file)
- **Postgres:** database `cluehunt`, login `cluehunt` and schema `cluehunt` on the shared
  PostgreSQL 18 server Selecta uses (container `shared-postgres-o11i79grjalfk9232ae56ng1` on
  the `coolify` network). **Created 2026-12-02**:
  - The login owns the database and the schema; `search_path` is `cluehunt`. Nobody else may
    connect, and the `public` schema is closed to `PUBLIC`.
  - The URL is in `/root/cluehunt/database.env` on the server (mode 600). It goes into
    Coolify as `DATABASE_URL`, never into Git.
  - The `cluehunt` login can't read any table in another database. As with every login on
    this server, it can still *connect* to the other databases and see table names, because
    they allow `PUBLIC` to connect (the Postgres default). Optional hardening: `REVOKE
    CONNECT ON DATABASE <db> FROM PUBLIC` on each database, once each app's own login is
    confirmed to own its database.
- **Services in `compose.production.yaml`**, following Selecta:
  - `migrate`: one-off, `restart: "no"`; `api` depends on it completing
  - `api`: Node + TypeScript (Hono or Fastify), HTTP + realtime, ~256m, health endpoint
  - `web`: unchanged, except Caddy proxies `/api/*` and `/ws` (or `/api/stream`) to `api`,
    so everything stays same-origin (simpler service worker and cookies)
- CI: build and publish a `cluehunt-api` image alongside `cluehunt-web`; run migrations
  through the `migrate` service on deploy.
- **Backups:** include the `cluehunt` database in the server's Postgres backups.

### 2.2 Code
- Repo layout: keep one package, or split into `web/`, `api/`, `shared/` workspaces. The
  shared types and engine must be importable by both.
- Schema and migrations (Drizzle, or Kysely + a migration tool) for the HANDOFF data model:
  Hunt, HuntVersion, Phase, Stop, Trigger, Challenge, Asset, Zone/Map, Player, Team, Session
  (live | test), Event, Ping, SetupItem, CrewRoute, KitItem.
- Move `engine.ts` and `challenges.ts` to the server unchanged; API commands call them and
  persist events.
- **Organiser auth:** email/password or magic link via a standard library; roles owner,
  editor, games master, crew.
- Replace `store.ts` with an API client exposing the same interface, so screens change little.
- Seed command that loads the Sedgeford hunt (`seed.ts`) into a dev database.

**Done when:**
- the API runs next to `web` in Coolify, and migrations apply on deploy
- an organiser can log in
- engine tests pass against the server
- two phones that have never seen the site join the same game from its `/g/<slug>/join`
  link, and tapping a `/g/<slug>/t/<CODE>` tag on a fresh phone opens that game's stop

---

## Phase 3: Builder on the backend

- Drafts stored on the server; **Publish** creates an immutable HuntVersion; live play uses
  the latest published version.
- Import/export (`io.ts`) against the API: hunt JSON (validated) and stops CSV.
- **Media upload** to a server disk volume (or S3-compatible bucket): venue site-plan image
  (replacing the drawn SVG stand-in), jigsaw pictures, print files. Compress to ~100–200 KB.
- QR designer and QR & NFC tag sheet use the final domain.
- Setup plan, setup walk and GPS route walk write readings, photos and status to the server,
  so they're visible on every device. Crew role sees setup mode only.
- Edits by two organisers: last-write-wins per stop, or a simple "draft changed" warning.

**Done when:** a hunt built on one laptop can be published, opened on another device, and its
setup items completed from a phone at the venue.

### Status (2026-12-02): Builder, Games Master and crew on the server

Done in code (`server/organiser.ts`, `store.ts` "server games on organiser devices",
`components/CloudStatus.tsx`, Builder → Games):
- **Sign in** in Builder → Games ("On the hunt server"): lists your server games with your
  role. **Open on this device** loads one and makes it the device's open game. Builder, Games
  Master, setup plan, setup walk, route walk and rehearsal then work on it unchanged.
  **Move to server** sends one of the device's games (draft, versions, teams, events, setup)
  to the server and keeps working on it there.
- **Sync:** the device keeps a copy. The store compares each change with the previous state and
  notes what changed: the draft, stop locations only (setup and route walks), setup, kit and
  rehearsal items by id, notes, scheduled announcements, teams and events. It sends them 0.8 s
  after the last change, and every 5 s fetches what others changed. Large parts (draft,
  published hunt, setup with photos) download only when they changed. Changes wait on the
  device without signal.
- **Two editors:** a draft saved by someone else while this device has unsaved edits shows
  "Someone else saved this hunt's draft" with **Load theirs** / **Keep mine**. Setup items merge
  per item, so crew phones don't overwrite each other.
- **Publish** saves the draft, then publishes on the server. Players pick up the new version
  on their next sync.
- **Roles:** owner and editor change the hunt; Games Master runs it (teams, events, clear test
  data); crew change setup items and stop locations only. The Builder header says so for crew
  and Games Masters, and the server refuses the rest.
- **Games Master console** on a server game sees players who joined through the server, and
  its announcements, messages, waves and overrides reach their phones (polled, not pushed:
  Phase 5 adds realtime).
- Checked in Chromium against a local Postgres:
  - Laptop A's edit reached laptop B, and Publish made v2 live for players.
  - A crew phone's "Placed" reached both laptops; its attempt to edit the hunt was refused and
    reverted.
  - B's announcement reached players and A.
  - A conflicting draft offered the choice and resolved.

Still to do in Phase 3:
- ~~Media upload~~ done 2026-12-03 for the site plan and jigsaw pictures. Pictures are stored
  in Postgres (`media` table, at most 1.5 MB each after shrinking on the device), not on a disk
  volume, so backups and rollbacks need nothing extra. A game that lives only on a device keeps
  data URLs; moving it to the server carries them in the draft as they are (re-upload to
  shrink the draft). Unused pictures aren't deleted yet. Print files come with the print studio.
- ~~Crew-only screens~~ done 2026-12-03.
- ~~`/build/<slug>` and `/gm/<slug>` URLs~~ done 2026-12-03.
- ~~Creating straight on the server~~ done 2026-12-03 (New game → On the hunt server).

---

## Phase 4: Play on the backend

### Status (2026-12-03): done

- **Sealed players' copy** (`src/shared/seal.ts`; the server sends it from `GET /api/play/:slug`):
  each answer's accepted forms become salted SHA-256 hashes (salt = the game's id), so a
  phone still says right or wrong with no signal, and the server re-checks the typed answer.
  Digits are sealed with a key from the answer, or from the code for a stop without an
  answer, so a phone learns a digit only by solving the stop. A Games Master unlock carries the
  digit (the console adds it, and the server adds it to that team's copy of the event). The
  combination is a hash. A one-digit answer can be guessed from its hash; HANDOFF accepts
  that. **Clues, hints and codes stay on the phone**: offline play needs them, and codes are
  printed at the venue anyway. Organiser devices keep the full hunt.
- **Phase windows on the server:** events are checked at the phone's time, clamped to at most
  3 hours back (`OFFLINE_GRACE_MS`) and 2 minutes ahead (`CLOCK_DRIFT_MS`), so a stop solved
  in a dead spot just before its phase closed still counts, but a phone clock can't reopen
  one. Progress is still recorded at the server's receipt time. The API image runs in
  `TZ=Europe/London`, because phase times are local wall-clock times; set `TZ` on the api
  service for a venue elsewhere. (A per-hunt timezone would be better; not needed yet.)
- **Hot or cold:** pings were already stored on the server (`ping` events: team, stop, band,
  accuracy, time). *Demo controls* now show only for this device's own games and test teams;
  a published stop with no GPS location says so instead of showing a made-up reading.
- Already done earlier: joins, the offline outbox (idempotent ids, "provisional" banner),
  server-checked codes, challenges and answers, and rejoining (PR #26).
- **Deploy note:** a phone still running an older cached app can't check answers against a
  sealed copy. It reloads the new app on its next visit. Roll the web and API images back
  together, as before.
- Decision 3 follow-up: the image no longer carries any published hunt's answers. The
  bundled Sedgeford sample left the web bundle too (2026-12-04): example hunts are files in
  `hunts/`, copied only into the API image for the CLI's `import`.
- Hunts repo (2026-12-14): every hunt except the two desk hunts moved to the sibling repo
  `cluehunt-hunts` (one folder per hunt with its images and source notes). `hunts/` keeps the desk
  hunts as the server's examples and the Christmas print guides (`*.md`, `img/`); tests read frozen copies in `test/fixtures/`.
  `npm run pull-hunts -- --dir ../cluehunt-hunts` pulls into it.

- **Join:** starter key / team code → signed session token (JWT or signed cookie) bound to
  player + team. Re-join flow for a lost or changed phone.
- **Server-validated play:** scans, answers, hints and challenge proofs go to the API. The
  server checks unlock order and phase windows and replays challenge proofs. **Answers leave
  the client bundle**; the player only receives a stop's clue once it unlocks.
- **Phases enforced on the server:** closed-phase messages for `/t/<CODE>` even for guests who
  haven't joined.
- **Offline outbox** (HANDOFF "Poor signal"): events carry a client id (idempotent) and phone
  time, and are sent when signal returns. The server re-checks phase windows using event
  time, with a clock-drift allowance. "Saved on this phone, syncing" state until confirmed.
  When teammates disagree, the earliest event wins.
- **Offline answers:** implement decision 4 (salted hash, or deferred check).
- Hot or cold: pings stored server-side (team, stop, band, accuracy, time).

**Done when:** two phones in one team see the same progress, a wrong code or out-of-order
scan is rejected by the server, and a stop solved in airplane mode syncs correctly.

---

## Phase 5: Live Games Master

- **Realtime:** SSE (or WebSocket, decision 5) from the API with Postgres `LISTEN/NOTIFY`
  fan-out. Channels per team (players) and per hunt session (Games Master).
- Live board and leaderboard, team detail, help requests.
- Overrides (unlock, skip, award, reset), announcements, waves, pause, end.
- Phase status with how many teams are waiting.
- Test sessions: test teams and events (`session: 'test'`) kept off the live board, dry run
  and dry-run report, **Clear test data**.
- Tabletop playtest against the server (ignoring phase times).

**Done when:** a GM laptop and several phones stay in sync live, and a full dry run produces
the dry-run report from server data.

---

## Phase 6: Venue content and on-site work

Start in parallel with Phases 2–5.

- Settle the open items from the plan: final stop count and order, exact placements, Stop
  4–5 mechanics, staff script, prize, digit-order rule, hunt time window.
- Replace the invented sample data: hints, digits, bartender password.
- Capture real GPS for hot-or-cold stops with the setup walk (placeholders are flagged on the
  setup plan until done).
- Write NFC tags and print QR cards (**only after the domain is final**).
- Still to build: wet-weather route, the Phase 1 prelude (Map Tour / Google Form), WebAR
  (pick a platform after an on-site device test; 8th Wall hosting is gone), and the
  **Photo stop** (built; see the feature backlog below).
- Optional: take players and teams from Selecta's guest list instead of starter keys and
  team codes.

---

## Phase 7: Hardening, rehearsal and the event

### Reliability (HANDOFF "Event-day reliability")
- HTTPS certificate valid on the hunt domain; auto-renewal checked the week before.
- API auto-restarts on crash; health endpoint monitored.
- Database backup taken before the event; restore tested once.
- Load test with ~150 simulated phones during the dry run.
- Walk Setup on the deployed site, with the signal check at each stop, then a test run on phones.

### Wedding-week rules
- Freeze deploys and server maintenance in the final week. Pin `CLUEHUNT_IMAGE_TAG` (and the
  API image tag) to a known-good `sha-…`.
- One server is a single point of failure. Keep the printed codes and the Games Master
  fallback; offline mode covers dead spots, not a server outage.
- Fallback if the server is down: Games Master manual unlocks plus a paper copy of the
  digits at the bar.

**Done when:** the rehearsal passes at the venue, the backup is restored once, and the
images are pinned.

---

## Phase 8: Printable pack and tabletop games

Goal: turn a hunt into a print-and-play game. The app already generates a QR/NFC print
file per stop and exports the setup plan; this phase makes one coherent pack the host can
print, cut, fold and put on a table. It is the supporting feature behind tabletop hunts —
the hunt itself stays data, with no venue-specific code.

**Deliverable:** an importable hunt game (the `cluehunt.hunt` JSON file) that a host can
import and play. The print studio is generic supporting app work; the game content,
locations, clues and answers live only in the hunt file.

Worked example: `cluehunt-hunts/christmas-table/christmas-table.hunt.json` (in the sibling hunts repo) is an 8-checkpoint Christmas table and
online hunt. It combines two Sight images, four Christmas mini-games, a carol question
and a gift-box finale. Import it in Builder → Settings → Import. It needs no venue
setup, GPS, phases, NFC or photos; four digits (4 · 2 · 8 · 6) open the finale. A host
may add a real cracker or prize box, but the online route is complete without props.
Optional Cricut-cut masks, symbol-marked grids and team riddle cards for checkpoint 5 are
served from `public/printables/` and linked from Builder → Print. With two to four teams,
each team's mask reveals the cryptex word on its
matching grid and a decoy word on every other grid. Print and cutting steps are in
`hunts/christmas-carol-mask.md`.
An optional cut-and-score parcel net and team-specific double-sided letter inserts for
checkpoint 7 are documented in `hunts/christmas-present-fold.md`. Their SVGs are also linked
from Builder → Print. The physical route reveals the same answer as the online clue.

### What the pack contains

| Sheet | Contents | Audience |
|---|---|---|
| Invitation / join card | Game QR (`/g/<slug>/join`), starter key, team code, short how-to | Players |
| Place cards | Guest or team name, folded table tent, optional game QR and team code | Players |
| Stop cards | Stop number, riddle, code, optional QR/NFC hint, no answer | Players |
| QR and NFC sheet | Existing per-stop print file, enlarged, with code and cut marks | Crew |
| Answer sheet / scorecard | Team name, stop ticks, hints used, digits; no answers | Players |
| Puzzle props | Cipher wheel, marble-run board and ramps, cracker inserts, napkin bands, table runner, jigsaw envelope | Players |
| Host script | Run of show, passwords, hints, answers, final combination, manual unlock | Organiser only |
| Setup checklist | Items, spots, routes and tick boxes, from the setup plan | Crew |
| Kit labels | One label per kit item, from the kit list | Crew |

### Print studio

- New Builder section **Print** (`/build/print`) with a live preview and these options:
  paper (A4/Letter), card size (A6/A7/table tent), theme, ink-saver/high-contrast,
  include QR / include NFC instructions, quantities per team and per guest, and
  **Player pack** or **Organiser pack**.
- Pure pack model in `src/shared/print.ts`: takes `Hunt`, `Team[]`, setup and kit, and
  returns pages of print items. `src/build/Print.tsx` renders them; `@media print` in
  `src/styles.css` handles page breaks, fold lines and cut marks.
- V1 exports through the browser's Print → Save as PDF. A server-side PDF renderer is a
  later optimisation; it must use the same pack model.
- Save print settings per game on the device (paper, theme, quantities). They are not part
  of the published hunt, so changing them never changes live play.
- Keep the existing per-stop SVG download working; the pack is an additional view of the
  same data, not a replacement.

### Print quality rules

- QR codes at least 20 mm square on paper; keep the quiet zone; test at 100% scale on an
  iPhone and an Android phone, not on screen only.
- No answers, passwords or the final combination on player sheets. Ship the organiser
  pack separately and mark every page **ORGANISER ONLY**.
- Dark text on white for clues; QR remains dark-on-white even in the themed pack.
- Fold and cut guides sit outside the finished card, with at least 5 mm of margin.
- Large-print option: same content, 16 pt body, one stop per page, plus plain-text codes.
- Never rely on colour alone: label teams and digits with words and numbers too.
- Laminate or use card stock for place cards, cracker inserts and the table runner;
  include a spare copy of every cut item in the host pack.

### Tabletop constraints (today)

- `Stop.zone` is free text per hunt and the site plan is the hunt's own picture (or a blank
  grid), so a tabletop hunt names its own zones. Pins are placed on the plan per stop.
- No GPS, hot-or-cold, phases or photos are needed for a table game. Turn those features
  off so the Builder and player app hide them.
- The host is the Games Master and, for a Live staff stop, the person with the password.
  Keep a manual code and the organiser answer sheet for every stop.

### Hard-coded assumptions to review

- **Review any use of hard-coded assumptions, such as locations**, before a hunt ships:
  zones, map pins, venue and game names, dates, team names, answer text, host passwords and
  the final combination. Every game-specific value belongs in the imported hunt file, not
  in source, sample data or a template.
- Locations are data: zones, places, pins and the site plan all live in the hunt file, and
  the app code names no venue (checked 2026-12-04). Keep it that way.
- Check that the print pack, Setup Walk, scorecards and host script all read these values
  from the hunt. None of them should contain a venue, room or table name of its own.
- Check import defaults and validation do not quietly restore sample locations, codes or
  answers when a field is missing. Missing data should warn or stay blank.
- Search the source and docs for leftover examples (`Sedgeford`, `Main Hall`, `ROSE-42`,
  `7319`, `LOVE`, wedding names and dates) and separate intentional demos from accidental
  defaults.

### Tests and acceptance

- Import the Christmas example, print the player and organiser packs, and play the whole
  hunt from paper at a table: every QR/tag opens the right stop, every answer is accepted,
  the gift box opens on 4286, and no player sheet contains an answer.
- Complete the hard-coded assumptions review above and record any follow-ups.
- Print at 100% on A4 and Letter; check folds, cut lines, QR size and contrast.
- Check a phone with no signal still plays after the game has been opened once.
- **Done when:** the deliverable is an importable hunt game, and an organiser can choose
  it, print a complete pack for N teams, hand it to players, and run the hunt without
  editing code or hand-writing clue cards.

---

## Phase 9: New mini-games, first wave

Goal: add more ways to solve a stop's link puzzle, using the same `Challenge` model,
deterministic generation from the stop code, and server-side proof checking. Phase 9 does
not change how stops unlock; it adds puzzle kinds the Builder can choose.

### Status (2026-12-04): first-wave games built

Done in code (`src/shared/challenges.ts`, `src/play/Challenge.tsx`, `src/build/ChallengeFields.tsx`,
`io.ts`; tests in `engine.test.ts`):
- **Cipher wheel (Caesar).** Settings: `word` (letters and spaces, up to 24 letters), `shift`
  (1–25) and `showKey` (default on: "A is written as D"). A blank word or shift is picked from
  the stop code. The player turns a two-ring letter wheel (drag, or the ↺ ↻ buttons) and types
  the decoded word. Proof: `{ kind: 'cipher', text }`. The engine compares letters only, so
  case, spaces and punctuation don't matter. **Change from the table below:** the proof leaves
  out the wheel's shift; the word is the whole secret, and a player who decodes it in their
  head shouldn't fail. Pigpen is not built.
- **Safe dial.** Settings: `target` (2–5 numbers, 0–39; blank = generated from the stop code,
  never starting on 0 or repeating a number in a row), `tumblers` (2–5, for a generated
  combination) and `clicks` (default on: the marker and centre light up, and the phone
  buzzes, on the right number). With clicks off, the combination must come from the clue or a
  prop, which suits a tabletop finale. Drag, ±1/±5 buttons, or arrow keys and Enter on the
  focused dial. A wrong full combination resets the numbers. Proof:
  `{ kind: 'dial', final: number[] }`. **Change from the table below:** no `moves` list; the
  engine checks the numbers in order.
- Both appear in Builder → stop → **What the link opens** and in **Builder → Mini-games**, with
  the answer shown to the host only. Import validation cleans the word, clamps the shift,
  numbers and count, and drops bad values. Existing games keep both switched on, as with every
  new kind.
- Checked in Chromium: both solve through the playground, a wrong word and a wrong
  combination are refused, and there are no console errors.
- **Rhythm knock.** A stop-code pattern of four to seven knocks uses short and long gaps.
  Players listen and watch the door flash, then tap the pattern back. The server checks
  the intervals with 180 ms tolerance. Hosts choose the beat count and pace; players can
  request another pattern. Sound is optional; the visual flash remains.
- **Scratch card.** Players rub or tap patches off a frosted card to reveal a three- to
  six-digit code. Hosts choose the code length and required coverage (20–40 patches).
  Players can request another card. The server regenerates its code and checks coverage.
  Each patch is also keyboard accessible.
- **Cryptex mini-game.** A 3–8 letter lock with individually turnable rings. Hosts can set
  the code or use one generated from the stop code. This is separate from the digit-based
  Lockbox finale. A **Mini-game** stop type opens any mini-game from the clue; a valid proof
  records the stop as found and solved, then advances to its optional answer or next clue.
  Finished 2026-12-04: a Mini-game stop has no QR code or NFC tag. In the Builder its tab is
  **Mini-game** (no QR or NFC sections; the stop code stays a typed fallback). The setup tag
  sheet prints no card for it, the setup walk says "no tag here", and its rehearsal check is
  "the clue opens the game and it can be solved" (ticked by hand). The server replays its
  `found` → `challenge` → `solved` events through the engine like any other stop. Checked in
  Chromium against the API: a phone opened a cryptex from the clue, a wrong code was refused,
  and the right one unlocked the stop.

### Print pack (2026-12-06): Phase 8, first pass

**Builder → Print** (`/build/<slug>/print`, prints the draft) and **Games Master → Print**
(`/gm/<slug>/print`, prints the published hunt; opened from Setup → List & tools). Both use
`src/build/Print.tsx` over the pure pack model in `src/shared/print.ts`.

- **Player pack:**
  - Join cards: QR, link and starter key; one per team with its team code, or a page of
    four when there are no teams.
  - Clue cards: number, riddle, instruction, an answer line, and a "gives a digit" note.
  - Scorecards: one per team plus blank ones, with found, answer, hints-used and digit boxes
    and the final-lock boxes.
  - No answers, hints, codes or combination.
- **Crew pack:**
  - Checkpoint tags: a QR and big code for each checkpoint, with cut lines. NFC-only
    checkpoints get a tag box and the URL to write. Mini-game, Sight and Live staff
    checkpoints get no tag.
  - The setup checklist, route by route, with Placed and Collected boxes and the kit list.
  - Kit and item labels.
- **Organiser pack:** the host script.
  - Run of show, join link, starter key, final combination, prize, phases and team codes,
    and what to do when a team is stuck.
  - Every checkpoint's clue, hiding spot, code or password, mini-game, answer (list answers
    as "a / b"), digit and hints.
  - Every printed page says **ORGANISER ONLY**: a repeating table header, black on white so
    it prints without background graphics.
- **Options:** pack, sheets, extra blank scorecards, A4 or Letter, ink saver, large print
  (16 pt, one clue per page). Saved per game on this device, never in the hunt.
- **Output:** the preview is the printed document itself, in an iframe. **Print or save as PDF**
  prints it; **Open in a new tab** is the fallback. The crew role gets no organiser pack.
- **Replaced:** Setup's **Print placement sheets** (Markdown) and **Print QR & NFC tag sheet**
  (HTML download) became links to the crew and player packs. The per-checkpoint SVG print
  file and the join QR's **Print card** stay.
- **Checked:**
  - Unit tests in `src/shared/print.test.ts`: no secrets in the player pack, every organiser
    page marked, tags and checklist complete, options, escaping.
  - Chromium PDFs of the Hartley Wintney hunt (A4): player 5 pages, crew 3, organiser 6,
    with ORGANISER ONLY found on all 6 by `pdftotext`.
- **Still to do from Phase 8:** puzzle props (cipher wheel, marble-run board, cracker inserts,
  napkin bands), place cards, a theme option and card sizes (A6/A7/table tent). The QR
  scale also needs a real-phone test at 100%.

### Setup and Pack up open on the walk; All routes (2026-12-06)

- **Games Master → Setup and Pack up** now open on the walk (`src/gm/CrewDay.tsx`).
  - A **Walk | List & tools** switch leads to the overview (`?view=list`). It keeps everything
    the old page had: counts, GPS warnings, the print sheets, the kit list, Google Maps, the
    desktop table with per-item status, and the pack-up list download and clearing live teams.
  - When a problem or GPS mismatch is waiting, the switch shows a count.
- **All routes** is the walk's default: every item in checkpoint order, like the Builder's Walk
  the route, with each item's route shown as a tag. Pick a route to walk only that one, which
  suits several helpers working at once.
- Old `/setup/walk` and `/pack-up/walk` links redirect to the new page, keeping `?route=` and `&item=`.

### Setup and pack up walk like the route walk (2026-12-06)

Setup and pack up go through the same list of items, route by route. They now share one
phone walk in the Builder's route-walk style (`src/tools/SetupWalk.tsx`, `mode` is `setup` or
`packup`).

- **Each item shows:**
  - the checkpoint and its location;
  - the hiding spot;
  - a picture: the photo taken at setup, else the Builder's spot photo;
  - where it is: the setup reading, else the planned location, with **View in Google Maps**
    and the distance and walking time from the previous item.
- **Moving between items:** **Previous** and **Next item** (or **Skip for now**), a progress bar,
  and a route picker with counts. **Done** on the last item goes back to the overview.
- **Setup mode** keeps the four steps (place, scan, GPS, photo), the plan-mismatch choice and
  **Can't place it here…**.
- **Pack-up mode:** **Collected it** (tap again to undo). The walk is at `/gm/<slug>/pack-up/walk`.
- **The walk stays on its item** (the item is named in the link), so finishing one doesn't jump
  ahead.
- **On phones** (under 760 px), the Setup and Pack up overviews show the same list
  (`src/gm/RouteItems.tsx`) instead of the tables:
  - Items are grouped by route, each with a thumbnail, its spot and its status, and a
    **Walk this route** button.
  - Tapping an item opens the walk at it. Pack up ticks items off right in the list.
  - Setup's counts become one compact card.
  - Desktop keeps the tables.
- The Builder's **Walk the route** is unchanged: it sets checkpoint locations while building.
  The Games Master's setup walk confirms them on the day.
- **Checked** in Chromium at 390 px:
  - From the list: opened the walk at an item, went back with Previous, then placed, scanned,
    confirmed the GPS (0 m from plan) and added a photo.
  - In the pack-up walk: collected an item, and the list showed it ticked.
  - The desktop table still shows all 9 rows.

### Sight checkpoints: find a landmark with the camera (2026-12-06)

From `treasure-hunt-pwa-plan-v2.md` (phases 1–2; phase 3 calibration is the Try it meter; the
sign engine is deferred). A **Sight** checkpoint is found by pointing the camera at the real
thing (a sculpture, building, tree or sign) instead of scanning a code.

- **Recognition:** MediaPipe Image Embedder (`@mediapipe/tasks-vision`) running MobileNet-V3 small
  (`src/assets/models/`, Apache 2.0) on the main thread, about two frames a second.
  - The engine (14.9 MB, 4.2 MB gzipped) and the model (4.1 MB) are hashed build assets.
  - They load only when a Sight camera opens, and the service worker caches them for offline play.
  - Pictures never leave the phone.
- **Matching** (`src/shared/sight.ts`): cosine similarity against the checkpoint's reference
  fingerprints. Each reference also stores two zoomed-in fingerprints (the middle 75% and 55%).
  - A match must clear the checkpoint's threshold (default 0.50) and lead every other Sight
    checkpoint by 0.10, for three frames in a row.
  - The match then submits the checkpoint's code, so the engine, scoring and Games Master
    console need no changes.
- **Measured** on the nine Hartley Wintney photos against cropped, tilted, darker, blurred copies:
  - The right place always ranked first, by at least 0.17.
  - Same-place scores ran 0.42–0.78; different places scored up to 0.46.
  - The large model (10.9 MB) was no better, so it isn't shipped.
- **Builder → checkpoint → Arrival (Recognise a real thing):**
  - Add 1–4 reference photos (or **Use the spot photo**). They're fingerprinted on the
    organiser's phone.
  - The first photo is traced into a **ghost outline** (Sobel edges) that players line their
    view up with.
  - **Try it with the camera** shows live scores against the threshold and the nearest other
    Sight checkpoint. Use it on site to set **How strict**.
  - Also set the geofence radius (default 25 m) and whether players see the outline.
  - The trigger tab is labelled **Backup code** for Sight checkpoints.
- **Player Scan page:** a geofence ("About 150 m away"), opened when GPS error allows, so it never
  locks anyone out when there is no GPS or the checkpoint has no location.
  - Then the camera, the ghost overlay and a meter.
  - After 30 s, a "Having trouble?" card offers **Ask the Games Master for help** (a `help`
    event). The Games Master can unlock the checkpoint, or give the backup code to type.
- **Privacy:** reference photos are for organisers only. `sealHunt` sends players the
  fingerprints (about 1.4 KB each, int8 base64) and the outline, not the photos.
- **Feature switch:** Features → **Sight checkpoints**. Off, the type isn't offered and the
  sight data is stripped from the players' copy.
- **Checked:** unit tests in `src/shared/sight.test.ts` (fingerprints, matcher, geofence, outline,
  import and seal). End to end in Chromium with a fake camera fed from the Hartley Wintney photos:
  - In the Builder, Try it recognised Victoria Hall at 0.73.
  - A player at the hall found it in 2.9 s.
  - A player pointing at the phone boxes stayed at 0 for 9 s.
  - A player 150 m away saw "About 150 m away" and no camera.
- **Not yet:** score logging during rehearsal (phase 3) and the sign/text engine (phase 4).
  Needs a real venue test on phones in daylight and at dusk.

### One Checkpoints tab: Quick add merged in, drag to reorder (2026-12-06)

Quick add and the Checkpoints tab are now one tab (`src/build/CheckpointList.tsx`; the Quick add
tab is gone and `/build/<slug>/quick` redirects).
- **The list:** hunt order with zone headings, the finale pinned last, a photo thumbnail and 📍 per
  checkpoint. **+ Add checkpoint** adds the next one before the finale and selects it.
- **Reordering:** drag ⠿ with a mouse or finger (pointer events, so it works on phones), or ▲ ▼.
  Shared rule `moveStop`, tested: the finale never moves and nothing goes after it.
- **Large screens (≥ 900 px):** the list on the left, the full editor on the right. A **Spot** summary
  (photo, description, GPS, **Edit spot**) sits above the editor's tabs.
- **Phones:** the list is the page, with **+ Add checkpoint** pinned to the bottom. Tapping a
  checkpoint opens its quick card: name, description, GPS, photo, ▲ ▼, Delete and **Edit all
  details**, which opens the full editor with **← Checkpoints** to go back.
- **GPS when adding:**
  - Read automatically only on a phone or tablet (`pointer: coarse`). A laptop's Wi-Fi guess would
    put home as every spot. **Set GPS here** still works anywhere.
  - Readings vaguer than ±100 m are never saved ("Not saved: ±850 m is too vague…").
  - With no reading (declined, indoors), the checkpoint is still added. The card says why, the
    checkpoint has no 📍, Google Maps skips it, and **Set GPS here** retries.

### Copies renamed to "…-2" on organisers' phones (2026-12-06)

**The bug:** on a phone that organises a game, opening its player join link renamed the
organiser copy to `<slug>-2`, so the player copy could take the link (in `loadServerGame`).
- The next Builder or Games Master visit couldn't find a copy called `<slug>`, so it downloaded
  another. `addGame` then called that one `<slug>-3`, because the player copy held the link.
- Every join-link visit added two copies, all listed under **Which hunt?**.
- The renamed copies talk to the server under links that don't exist, so whatever was done in
  them (prints with the wrong key, blank-looking drafts) never reached the real game.
- Reproduced on the old code: 2 rounds gave `-2` to `-5`.

**The fix:**
- Player copies (`server`) and this device's other games keep separate sets of links
  (`takenSlugs`), so an organiser copy and a player copy of the same game share the link and
  neither renames the other.
- `loadServerGameCopy` still moves aside a device-only game with the same link, but never a
  player copy.

**The repair:** `reconcileServerGames`, run when Builder/Games Master → Games loads the
organiser's server games.
- A renamed copy gets its real link back if no copy of the same kind holds it.
- Otherwise it's removed, or kept as a device-only "(this device)" game if it has unsent changes.
- Organiser copies of games no longer on this account are removed the same way.
- Checked: the old code's mess (6 copies) came back to one organiser and one player copy, with
  9 checkpoints and no new copies on later visits.

### Join keys always match the published hunt (2026-12-06)

A printed join card filled in the starter key **HUNT** (a new game's default), and the server
rejected it.

- **The cause:** the Builder's Print page and starter card took the key from the **draft**, but
  players join the **published** version, which is the one the server checks.
- **Fixes:**
  - Join cards now use the published hunt's key. The Print page warns when the draft's key
    differs, or when the game isn't published yet. The Builder's starter card warns too.
  - Join cards and scorecards no longer include players' own solo teams (`SOLO-…`).
  - The guests' **Which hunt?** list shows each game once: an organiser's phone holds both an
    organiser copy and a player copy. It shows only games players can join (published, or
    played on this phone).
  - The server's wrong-key message no longer mentions the removed Map Tour.

### Hartley Wintney: two Sight checkpoints (2026-12-06)

The War Memorial (`hw-3`) and The Two Red Phone Boxes (`hw-5`) are now **Sight** checkpoints
in `hunts/hartley-wintney.hunt.json`. Their codes remain as backup codes, and nothing is
hidden at either.

- **Fingerprints and outlines:** made with the app's own embedder in Chromium, exactly as the
  Sight tab makes them. They're stored in the file's `media` map like the spot photos.
- **War memorial:**
  - Two reference views: the existing spot photo, plus a second Commons photo from another
    angle ("War memorial near St John, Hartley Wintney", geograph 3625223, Basher Eyre,
    CC BY-SA 2.0).
  - How strict 0.42; the camera opens within 40 m.
  - Measured before adding view 2: it scored 0.48 against view 1, and every other location
    0.31 or less.
- **Phone boxes:**
  - One view (Commons has no other photo). How strict 0.52; within 40 m.
  - Crops of the boxes scored 0.65–0.84; the red postboxes on the same High Street 0.28–0.37;
    other locations 0.09 or less.
- **Checked end to end** with a fake camera:
  - The memorial's Try it recognised its second photo (0.84).
  - The phone boxes' Try it rejected a postbox photo (0.41 against 0.52: closer than the
    stills, so it needs checking on site).
  - A player unlocked on to checkpoint 3, standing at the memorial's GPS, found it in 2.6 s.
- **On site:** add reference views from where players stand, confirm GPS, and use Try it to
  set How strict, especially for the phone boxes against the postboxes.

### Example hunt: The Hartley Wintney Village Trail (2026-12-05)

`hunts/hartley-wintney.hunt.json`: 8 outdoor checkpoints and a cryptex finale around Hartley Wintney.
- **Places and GPS** come from geotagged Wikimedia Commons photos (Commons geosearch round 51.304, −0.904).
- **Spot photos** (organisers only, `spotPhoto`): nine Commons photos, all CC BY-SA 2.0/3.0, shrunk to 1024 px and carried in the file's `media` map. They become the game's uploads on import. Each checkpoint's notes credit the photographer, licence and source page, as the licence requires.
- **Answers** are things visible in those photos: the turret's colour, "TELEPHONE" on the boxes, the curved steps, the willow, the penny-farthing and the duck houses. Confirm them on a walk.
- **Checked:** generated with the app's own helpers and checked by `parseHuntFile` (no warnings). On a local server: imported, the Google Maps route ran in order, and a solo player completed every answer and opened the cryptex with 1962.

### Google Maps: view the route, export KML (2026-12-05)

Works for every hunt, from any real GPS location a checkpoint has (route walk, Quick add, typed
in, set on site; never site-plan estimates). `src/shared/gmaps.ts`, with tests.
- **Builder → Venue map → Google Maps:**
  - **Open the walking route**: a Google Maps directions link through the located checkpoints in
    hunt order. Google's links take 11 points at most, so a longer route comes in parts, each
    starting where the last ended.
  - **Download KML**: numbered pins plus the route line. Google has no downloadable "route"
    file; the KML is the equivalent. Import it into Google My Maps (create a map → Import) to keep
    it as a shareable map. Google Earth and most map apps open it too.
- **View in Google Maps** links for one checkpoint: the Place tab, the route walk and Quick add.
- **In the Games Master console** too (`src/components/GoogleMapsPanel.tsx`, compact form): under the
  console's Venue map (map view), under the small sidebar map (teams view), and as a card on the Setup
  page. All three use the published hunt.
- Uses Google's public Maps URLs: no API key, nothing sent to Google until someone opens a link.
  The KML and route show every hiding spot, so the panel says to keep them among organisers.

### Deleting checkpoints in Quick add, and deleting games (2026-12-05)

- **Quick add:** the checkpoint card has **Delete this checkpoint** (after a confirm).
- **Delete a game:** Builder → Games lists a **Delete** button on games you own. The dialog asks
  you to type the game's link, then calls `DELETE /api/organiser/games/:slug` with `{ confirm: slug }`
  (owner only; a wrong or missing confirm is a 400). Removing the `games` row cascades to drafts,
  versions, members, teams, players, events, game state, past runs and media. The device's own
  copy goes too; if it was the device's only game, a blank local draft takes its place.
- Other organisers' devices still holding the game get errors on their next sync. Their copy
  stays until they remove it.
- **Rollback:** there's nothing to undo in the schema. A deleted game can only come back from an
  exported hunt file (and that file has no runs or results), so **Export** first if in doubt.

### ZXing QR decoder (2026-12-05)

The scanner and the photo route now decode with ZXing compiled to WebAssembly (`zxing-wasm`,
reader build), with jsQR as the fallback where the `.wasm` can't load (`src/components/qrDecode.ts`).
- The live scanner's worker (`qrWorker.ts`) and **Take a photo of the code** both use it. The
  native BarcodeDetector still runs on alternate frames where it supports QR.
- The 946 kB `.wasm` (415 kB gzipped) is a hashed build asset on this site, `/assets/zxing_reader-*.wasm`,
  served by Caddy as `application/wasm` and immutable. Nothing loads from a third-party server. The
  service worker caches it like other `/assets/*`, and it's only fetched when a scanner opens.
- Measured in Chromium on 18 graded test images (blur, grain, glare, tiny codes): jsQR read 6, ZXing 10.
  Noisy photos read in about 0.19 s, down from 0.6–0.7 s. The production build scans the fake-camera
  starter feed in 0.33 s.
- Rollback: reverting the PR returns to jsQR only. There's no data change.

### Quick add checkpoints on a phone (2026-12-05)

Building a hunt while walking the venue on a phone. Builder → **Quick add**
(`/build/<slug>/quick`; also linked under the checkpoint list):
- One big **+ Add checkpoint** button. Each tap adds the next checkpoint before the finale,
  named "Checkpoint N" (skipping a name already used), with a free manual code (`CP-01`, …),
  in the zone of the one before. Helpers `insertStop`, `nextStopName`, `freeStopCode` in
  `src/shared/games.ts`; the Checkpoints list's **+ Add checkpoint** uses `insertStop` too.
- The newly added checkpoint opens with optional fields: **Name**, **Description of the spot**
  (the "find me" text), and **Photo of the spot**. Tap any checkpoint in the list to edit it.
- **The photo is for organisers only** (`Stop.spotPhoto`). It's shown in Quick add, the
  Place tab and the route walk, and travels in hunt files, but `sealHunt` drops it, so players'
  phones never receive it. Photos are shrunk to 1280 px and uploaded like other pictures.
- The Builder header's buttons now wrap on a phone instead of running off the screen.
- **GPS (follow-up PR):** each new checkpoint saves the phone's position as its location
  (`gps.by: 'walk'`, 3 s smoothed sample) when the phone has one; indoors or with location
  declined it says "No GPS saved" and carries on. **Set GPS here** in the checkpoint's card
  takes a fresh reading; a 📍 in the list marks located checkpoints. Quick add edits read the
  latest draft, so a photo or GPS reading that lands late never undoes what was typed meanwhile.

### New run still "ended", a weak QR reader, and the starter key (2026-12-04)

Three reports from a real run-through.
- **"The hunt has ended" after Start a new run.** Not reproducible locally. The likely race:
  End hunt's event was still being sent when Start a new run cleared the run, and the server
  stored it afterwards. It only screened out events whose team was gone, and end, wave, pause
  and announcements have no team. Now:
  - The console sends everything queued, then blocks background syncs until the clear is done.
  - The clear records `games.live_reset_at` (migration `010_live_reset_at`) by the clearing
    device's clock (within 10 minutes of the server's). `orgEvents` drops hunt-wide live events
    stamped before it.
  - A new run also clears the old run's scheduled announcements.
- **Starter key: "I have no idea which one that is".** The console's Join QR was the bare join
  link, and the join page said "from the Map Tour" (Sedgeford wording). Now:
  - `joinUrl(slug, key)` adds `?key=`, and the console's Join QR, Builder → Settings' game link
    and the setup tag sheet all carry the hunt's starter key (`doorKey`), so scanning the door
    QR fills it in.
  - The join page says "4 letters · ask the Games Master"; the error explains where to get it.
  - The Builder label is "Starter key (4 letters)".
- **"The in-game QR reader is really bad."** jsQR on iPhones struggles with soft, moving video.
  The scanner now has:
  - **Take a photo of the code**: the phone's camera app takes a focused still, read at several
    sizes and crops, with a softened pass for grain. Test photos (3000×2200, rotated 9°,
    blurred, noisy) read in 0.2–0.7 s.
  - Two more video regions: a tight full-resolution middle crop for distant codes, and the
    whole frame shrunk to 480 px for big, close or soft ones.
  - A **zoom** button (1×/2×/3×) where the camera offers zoom.
  - Tap-to-focus where supported (Android Chrome).
- The stronger decoder, ZXing compiled to WebAssembly, followed in the next PR (see above).

### Stop → Checkpoint in the apps (2026-12-04)

From the to-do list: rename Stop to Checkpoint throughout the apps. Only on-screen text changed,
not code names, hunt-file fields, API paths or URLs (`/build/:slug/stops`, `stops` in hunt files,
`stopId`). That keeps old hunt files and links working.
- **Done with a parser, not find-and-replace.** Rolldown's oxc parser was used, because the
  project's TypeScript is the native compiler, with no JavaScript API. It changed JSX text,
  quoted phrases, and the user-facing JSX attributes (`aria-label`, `title`, `placeholder`,
  `label`, `hint`…). Single-word string keys, types, imports, comparisons and comments were left
  alone. It also skipped `{stop}`, SVG `<stop>`/`stop-color`, `/stops/` paths, `?stop=`, the SQL
  key `'stops'`, and the verbs ("Stop" on the photo meter, "Safari stops asking"). Every change
  was reviewed: 162 pieces of text in 34 files, plus the README's prose.
- The message placeholder **`{checkpoint}`** now works as well as `{stop}`, which existing hunts
  use.
- The console's **Unlock stop** became **Unlock**, labelled "Unlock checkpoint for <team>", so
  the leaderboard's actions still fit.
- Fixed with it: the Builder's **Password the staff member gives** field left a large gap below
  it, because its width setting acted as a height in the column.
- Hunt content (clues, hints, the example hunts' text) is the organiser's own writing and is
  unchanged.

### Team pieces on the GM map (2026-12-04)

From the to-do list: let organisers choose a distinct icon for each team dot, like board-game
playing pieces. Each team now shows as a piece: one of 16 emoji (`TEAM_PIECES` in
`src/gm/teamColors.ts`), on a white disc ringed in the team's colour. It appears on the map
(the ring turns red when the team needs attention) and beside its name on the leaderboard.
`teamPieces` keeps a chosen piece and gives other teams distinct free ones, in ID order, so the
choice is stable. Click a team's piece on the leaderboard to choose another (pieces other teams
have are faded) or **Pick for me**. The piece is stored on the team (`teams.icon`, migration
`009_team_icon`; the API accepts a single emoji). It syncs like other team changes, and a Games
Master may change it. **Rollback:** the column is additive, and older images ignore it.

### Countdown warnings (2026-12-04)

From the to-do list: manual and automatic countdown warnings at 15 and 5 minutes.
- **Builder → Settings → Hunt length (minutes)** (`hunt.timeLimitMin`; blank means no limit,
  and it's kept in hunt files). It counts from each wave's start, so a second run gets its own
  clock.
- **Automatic, on the phones:** `E.timeLeftMs` and `E.countdownStage`. In the last 15 minutes a
  banner counts down ("12 MIN LEFT"); at 15 and 5 minutes and at time up, a "Time check" alert
  appears with a sound and vibration, once per team and run (`localStorage`). Each phone does
  this itself, so it needs no Games Master action and works offline. Time up doesn't stop play:
  the Games Master ends the hunt.
- **Manual, on the console:** **15-minute warning** and **5-minute warning** buttons in the
  Announcement panel send to every phone, with or without a limit set. With a limit, the header
  shows the time left for the latest wave, or "time's up".
- Pausing doesn't stop the clock; send the warnings by hand after a long pause.

### QR scanning off the main thread (2026-12-04)

On iPhones (no native BarcodeDetector), jsQR decoded every frame on the page's main thread,
about 8 times a second, which can make the screen stutter. The scanner now draws each frame on
the page and decodes it in a worker (`src/components/qrWorker.ts`), one frame at a time. If the
worker can't start, errors, or doesn't answer within 2 s, decoding falls back to the main
thread. The Scan and Join scanners also say the phone's own camera app reads the cards: stop
cards and the starter card are links, so iPhone's native reader opens the right page. Checked
with a fake camera feed in Chromium, dev and production builds: codes read in about 0.6 s, in
the worker.

### Running a game again for another group (2026-12-04)

Requested: start a game again after it has finished, for a second run with different teams.
Clearing used to be an owner-only button on Pack up, and it threw the results away. Now:
- After **End hunt**, the console header has **Start a new run**. It saves the run's final
  standings (`runResults`: team, players, score, stops solved, finish time, hints) to
  `past_runs` (migration `008_past_runs`), then clears the live teams, players and events,
  which also removes the end. Phones are signed out, as before, and the join QR, starter key
  and published hunt stay. The next group joins, and the Games Master starts them with
  Start wave 1.
- Any Games Master on the game may start a new run once the hunt has ended, since the
  results are kept. Clearing without keeping results is still owner-only.
- **Past runs** in the console's side column: each run's date, team count and winner. Expand a
  run for its table and **Download CSV**. A device-only game has no server to keep runs on,
  so it downloads the CSV before clearing.
- Pack up's **Clear live teams & progress** also keeps the standings.
- `GET /api/organiser/games/:slug/runs`; `POST …/reset-live` takes `{ results }`.
- **Rollback:** the `past_runs` table is additive, and older images ignore it.

### Lockbox digits hidden on the GM console (2026-12-04)

The leaderboard showed every team's lockbox digits, so a console on a big screen (or seen over
a shoulder) gave the combination away. The Digits column now shows a count ("3 of 4"). A
**Lockbox digits** panel in the side column is hidden until **Reveal**. It then shows the full
combination and each started team's digits in stop order, with a dot for one not yet found.

### The answer under the solved puzzle (2026-12-04)

Reported: "by the time you complete the mini-game the word has disappeared too quickly". Several
puzzles end by showing the answer's material (the fairy-lights tag, the wrapped parcel's tag).
The page then jumped to the clue after 1.4 s, and `/play/challenge` also redirected as soon as
the challenge counted as done. Now, when the stop still needs an answer, the solved puzzle stays
on screen and the answer box appears under it, both on `/play/challenge` and on a stop's link
page. The page holds the stop it opened with, so solving doesn't redirect it away. A Lockbox still
goes on to the finale, and a stop with no answer still goes back to the clue.

### Passwords and cache codes on the clue screen (2026-12-04)

Reported at the North Pole stop 3: "I know the word (bottle) but there's nowhere to enter it,
only a QR code". A Live-staff stop is two steps (the staff member's password, then the
answer), but the clue showed the riddle up front, and the only way in was the Scan tab. Now a
**Live staff** or **Hidden cache** stop shows a **Password from the staff member** (or
**Code from inside**) box on the clue itself; a cache keeps "Or scan its QR code". Once it's
found, the answer box appears, and the stop's first-step instruction is no longer shown. In
the North Pole hunt, the sommelier's riddle moved from the clue into the answer question.

Follow-up: a player who typed the riddle's answer (BOTTLE) into the password box was just told
"That isn't it". The box now recognises the stop's answer and says to hold on to it: the
password comes first, then the answer box opens.

The password is the stop's code, which the Builder only showed as "Manual code" on the
Placement tab. A Live-staff or Hidden-cache stop now has **Password the staff member gives**
(or **Code inside the cache**) on its Clue tab, editing that same code.

### Starting the game by QR (2026-12-04)

Reported: the in-game QR reader "cannot start the game". The join page's **Scan your starter
QR** only accepted `STARTER-XXXX` or a bare 4-letter key and ignored anything else without a
word. Scanning the Games Master's Join QR (a link) or a stop's card did nothing, which looks
like a broken scanner. Builder → Settings also only showed the text `STARTER-NOEL`, with nothing
to print. Now:
- `readJoinScan` (`src/shared/joinScan.ts`) reads every QR the app prints. A starter key, as
  text or in a join link (`?key=`), fills the key. A team or SOLO code (`?team=`) fills the
  code. The plain join link says "you're already here". A stop's card is kept and opens straight
  after joining. Another hunt's link and anything else get a message.
- **Builder → Settings → Print starter card / Download PNG**: a QR of the join link with the
  key in it (`/g/<slug>/join?key=NOEL`). A phone's own camera opens the hunt with the key
  filled in; the in-game scanner reads it too. The printed `STARTER-…` form still works.
- Checked with a fake camera feed in Chromium (jsQR, the iPhone path): the starter card fills
  NOEL in about 0.6 s, down to an 82 px code in a 1280×720 frame; the join QR explains itself.

### A better-looking cryptex (2026-12-04)

`src/components/CryptexDevice.tsx`, used by both the letter **Cryptex** mini-game and the
digit cryptex at the finale. It is a brass barrel of engraved rings between two end caps,
with a gold reading line. Each ring shows the symbols above and below. Players drag a ring up
or down, tap the symbol above or below the line, scroll, or use the keyboard. Each ring is a
`spinbutton`: ↑/↓ turn it, ←/→ move between rings, and typing a letter or digit sets the ring
and moves on. A wrong try shakes the barrel. When it opens, the caps slide apart and a scroll
comes out: the word for the mini-game, the prize at the finale (replacing the old "It's
open!" box). Checked in Chromium on desktop and on a phone-sized touch screen.

### New layouts for more games (2026-12-04)

**Marble run**, **Switch puzzle**, **Sequence game** and **Wrapping Paper Fold** now have a
**New layout** button (**New sequence** for the sequence game), as Fairy Lights and Sleigh
Route already did. Layout *n* is generated from `layoutKey(stop code, n)`; layout 0 is the
original puzzle, so older proofs still count. The proof carries `variant` (0–999) and the
server regenerates that layout to check it. `X.nextLayout` skips layout numbers that would
look the same. Tests in `xmas.test.ts` solve 26 layouts of each game for three codes. Checked
in Chromium: each game's new layout solves through taps or arrow keys.

### Christmas set (2026-12-04): five seasonal mini-games built

From `cluehunt_xmas_mini-games.txt` (the spec breaks off after Sleigh Route; the rest is
completed here). Logic in `src/shared/xmas.ts`, screens in `src/play/XmasGames.tsx`, settings
in `ChallengeFields.tsx`, validation in `io.ts`, tests in `xmas.test.ts`. Each is generated from
the stop code and checked on the server by replaying the proof:
- **Cracker Snap** (`cracker`; `pulls` 2–5, `speed` slow/medium/fast). A tension needle swings
  across a bar; PULL! in the gold band. Each pull has its own swing time and band (narrowing by
  5 % a pull); a miss retries that pull without losing earlier successes. Proof: the ms into each pull of each successful tap; the server
  checks the needle was in that pull's band.
- **Fairy Light Untangler** (`lights`; `bulbs` 6–14, `palette` multicolour/warm). A light
  string (loop) plus cross wires from a triangulated polygon, so the bulbs round a circle in
  the right order cross nowhere; it starts scrambled round the circle. Drag (or arrow keys).
  Proof: every bulb's position; the server checks no crossings, no bulb on another's wire, and
  bulbs at least 5 apart (any untangled layout counts). Players can request a new layout;
  the layout number travels with the proof so the server recreates the same wires.
- **Sleigh Route** (`sleigh`; `size` 4–6, `blocked` 0–4 trees). Fly from the gate (top left) over
  every open roof once, one step at a time, and land on the chimney. Boards come from a seeded
  search (tree placements that break the light/dark square balance are skipped), cached per
  code and layout number. Tap or swipe; tap an earlier roof to fly back. Players can request
  a new layout. Proof: the path and layout number. **Addition to the
  spec:** the route must end on the chimney.
- **Carol Chimes** (`chimes`; `melody` Jingle Bells / Deck the Halls / We Wish You a Merry
  Christmas / The Twelve Days of Christmas / Hark! The Herald Angels Sing / O Come, All Ye
  Faithful / random; carols play in their own rhythm, a random tune evenly, `notes` 4–10). Eight handbells (G to high G, synthesised); listen, then
  ring the opening notes back. Proof: the bells rung.
- **Wrapping Paper Fold** (`wrapping`; `flaps` 3–6, `pattern` candy cane / tartan / holly).
  Flaps stick out from the paper's sides; folding one lays it on top of those already folded.
  A picture of the finished parcel shows which flap lies over which where they overlap (each
  flap has a colour and a symbol). Proof: the fold order; the server checks every overlapping
  pair is the right way up (flaps that don't touch can go in either order). A wrong finish
  names the pair.
- Sounds: handbells, the cracker's creak and snap, sleigh bells, paper folds, a twinkle as
  wires come clear. Existing games get the five switched on, as with every new kind.
- **The North Pole Banquet Mystery** (`hunts/north-pole-banquet.hunt.json`): the 8-stop hunt
  from `cluehunt_xmas_treasure_hunt.txt` (now `cluehunt-hunts/north-pole-banquet/sources/`; it breaks off at stop 3; stops 4–8 written here),
  one Christmas game per QR stop. `test/hunts.test.ts` plays every example file start to
  finish through the engine.
- Still to do: a real-phone test of all five (touch drags, bell sound, haptics); printable
  versions for the Phase 8 pack.

Still to do: Pigpen for the cipher; a printable cipher wheel and dial card in the print
pack (Phase 8); real-phone tests of motion, drag, sound, and haptics.

### First wave (recommended order)

| Puzzle | Why first | Model additions | Proof |
|---|---|---|---|
| **Cipher wheel** | Pure logic, prints well on a table; reuses the existing "decode a word" idea | `cipher: 'caesar' \| 'pigpen'`, `word`, `shift` | `{ kind: 'cipher', shift, text }`; engine checks the decoded word and shift |
| **Safe dial** | Natural finale/box puzzle; touch and drag only | `tumblers`, `target: number[]` | `{ kind: 'dial', moves: number[], final: number[] }` |
| **Rhythm knock** | One button and no camera | `beats`, `pace` | `{ kind: 'rhythm', intervals, variant }`; engine checks spacing within tolerance |
| **Scratch card** | Reveals a printed-style clue; no new permissions | `digits`, `patches` | `{ kind: 'scratch', cells, code, variant }`; engine checks coverage and code |

Compass bearing, spirit level, and shake have been added with on-screen fallbacks. Light/dark
and camera alignment remain later work. Marble run also has a touch fallback.

### Sensor wave: Marble run (BUILT, needs review)

**Open: review the Marble run** before calling it done (requested 2026-12-03). Built in PRs
#19–#21, but not yet reviewed as a whole. Cover:
- Play on real phones (iPhone and Android): tilt granted, denied, no sensor, and arrows or
  keyboard only. The board must be the same and solvable on every path.
- Feel: roll speed settings, continuous tilt steering at junctions, and whether the
  **Lock rotation** / fullscreen flow is clear or gets in the way.
- Difficulty: board sizes 4–7, how often the guaranteed fallback route is used, and whether
  three turns is the right minimum.
- Builder: the stop editor and Mini-games settings, and the solution text for the host.
- Code: `src/play/Challenge.tsx` `Marble` (animation, sensor and fullscreen cleanup) and the
  `marble*` helpers in `src/shared/challenges.ts`.
Record findings and fixes here; drop "needs review" once it passes.

| Puzzle | Why next | Model additions | Proof |
|---|---|---|---|
| **Marble run** | Uses phone tilt where available, with arrow-button and keyboard fallbacks; prints as a table prop | `size` (grid side, 4–7), `allowTilt?: boolean`, `rollSpeed?: number` (1–5) | `{ kind: 'marble', moves: MarbleDir[] }`; engine replays the moves, not the raw sensor stream |

- A small square grid (default 5 × 5, four to seven a side) with a start cell, a goal cell and
  fixed walls. The marble rolls one cell at a time. Keeping the phone tilted continues the roll;
  changing tilt steers it at the next cell. Arrows and keyboard move one cell per press.
  There are no rotatable ramps or **Drop** step.
- **Motion is optional, never required.** Ask for motion permission behind an explicit
  **Enable tilt** button (needed on iOS). If the sensor is missing, permission is denied, or
  no events arrive, fall back to the on-screen arrow buttons and the keyboard and keep the
  same board. Returning the phone near level stops the roll. Arrow buttons always work; keyboard arrows work from
  anywhere on the page but never steal keys from a form field.
- **Stop the screen flipping mid-game.** **Lock rotation** asks for fullscreen where the
  browser requires it, then locks portrait. The installed player app already declares
  portrait in its manifest. If the browser cannot lock (iOS Safari), tilt is mapped through
  the current screen angle so it still points the right way, and the widget asks the player
  to use the phone's own rotation lock. Leaving the puzzle releases the lock and any
  fullscreen we requested.
- **Roll speed is a per-stop setting.** A 1–5 slider (Slowest to Fastest, default Steady)
  sets the milliseconds per cell. Slower speeds make the movement easier to follow on a
  small screen; the animation stays purely visual and the proof is unchanged.
- The same stop code and size always generate the same solvable board. Boards must have a
  route with at least three turns; if random generation cannot find one, a guaranteed fallback
  route is used instead. The Builder shows the solution; the player only sees the board, a
  step counter and **Reset**.
- The proof is the list of directions the marble took, e.g.
  `{ kind: 'marble', moves: ['right', 'down', 'left', 'down', 'right'] }`. The engine replays
  those single-cell steps on the generated board, so a crafted proof cannot skip the puzzle and a flaky
  sensor cannot fail a correct route.
- Provide a clear **Reset** button and a "Blocked — steer another way" note for a move that
  cannot start.
- Printable version: a board with cut-out walls and a marble marker, plus a host card with the
  start/goal and the solution. Reuse the print pack rather than a separate file.

### Shared work

- Extend `ChallengeKind`, `Challenge` and `ALL_ON.challenges`. Missing switches stay on,
  so existing games are unaffected.
- `src/shared/challenges.ts`: add `CHALLENGE_KINDS` entries, `defaultChallenge`, a
  deterministic start state, and a `verify` branch for each proof. Keep proofs small JSON.
- `src/play/Challenge.tsx`: render the new widgets with touch, mouse and keyboard. No new
  route or server endpoint is needed; the proof travels with the existing challenge event.
- Marble run only: request motion behind an explicit button, detect support, and keep the
  touch/keyboard path as the default until it is granted. A denied or missing sensor must
  not block play or change the generated board.
- Builder → stop → **What the link opens**: fields for the new settings and the existing
  live **Try it** panel. Show the solution in the Builder only.
- **Builder → Mini-games** (`/build/minigames`): one playground for every link puzzle. Choose
  a kind, change its title, instructions, seed/stop code and settings (including the marble
  board size, tilt option and ball-speed slider), try the exact widget players see, show the
  verified solution, load settings from a stop, and save the result back to a stop. Saving
  only edits the draft; nothing reaches players until the host publishes. The stop editor's
  **What the link opens** panel exposes the same marble settings.
- Playtest: the existing "Solved the …" action and a **Show solution** helper so a host can
  rehearse on paper.
- `io.ts`: validate the new fields, clamp sizes, drop unknown values, and keep import files
  from older versions working.
- Feature switches: each new kind can be turned off per game; a stop using it then opens
  straight to its clue, as today.
- Accessibility: every puzzle needs a tap-only path and a clear "Ask the Games Master"
  fallback; no puzzle depends on fine timing without an alternative.

### Tests and acceptance

- Unit tests: each puzzle is generated in a solvable state, its solution verifies, wrong
  proofs are rejected, the same code gives the same puzzle, and limits are enforced.
- Engine tests: a stop with each new challenge still follows find → challenge → answer →
  digit → finale, including the offline outbox.
- Playtest and a real phone: solve each new puzzle with touch, then with a keyboard.
- Marble run: test motion granted, motion denied, no sensor and keyboard-only. All four
  paths must show the same solvable board, and motion must never be required to finish.
- Builder: a host can add the puzzle, try it, publish, and players receive it.
- **Done when:** at least two first-wave puzzles are live in a published hunt, the server
  verifies their proofs, and the Builder documents how to solve them for the host.

---

## Feature backlog

### Photo stop: find the stop by scanning the correct photo (BUILT, needs a venue test)

Status: **built 2026-12-02** in PR #4 (branch `feat/games-and-features`), following the design
below:
- **Matcher:** `src/shared/photomatch.ts`, tested with synthetic camera frames in
  `photomatch.test.ts`. Under the default (normal) strictness, every target frame scored at
  least 0.76 against a threshold of 0.70; decoys and empty walls scored at most 0.59.
- **Camera:** `src/components/PhotoScanner.tsx`.
- **Builder:** the checkpoint's Arrival tab (Find a photo), `src/build/PhotoTab.tsx`.
- **Player:** photo mode on the Scan screen.
- **Engine:** `submitPhotoDecoy`.
- **Features:** a "Photo stops" switch.

Checked in Chromium with a fake camera (a framed photo on a wall, rotated and darker): the
decoy cost the wrong-answer penalty, and the target solved the stop.

Still to do:
- **Real phones:** try them at the venue with the real prints. Use the Builder's camera meter
  to tune the strictness.
- **Thumbnails:** Phase 4's API must strip the thumbnails from what players receive.

A new way for a stop to be found: instead of scanning a QR code or tapping an NFC tag, the
player points the camera at the **correct photo**, for example one framed photo among several
on a wall or table ("find the photo of where we first met"). Recognising it counts as
finding the stop, and then the stop carries on as usual (challenge, answer, digit).

**Model**
- New stop type `Photo` (`StopType` in `src/shared/types.ts`, and the lists in
  `Builder.tsx` and `io.ts`).
- `Stop.photo`: `{ target, decoys[] }`. Each entry holds a small numeric fingerprint (`sig`),
  the photo's aspect ratio, and a thumbnail for the Builder only. Players never get the
  image itself; Phase 4's API strips the thumbnails from what players receive.
- Decoys (optional) are the other photos nearby. Scanning one shows "Not that one" and
  records a `wrong` event (the usual wrong-answer penalty). Each decoy is reported once per
  scanning session, so a camera resting on it doesn't pile up penalties.
- A match submits the stop's own code through `submitCode`, so the engine, phases,
  challenges and scoring don't change. The printed code stays as the manual fallback (on the
  back of the frame, or the Games Master unlocks the stop).

**Matching (on the phone, no library, works offline)**
- Considered and rejected: MindAR (unmaintained since January 2024, pulls in TensorFlow.js,
  MediaPipe and a native `canvas` build) and OpenCV.js (about 8 MB).
- Instead, a pure function in `src/shared/photomatch.ts`, unit-testable:
  - The viewfinder shows a frame in the target's aspect ratio ("fit the photo inside
    the frame").
  - Each camera frame is cropped around the guide and tried at a few scales and offsets.
  - Each crop is compared with the fingerprints. A fingerprint combines a 16×16 normalised
    grey image, a 4×4-cell gradient-orientation histogram (HOG-style) and a coarse colour
    layout with the colour cast removed.
  - A match needs a score above a threshold, a clear margin over the runner-up (other
    decoys), and the same result in about 3 frames in a row.
- Tune the thresholds with synthetic tests (photos warped into a camera frame with
  scale, offset, rotation, lighting, colour cast, noise, blur and glare), then confirm on real
  phones.

**Screens**
- **Scan:** when the current stop is a Photo stop, a Photo / QR toggle, defaulting to Photo,
  with the aspect-ratio viewfinder. Keep the manual code box.
- **Clue:** the call to action reads "Found it? Scan the photo".
- **Builder → stop:** a Photo section where you upload the original image file (or a
  straight-on picture cropped to the photo), add decoys, and pick a strictness (relaxed /
  normal / strict). A live **"Try it with the camera"** meter shows scores for the target and
  each decoy, for checking on site, and "Open full screen" lets you test against a laptop
  screen.
- **Setup plan / tag sheet:** Photo stops list "framed photo" as the item instead of a
  QR/NFC tag. The rehearsal includes a photo-match check at each Photo stop.
- **Playtest:** a "Scanned the photo" action.
- **Import/export:** validate `photo` in `io.ts`; the CSV shows the type.

**Risks**
- Glare on glazed frames, low light, and decoys that look alike (similar wedding photos).
  Mitigations: the strictness setting, the on-site camera meter, matte prints or
  non-reflective glass, and the manual code fallback.


### New Mini Games

Status: **First wave built** (see Phase 9). Marble run uses tilt where available and
arrow/keyboard fallbacks. Rhythm knock and Scratch card are playable. Compass lock,
Steady hand, and Shake to charge use phone sensors with on-screen fallbacks. Steady hand
is a rolling ball on a gentle dome: tilt (from how the phone was held when motion started)
pushes it, it never rests, and **Ball movement** (Gentlest to Wildest, the `rollSpeed`
field) sets how hard tilt pushes it and how fast it drifts (`steadyStep` in
`src/shared/challenges.ts`). The camera and location ideas below still need real-phone
testing and proof design.

| Game | First wave? | Why / why later |
|---|---|---|
| Cipher wheel (Caesar / Pigpen) | Yes | Pure logic, tabletop-friendly, no permissions |
| Safe / Cryptex dial | Yes | Reuses the finale idea; touch and drag only |
| Audio Morse / Rhythm knock | **Built: rhythm** | One button; no camera or sensor permission |
| Shake / Rub to Reveal (scratch) | **Built** | Scratch card uses touch and keyboard; Shake to charge uses motion or a button |
| Marble run (tilt, touch fallback) | **Built** | Steerable grid puzzle; tilt where available, arrows and keyboard always work |
| Compass Bearing Lock | **Built** | Generated or chosen bearing, configurable hold and tolerance, orientation sensor or on-screen control |
| Spirit Level / Steady Hand | **Built** | Configurable hold and tolerance, orientation sensor or on-screen sliders |
| Light / Dark Trigger | Later | Camera brightness varies by phone; needs a fallback |
| Wire / Pipe Routing | Later | Larger UI; good candidate after the first wave |
| Frequency Tuner | Later | Hard to make accessible and screen-reader friendly |

Compass Bearing Lock: Using DeviceOrientationEvent, the screen acts as a needle or crosshair. The player must physically turn their body until they face a specific compass heading (e.g., 215° SW) and hold steady for 3 seconds.

Spirit Level / Steady Hand: Using the accelerometer, players tilt their phone to guide a digital marble through a maze or keep a bubble centred inside a ring while walking or standing still. (This is the tilt version; the touch-only Marble run in Phase 9 is the first-wave puzzle.)

Marble Run: A small grid with a start, a goal and walls. Keep the phone tilted to roll, and tilt another way to steer at a junction; on-screen or keyboard arrows move one cell at a time. Generated from the stop code and checked by replaying the direction list, so it also prints as a cut-out table puzzle. Motion is an enhancement, never a requirement.

Shake / Rub to Reveal: Players physically shake the phone to "charge" a dead battery, or rub their finger across the touchscreen like a scratchcard to clear away virtual dirt, frost, or tarnish covering a clue.

Light / Dark Trigger: Using the camera brightness (or ambient light sensor), require the player to cover the camera lens completely ("plunge into darkness") or shine a torch at it to reveal invisible ink.

Audio Morse / Rhythm Tap: Play a short rhythmic beat or Morse code pattern. The player taps a single button in time with the rhythm to mimic the knock on a secret door.

Safe / Cryptex Dial: A rotating combination wheel or vertical tumbler lock. Players drag to align symbols, numbers, or letters based on a physical clue in the environment (e.g., a date on a plaque).

Wire / Pipe Routing: A grid of rotatable tiles where the player must connect a power source or water pipe from point A to point B before a timer runs out or pressure builds.

Frequency Tuner: Two overlapping sine waves on screen. Players use two sliders (frequency and amplitude) to match their wave to a target signal wave, triggering a "signal locked" state.

Caesar / Pigpen Cipher Decoder: Display an encrypted message alongside an interactive cipher wheel or symbol key. The player drags the wheel to find the right shift and types the decoded keyword.

### Smart sensor treasure hunt (future hardware option)

Status: **idea only**. Explore after the shared backend and a venue pilot. The current
player PWA has no automatic BLE or UWB scanning. Keep QR/NFC links and manual codes as
fallbacks; the existing phone-tapped NFC tags need no hub.

**Progress and pacing**
- Give each contestant or team a numbered BLE badge or wristband in their kit. Fixed
  receivers at checkpoints could associate arrivals with that issued device without
  relying on the player's phone. UWB tags and anchors are another option if a venue pilot
  shows that BLE proximity is too imprecise. Decide whether the game needs individual or
  team attribution before buying devices.
- Alternatively, fixed BLE beacons or UWB anchors at checkpoints could be detected by a
  compatible native phone app. A browser PWA cannot silently range beacons in the
  background. Either design could record arrivals and trigger stall hints; test accuracy
  on site before treating proximity as proof of arrival or using it for rankings.
- Zigbee contact, tilt or vibration sensors on boxes, books and drawers could confirm that
  a prop was opened, prompt a reset between teams or cue audio.
- Pressure mats and infrared break beams could confirm a route or count traffic. They
  detect an interaction, not which team caused it, unless paired with a team check-in.

**Traps and zones**
- PIR motion or beam sensors could trigger a virtual penalty, timer, audio cue or lighting
  effect. Sound-level and light sensors could support a quiet or dark-room puzzle.
- Outdoor GPS zones could provide a timed challenge or alter the digital map and clues.
  Indoor Wi-Fi signal strength is too variable to make a precise boundary without a venue
  pilot. Offer a manual fallback when location permission or signal is unavailable.
- Keep all effects optional and safe: no lasers aimed at people, darkness in occupied
  routes, blocked exits or automatic locks on anything needed for escape. Any reward-box
  lock needs a manual release and Games Master override.

**Activation points**
- Passive NFC/RFID tokens in keys, coins or lanterns could be tapped on a phone or a fixed
  reader to prove possession and reveal the next clue.
- Reed switches could detect a magnetic prop at a marked spot; temperature, humidity or
  capacitive-touch sensors could make simple physical puzzles. A hub could then cue a
  projector, sound or non-essential prop mechanism.

**Architecture to investigate**
- Run a local hub such as Home Assistant or Node-RED on a mini PC or Raspberry Pi. Connect
  Zigbee/Z-Wave devices through a coordinator and ESP32 devices over local Wi-Fi/MQTT;
  use local rules for immediate light, sound and prop feedback.
- Send validated sensor events from the hub to the game API. Associate each event with a
  stop and, where needed, a team check-in; record it once with a cooldown, then let the
  existing game engine apply points, hints or unlocks. Provide hub-offline behaviour and
  a Games Master manual override.
- Pilot one sensor-backed stop at the venue before choosing hardware, thresholds, power,
  placement or whether a native companion app is justified. Document consent and data
  retention if player location or movement is recorded.
- If badges or wristbands are issued, track device-to-team assignment, battery checks,
  spares, lost-device handling and collection at the end. Let the Games Master correct
  missed or misattributed check-ins.

### Builder: New Game and per-game features (DONE)

Status: **built 2026-12-02** on branch `feat/games-and-features` (`src/shared/features.ts`, `src/shared/games.ts`, `src/build/Games.tsx`, the multi-game store in `src/shared/store.ts`; tests in `src/shared/features.test.ts`). The design below is what was built. The Playtest and Setup plan screens still show every trigger type; they read the draft as is.
Decided: several games side by side, switchable (not "replace the current game").

**Games**
- Store each game separately: an index key (`cluehunt.games.v1`: active id plus a list of
  `{id, title, createdAt}`) and one key per game holding today's `DB`. Migrate the existing
  `cluehunt.db.v1` into the first game.
- The open game is the one players and the Games Master use on this device. Listen for
  `storage` events on the index too.
- Builder: a game switcher in the header, **New game** (blank / copy of current / Sedgeford
  sample), and a Games page (open, rename via Settings → Title, delete; you can't delete
  the last game).
- Blank game: one QR stop plus the finale, suggested quick messages, no teams. Generate the
  setup items and rehearsal checks from the stops (export `seedSetup` and `seedRehearsal`
  with every status set to "Not placed"). Copy: the draft, teams, kit (unpacked) and fresh
  setup items; no events.

**Features** (`Hunt.features`, published with the hunt, in import/export; default all on)
- Triggers: QR, NFC, Live staff, Hidden cache.
- Mini-games: hold button, switches, jigsaw, sequence.
- Answers after finding, hints, hot or cold, leaderboard, teams (off = solo only), phases,
  starter key, cryptex finale (off: `finaleIndex` returns -1, so the last stop is an ordinary
  stop and there are no digits), AR toast.
- Applied through an `effectiveHunt()` inside `liveHunt()`, so the engine and the player app
  agree. It strips challenges of disabled kinds, hot or cold, answers, digits and phases.
- Player app: hide the Hot/Cold and Ranks tabs, the QR camera and NFC card on Scan, the
  starter key and team mode on Join, hints on Clue, and the AR link on Finale.
  `revealHint` and `joinHunt` enforce the same rules.
- Builder: a Features tab. Filter the stop types, challenge kinds and fields, and hide the
  Phases tab and hint costs. Warn when stops use something that's switched off. The Games
  Master hides "Grant hint" and "Hot/cold now" accordingly.

### Event day moves to the Games Master (2026-12-09)

Hosts, date, hunt window, hunt length and the hide-top-three time are about the day, not the
hunt design, so they now live in **Games Master → Event day** (`/gm/:slug/day`, `src/gm/EventDay.tsx`).
- **Storage:** a `day` event in the live session (`gm.setDay`), whose data is `E.EventDay`; the latest
  wins (`E.eventDay`). It syncs to phones like `reveal` (a public kind) and needs no publish or migration.
  The server keeps only checked values (`E.cleanDay`: HH:MM times, a 0–1440 minute length) and only in
  the live session. **Start a new run** keeps `day` events (server `resetLive`, store `resetLive`).
- **Fallback:** until the Games Master saves, `E.dayFromHunt` reads the old `hunt.couple/date/windowStart/
  windowEnd/hideTopAfter/timeLimitMin`, so published hunts behave as before. Those fields stay in hunt
  files; new games start with them blank. Before joining, the preview (`/api/play/:slug`) and the public
  game lookup write the latest day into the hunt (`withEventDay`).
- **Defaults:** every value optional. No window, no limit; the top three are hidden 15 minutes before the
  window ends (`E.hideTopAt`), never with no window, until Reveal results.
- **Readers:** leaderboard (`E.topThreeHidden`), phone countdown, Join and About, print packs
  (`PackInput.day`), Playtest timing, Setup plan and the GM header. Builder → Settings → Event day
  was removed; `/build/:slug/event` redirects to the GM page.

### The checkpoint editor's Overview (2026-12-22)

- **Editor:** `src/build/CheckpointEditor.tsx` (the page, its rows and tabs, a phone's screens), with the
  fields it's made of in `src/build/CheckpointFields.tsx` (moved from `Builder.tsx`, unchanged).
- **Teams:** the separate team form is gone. Each part is given to a team or cleared on its own
  (`src/shared/teamParts.ts`). What's stored is the same `ClueSetOverride`, so there's no data change.
- **Needs:** `src/shared/checkpointInfo.ts` says what each checkpoint lacks, in the list and on the page,
  in place of the banner above the editor. **Issues** still lists everything.
- **Rollback:** no data or schema change, so redeploy the image before it, or revert the PR. `main` before
  it was commit `2317ddd` (tag `before-checkpoint-editor-redesign`).

### The checkpoint editor as steps (2026-12-31)

- **Two tabs** replace Overview, Arrival, At the checkpoint and Placement: **What players do** (numbered
  steps, only the ones in use, one open at a time) and **Hiding and printing** (code and tags, spot, map).
  A phone shows both as one list. All in `src/build/CheckpointEditor.tsx`.
- **Links** from Issues, Puzzles and Teams still say `arrival`, `activity` or `place`; `stepFor` turns
  each into the step it's about.
- **Mini-games** are chosen from a list (`src/build/GamePicker.tsx`). **Puzzles** have a line for the default and
  each team; changing the default's changes the teams that follow it (`chooseDefaultPuzzle`).
- **Rollback:** no data or schema change, so redeploy the image before it, or revert the PR.

### Tags, filters and sorting in Your games (2026-12-24)

- **Storage:** `games.tags`, a JSON list of strings (migration `018_game_tags`). They belong to the game,
  not the hunt: shared by everyone on it, and never in drafts, versions, hunt files or what phones get.
  Set with `PUT /api/organiser/games/:slug/tags` (owners and editors; not with an API key).
- **The list:** `src/shared/gameList.ts` cleans tags, and searches, filters and sorts;
  `src/build/GameListControls.tsx` is the row above the list. All in the browser: the server still
  sends every game. The default order is now recently edited (it was oldest first).
- **Rollback:** the column is additive, and older images ignore it.

## Organisations (multi-tenant), from 2026-12-29

Cluehunt will host several organisations (families, clubs, Scout Groups, charities, companies),
and none may see another's data. The plan is the Claude Doc "Cluehunt: accounts, organisations
and admin oversight". Separation is enforced twice: by the app's own checks, and by Postgres
row-level security. Each phase is its own PR and release; games keep running through all of
them, apart from the few seconds of API restart in each deploy.

| # | Phase | Rollback |
| --- | --- | --- |
| 0 | Every organiser query runs in `asOrganiser` (`server/scope.ts`); route sweep test (`server/scope.test.ts`) | Image tag |
| 1 | Organisation tables; an optional `org_id` on games, Workshop puzzles, pictures and API keys, filled for existing rows and by triggers for new ones. Rows under a game belong through it. Nothing enforced | Image tag |
| 2 | The app checks organisations: games by membership or Guest access, Workshop and API keys per organisation (2a); organiser-only pictures behind sign-in (2b). People lookup moves to phase 4 | Image tag |
| 3 | Row-level security. Organiser routes switch to a role that can't bypass it; players, sign-in and admin lists stay on the database login | Clear `CLUEHUNT_RLS` and restart, or image tag |
| 3b | `org_id` becomes required | Image tag |
| 4 | Invites, organisation roles and page, suspend, sign out everywhere, activity log | Image tag |
| 5 | Admin oversight, support visits, bin, second sign-in step games lists for many games, limits, export and deletion, young people setting (5a–5h, done) | Image tag |
| 6 | Several live runs of one game (its own plan; never while a game is live) | Own plan |

Rules for every phase:

- **Migrations only add.** The old API keeps serving while `migrate` runs, so it must work on the
  new schema; a new column starts optional and is filled in automatically.
- **Links don't change.** Game links, join codes, QR codes, NFC tags and player sign-ins stay as
  they are; players never need an account.
- **Phase 3's lock is turned on at a quiet time,** never during a live hunt. The code ships with it off.
  Rolling back by image tag still works: the login owns the tables, so older code isn't bound.
- **Pictures players see stay public.** Anything a published version uses keeps its random link.

### Phase 0: scoped organiser queries (2026-12-29)

- **What:** every route under `/api/organiser/*` runs its queries in one transaction that first sets
  `cluehunt.organiser_id` (transaction-local, so a pooled connection never carries it on). Nothing
  reads it yet. Only the sign-in lookups (session cookie, API key) still use the pool directly;
  they become narrow exceptions in phase 3, as do the public, play and admin routes.
- **Tests:** `server/scope.test.ts` takes every route under `/organiser/games/:slug` from the app's
  route table and tries it as an organiser who isn't on the game: each must answer "No such game"
  and leave the game's rows unchanged. A route added later is tried without editing the test.
- **Behaviour:** none changes. Reads that ran outside a transaction (game detail, sync, members,
  export, log, Workshop list) now run inside one.
- **Rollback:** no schema change; redeploy the image before it.

### Phase 1: organisation tables (2026-12-29)

- **Schema (migration `019_organisations`):** `orgs` and `org_members` (role `admin` or `member`), and
  an optional `org_id` on `games`, `workshop_puzzles`, `media` and `api_keys`. Drafts, versions, teams,
  players, events, state, past runs and the log belong to an organisation through their game, so the
  tables live play writes are not changed.
- **Existing rows:** each organiser who owns a game, keeps a Workshop puzzle or picture, or has an API
  key gets an organisation of their own, `org_<their id>`, named after them, with them as admin. A game
  goes to its creator's organisation if they still own it, else its first owner's; a game with no
  owner gets none. Game roles don't change: anyone else on a game is in effect a Guest.
- **New rows:** triggers fill a missing `org_id` from the maker's organisation (made if they have
  none), or for a game's picture from the game. So the API from before the migration, still serving
  while `migrate` runs, gets it filled too. A demo copy keeps the original game's organisation.
- **Behaviour:** none changes; nothing reads `org_id` yet.
- **Tests:** `server/orgs.test.ts` builds a database at migration 018 with the awkward cases (a game
  handed to another owner, an ownerless import, a Games Master with nothing of their own, a leftover
  Workshop picture), migrates it and checks where each row went; then new rows through the app.
- **Rollback:** additive. An older image ignores the new tables, columns and triggers.

### Phase 2a: games, Workshop and API keys by organisation (2026-12-29)

- **Games:** `gameFor` and `myGames` (`server/games.ts`) give an organiser their role on the game, or
  owner on every game of an organisation they are admin of (the agreed decision). Members see only the
  games they are on. After migration 019 each organisation holds only its admin's own games, so no
  one's access changes yet.
- **API keys:** a key carries its organisation (`api_keys.org_id`) and reaches only that organisation's
  games and Workshop, even where its owner is on a game elsewhere. A game made with a key lands in
  the key's organisation.
- **Workshop:** you see your own puzzles and those of your organisations' members. Sharing a game
  with someone doesn't show you their Workshop. Hunts that already copied a puzzle in keep it. (Since
  migration 021 everyone already here is in one default organisation, so they share one Workshop.)
- **Not yet:** organiser-only pictures behind sign-in (phase 2b), and looking up people only in your
  own organisation (phase 4, with invites: until then owners add helpers by email as today).
- **Tests:** `server/orgs.test.ts` (admin, member, Guest and API key cases); `server/workshop.test.ts`.
- **Rollback:** no schema change; redeploy the image before it.

### Phase 2b: organiser-only pictures (2026-12-29)

- **Rule:** a picture players' phones load stays open to anyone with its random link. "Players load
  it" means its link is in the hunt a phone receives: `sealHunt` over each Builder team's version of
  a published hunt (`server/pictureAccess.ts`). Everything else (hiding-spot photos, Sight reference
  photos, a site plan players aren't shown, printables, puzzle files, drafts, the Workshop) loads only
  for an organiser who can open its game, is in its Workshop puzzle's organisation, or can open a game
  whose draft uses it (a copied Workshop puzzle keeps its picture's link). Refused looks like missing.
  Closed pictures are sent `Cache-Control: private`.
- **Schema (migration `020_player_pictures`):** `media.players`, default true, so every existing picture
  and anything the old API inserts during a deploy stays open. New uploads start closed.
- **Opening:** publishing (and importing published versions) opens what the new version shows players.
  `cli migrate` then runs `refreshPictureAccess` on every deploy, before the new API serves: it opens
  and closes every picture by what this image sends phones, over every published version. So the first
  deploy closes the organiser-only pictures, and a later change to `sealHunt` can't leave phones
  without a picture they now get.
- **Scripts:** `push-hunt` sends its key when it checks which pictures the server already has.
- **Tests:** `server/pictureAccess.test.ts`; picture tests in `server/api.test.ts` and
  `server/workshop.test.ts` now sign in.
- **Rollback:** additive. An older image ignores `media.players` and serves every picture openly again.

### One default organisation for everything already here (2026-12-29)

- **Why:** simpler than one organisation per owner (migration 019), and closer to how the site
  worked before organisations. New organisations start empty, made for each club or family that joins.
- **Migration `021_default_organisation`:** makes `org_default` ("Cluehunt"), adds every organiser as
  a **member**, moves every game (ownerless imports too), Workshop puzzle, picture and API key into it,
  and removes the per-owner organisations. Site administrators are members too: an organisation's
  admin opens all its games, which the plan keeps for support visits, so promote someone only on
  purpose (`update org_members set role = 'admin' where …`).
- **Effect:** games as before (members open the games they are on). The Workshop is shared by
  everyone in the default organisation: wider than before phase 2a (people you shared a game with).
- **New accounts** join the default organisation (trigger on `organisers`) until phase 4's invites
  bring people into their own organisations. What someone makes goes to the organisation they run,
  else the oldest they are in.
- **Rollback:** an older image ignores organisations. Undoing the move itself isn't needed for that.
- **To revisit: Workshop puzzles.** Everyone in the default organisation sees every Workshop puzzle,
  answers included (agreed for now, 2026-12-29). Decide later whether puzzles should be private to
  their owner by default, shared per puzzle, or moved into new organisations as people join them.

### Phase 3: the database lock (2026-12-29)

- **What (migration `022_row_level_security`):** row-level security on games, everything under a game,
  pictures and Workshop puzzles, by the same rules as the app's checks. With `CLUEHUNT_RLS=on`, each
  organiser route's transaction switches to the role `cluehunt_organiser` (`server/scope.ts`), which the
  policies bind. So a query the app forgets to check still can't reach another organisation's games.
- **Not bound:** the `cluehunt` login owns the tables, so players' phones, sign-in, admin lists, migrations
  and older images work as before. This replaces the plan's second login: `DATABASE_URL` doesn't change.
- **Not covered:** the lock doesn't filter accounts, sessions, API keys or organisation membership;
  the app's own checks still guard those.
- **Off until set up.** Deploying changes nothing organisers see. To turn it on, at a quiet time:
  1. As the Postgres superuser on the shared server, once (the `cluehunt` login may not make roles):
     `create role cluehunt_organiser nologin; grant cluehunt_organiser to cluehunt;`
  2. In Coolify, paste the new `compose.production.yaml` (it passes `CLUEHUNT_RLS` to `api`) and set
     `CLUEHUNT_RLS=on`.
  3. Redeploy. `migrate` gives the role its access to the tables, on this and every later deploy.
  4. Open the Builder, then check the `api` log says `database lock on for organiser routes`. If it says
     the login can't use the lock, step 1 or 3 is missing; the app carries on without it.
- **Tests:** `server/rls.test.ts`, including a database laid out like production's (schema `cluehunt`, a
  login that can't make roles). All API tests run with the lock on.
- **Rollback:** clear `CLUEHUNT_RLS` and restart `api`. No data changes.

### Phase 3b: an organisation is required (2026-12-29)

- **Migration `023_org_required`:** `org_id` can no longer be empty on games, Workshop puzzles, pictures and
  API keys. So a row can't slip past the checks by belonging to nobody, and every API key is held to one
  organisation. A game imported with no owner goes to the default organisation, as do its pictures.
- **Behaviour:** none changes for organisers or players.
- **Tests:** `server/orgs.test.ts` (rows made without an organisation before and after the migration).
- **Rollback:** image tag. Older images don't name an organisation; the triggers still fill it in.

### Phase 4a: invites, organisation roles and the organisation page (2026-12-29)

- **Roles:** an organisation's **admins** open every game in it and manage its people; **members** make games,
  open the ones they're on and share its Workshop. A **Guest** is on a game but not in its organisation.
  Guests can't make games, Workshop puzzles or API keys, copy a game, or invite anyone.
- **Invites (migration `024_invites`, `server/orgs.ts`):** a one-use emailed link, for 7 days and one email
  address; only its hash is stored. Admins invite to the organisation; game owners add people by email in
  Builder → Settings → Sharing. Someone in the organisation is added at once, anyone else is invited
  as a Guest (an organisation can keep that to its admins). Accepting makes the account, or needs a
  sign-in as that email. No reply says whether an email has an account.
- **Organisation page:** `/account/organisation`, for its admins and site administrators: people, roles,
  removal, waiting invites, name. Removing someone takes them off its games and deletes their API keys for
  it; not while they're the only owner of a game. An organisation always keeps an admin once it has one.
- **Site administrators** can always change an organisation's people and admins, to put things right when someone
  leaves or loses their email. That includes making themselves an admin, or inviting themselves, even where it
  has admins (since 2026-12-29); its activity says so. An organisation can have any number of admins.
- **Accounts added in Site settings** still join the default organisation.
- **Not yet:** choosing between organisations (what you make goes to one you're admin of, else the oldest
  you're in). Suspend, sign out everywhere and the activity log are phase 4b.
- **Tests:** `server/invites.test.ts`; the route sweep in `server/scope.test.ts` tries the invite routes too.
- **Rollback:** image tag. Older images ignore invites. A Guest who tries to make a game there gets an error.

### Phase 4b: suspend, sign out everywhere, activity log (2026-12-29)

- **Suspend** (Site settings → Accounts, site administrators; never your own): signs the account out
  everywhere and stops its sign-in, password resets and API keys. Its games carry on for players and for
  everyone else on them. Ending it brings sign-in and keys back.
- **Sign out everywhere:** your own other devices (Account), or any account's (Site settings → Accounts).
  API keys are separate: revoke them, or suspend the account.
- **Activity log (migration `025_suspend_and_activity`, `server/activity.ts`):** invites, roles, removals,
  sharing, making, publishing, deleting and re-linking games, starting, ending and clearing runs, API keys
  and account changes. An organisation's admins read theirs on the Organisation page; site administrators
  read everything in Site settings → Activity. No answers, passwords, messages or players' names. Entries
  go after 12 months. With the database lock on, organiser routes can only add entries, as themselves.
- **Tests:** `server/activity.test.ts`.
- **Rollback:** image tag, but an older image ignores suspension: a suspended account could sign in again.

### Phase 4c: the organisation switcher (2026-12-29)

- **Who sees it:** only people in more than one organisation, in the top bar of every organiser page.
- **What it does:** sets whose Workshop shows, and where new games, Workshop puzzles and API keys go. The
  games lists still show every game they can open, with its organisation's name when there are several.
  The choice is kept on the device and sent as `X-Cluehunt-Org`; the server ignores an organisation they
  aren't in. With none picked: one they run, else the oldest they're in.
- **Tests:** `server/invites.test.ts`.
- **Rollback:** no schema change; image tag.

### Phase 5a: the bin (2026-12-29)

- **Deleting a game** (owners, after typing its link) now puts it in the bin for 30 days. It disappears at once
  for everyone: organisers, phones, join codes, tags, pictures and invites. Its link stays taken.
- **Putting it back:** its owners and its organisation's admins, from **Bin** under Builder → Games. Everything
  returns as it was: link, codes, teams, progress. They can also delete it for good from there.
- **After 30 days** it goes for good, with everything under it. The API checks at start-up and twice a day.
- **How (migration `026_game_bin`, `server/bin.ts`):** `games.deleted_at`, checked in `ROLE_SQL`
  (`server/access.ts`), the published-version query `LATEST`, and the play lookup. A new query that
  reads games another way must check it too.
- **Tests:** `server/bin.test.ts` tries every way in before, during and after.
- **Rollback:** image tag, but an older image shows games in the bin as if they weren't deleted.

### Phase 5b: site administrators' lists (2026-12-29)

- **Site settings → Organisations:** each one's admins, members, games, picture storage and waiting invites, and
  whether the database lock is on. Making one invites its first admin by email (your own email makes you
  its admin). Don't bring in a second organisation until the lock is on and phase 5 is done.
- **Site settings → Games:** every game's name, link, organisation, status, teams, players, storage and owners,
  and whether any is running (look here before deploying). Never its contents. From here a deleted
  game can be put back, and a game whose owners are all gone or suspended given a new owner from
  its organisation, never the administrator themselves.
- **Accounts** shows when each last signed in (migration `027_last_sign_in`).
- **Tests:** `server/oversight.test.ts`.
- **Rollback:** image tag; additive.

### Phase 5c: support visits (2026-12-29)

- **Switched off** until switched on: once phase 5d is live and you've added a passkey, paste the new
  `compose.production.yaml` into Coolify, set `CLUEHUNT_SUPPORT_VISITS=on` and redeploy.
- **What it does:** Site settings → Games → **Support visit** asks for a reason, then shows one hunt for an
  hour: checkpoints with clues and answers, the Builder's issues, every setting, the published version,
  and the diagnostic log with players' names taken out. It only reads.
- **The organisation sees it** in its Activity: who, which game, when, and the reason.
- **How (migration `028_support_visits`, `server/visits.ts`):** its own read route. A visit gives no role on
  the game, so no organiser route opens because of one. The hunt's organiser-only pictures load during
  a visit, uncached.
- **Tests:** `server/visits.test.ts`.
- **Rollback:** clear the setting, or image tag; additive.

### Phase 5d: site administrators' second sign-in step (2026-12-29)

- **What changes:** a site administrator can add passkeys (fingerprint, face or device PIN) under Your
  account. From then on Site settings and support visits ask for one as well as the password, once every
  12 hours on each device. Signing in, their own games, TV sign-in, API keys and players are unchanged.
- **Without a passkey** an administrator keeps their powers, with a reminder they can hide, so the update locks nobody
  out. Support visits need one.
- **Recovery:** ten one-use codes, shown once with the first passkey. If those are lost too, run
  `node dist-server/cli.js second-step reset <email>` in the API container: it removes the account's
  passkeys and codes and signs it out.
- **How (migration `029_second_step`, `server/secondStep.ts`):** `sessionOrganiser` says `siteAdmin: false`
  until the sign-in has confirmed, so every administrator check refuses by itself. WebAuthn is checked by
  `@simplewebauthn/server`. Passkeys belong to the site's address (`CLUEHUNT_PUBLIC_URL`): if the domain
  changes they stop working, so use a recovery code and add new ones.
- **Tests:** `server/secondStep.test.ts`, with a software passkey.
- **Rollback:** image tag; additive. An older image asks for the password only.

### Phase 5e: games lists by organisation, and for many games (2026-12-29)

- **Your games** (Builder and Games Master), for someone in several organisations: shows the one picked in the
  top bar, or **All organisations**. A live or paused game always shows, whichever is picked, and so does a game
  they're only a guest on.
- **The All choice is on the list, not in the top bar.** The switcher always means one organisation, because it
  also decides where new games, Workshop puzzles and API keys go; with All there, saving a puzzle from the
  Builder could share it with the wrong organisation. New game says which organisation it will belong to.
- **Site settings → Games:** search, organisation, status (also in the bin, and needs an owner), and sorting by
  running first, newest, last activity, name, status or storage; 50 to a page. The count of running games
  covers every game, whatever is picked. Each shows its last activity: a game left live overnight still
  counts as running, so look at both before deploying.
- **How:** `src/shared/siteGames.ts` picks the page on the server, `gamesInOrg` in `src/shared/gameList.ts` in the
  browser. The server still reads every game's row and run status to count the running ones; only the page
  is sent. Your games are still all sent and filtered in the browser.
- **Tests:** `server/oversight.test.ts`, `src/shared/gameList.test.ts`.
- **Rollback:** no schema change; image tag.

### Phase 5f: limits (2026-12-29)

- **What:** each organisation can have a limit on people, games, and pictures and PDFs. Site administrators set
  them under Site settings → Organisations → **Limits**; empty is no limit. The organisation's admins see what
  they use on their Organisation page.
- **New organisations** start with 30 people, 30 games and 500 MB (`src/shared/limits.ts`). Organisations from
  before this, the default one included, have none.
- **Only adding is refused:** making, importing, copying or restoring a game, uploading, inviting and joining.
  Nothing is ever removed, and a live or paused game can always store a picture and be put back.
- **What counts:** members and people invited to join (not guests); games outside the bin; every stored
  picture and PDF, including those of games in the bin and, for 30 days, ones nothing uses any more. Accounts a site administrator adds join the default organisation whatever its limit.
- **How (migration `030_org_limits`, `server/limits.ts`):** `cluehunt_org_room` counts as the owner, so the
  database lock can't hide games from it, and makes others adding to the same organisation wait their turn.
- **Tests:** `server/limits.test.ts`.
- **Rollback:** image tag; additive. An older image ignores limits.

### Phase 5g: export and deletion of an organisation (2026-12-29)

- **Export:** an organisation's admins get **Download everything** on their Organisation page: a ZIP of every hunt
  (as hunt files the Builder imports), published versions, teams, players, play and results, Workshop puzzles,
  people, invites and activity. No passwords, API keys, invite links or phones' sign-ins. Site administrators
  can't, since it holds every answer. Each download is in the organisation's activity. One who needs it can
  make themselves an admin first (see phase 4a), which the activity shows.
- **Kept small on the server:** the ZIP is written as it's sent, one at a time across the site. A game with over 20 MB
  of pictures has them beside its hunt file, not inside it.
- **Deleting:** the admin asks, typing the name, which changes nothing by itself. A site administrator sees that
  under Site settings → Organisations and presses **Delete**, typing the name too (they can also do it unasked,
  for an abandoned one). It's refused while a hunt in it is live or paused. Its games go to the bin at once.
- **For 30 days** nothing can be added, and **Keep it** puts back exactly the games that went with it. Then the API
  (at start-up and twice a day) removes it for good: games, players, pictures, puzzles, keys, invites, activity.
- **Staying behind:** people's accounts, and pictures another organisation's hunt or Workshop uses, which pass to it.
  Database backups hold deleted data until they expire. The default organisation can't be deleted.
- **How (migration `031_org_closing`):** `server/orgExport.ts`, `server/zipStream.ts`, `server/orgClose.ts`.
- **Tests:** `server/orgClose.test.ts`.
- **Rollback:** image tag; additive. An older image shows the organisation as usual, with its games in the bin,
  and would empty that bin after 30 days.

### Phase 5h: the young people setting (2026-12-29)

- **What:** a setting on each organisation, for Scouts, schools and youth groups. Off for organisations already
  here. A site administrator can turn it on when making one; its own admins can turn it on and adjust it on
  the Organisation page, but only a site administrator turns it off.
- **Adults and young people:** accounts are the adults, players are the young people. No ages are kept, and nothing
  checks them: accepting an invite there asks the person to confirm they're 18 or over.
- **When it's on:**
  - The join page asks for a nickname. Nobody joins or starts alone.
  - A hunt needs two active accounts that can run it (owner, editor, Games Master or organisation admin)
    before its first start. The organisation can choose a warning instead.
  - Phones share where they are only after an organisation admin allows it for that hunt, with a reason, which
    its activity shows. The radar still works; the server keeps its distances and bearings until they're erased.
  - Names, messages and locations are erased once a team has been quiet for the organisation's number of days
    (30 unless changed), counted by team so a trail that never ends doesn't keep them for ever. Teams become
    "Team 1", players "Player 1"; scores stay. Past results and the diagnostic log are covered. The API does this
    when it starts and twice a day.
- **For every organisation:** its admins can find a player by name and erase them. Announcements to everyone
  aren't changed. The Games Master's log says who wrote each message.
- **Not covered:** database backups and ZIPs already downloaded; a phone's or organiser's own copy until it next
  connects; names typed as wrong answers.
- **How (migration `032_young_people`):** `server/young.ts`, `src/shared/young.ts`. Rules are checked on the server.
  Changed events get a new `seq`, so organisers' devices fetch them again.
- **Tests:** `server/young.test.ts`.
- **Rollback:** image tag; additive. An older image ignores the setting and erases nothing.

### After phase 5: account emails, unused pictures, deletion requests (2026-12-29)

- **Another email for an account** (Site settings → Accounts → **Email**, site administrators): for someone who has
  lost theirs. Games, roles and password stay; the account is signed out, its owner gets a link at the new
  address to set a password, and the old address gets a note. A passkey, if they had one, is still needed.
- **Unused pictures:** a picture or PDF nothing has used for 30 days in a row is deleted, which frees storage. "Used"
  is its id anywhere in the database: drafts, every published version, the Workshop, setup lists, and games in
  the bin. The API checks when it starts and twice a day (`server/unusedPictures.ts`, migration
  `033_unused_pictures`). Nothing goes in the first 30 days after this is deployed.
- **A request to delete an organisation** is emailed to every other site administrator.
- **Tests:** `server/accountFixes.test.ts`.
- **Rollback:** image tag; additive. Deleted pictures come back only from a database backup.

### Fewer ways to test: Preview and Test run (2026-12-30)

- **Preview** was Playtest. **Test run** was Test mode (or Dry run). Their addresses are unchanged.
- **Rehearsal is gone:** Setup already scans each code and reads GPS, and a test run plays the rest. Its signal check
  moved to the Setup walk: optional, saved on the setup item (`signal`), shown in the setup list. `/gm/<slug>/rehearsal`
  opens Setup.
- **Kept:** the `rehearsal` checks and `rehearsal_notes` in `game_state`, and the API that carries them, so nothing
  recorded is lost and an older image still works. The notes are the tester comments on Test run.
- **Rollback:** image tag; no migration. An older image ignores `signal`.

### Seven choices instead of about 35 switches (2026-12-30)

- **Settings → How it plays** (was Features, same address) keeps answers, hints, hot or cold, teams, leaderboard, starter
  key and phases. The lock at the end is on Goal.
- **Worked out** (`featuresOf`): NFC, staff, cache, photo and sight from the checkpoints' types; every mini-game is always
  on. QR is on when a checkpoint needs it. A hunt that may use the scanner another way (spare cards at Photo and Sight
  checkpoints, a QR tangram's answer) keeps the QR setting it was saved with.
- **AR toast is gone:** it opened a "still to be picked" message.
- **Rollback:** image tag; no migration. The old switches stay in saved hunts (`savedFeatures`) and are still turned on
  as checkpoints are given a type, so an older image works. A mini-game someone had switched off is skipped there.

### Help, About, version and privacy notice (2026-12-30)

- **Pages** (`src/Info.tsx`): `/help`, `/about` and `/privacy`, public and without the organisers' bar. The notice is
  modelled on Selecta's and lists what this app stores, shares and deletes; keep it true when those change.
- **Version:** `package.json`'s first two numbers, then the publish workflow's run number, passed to the Dockerfile as
  `APP_BUILD` with `APP_COMMIT`. Both images get the same values, so they still share one build. Without them: `1.0-dev`.
- **Who runs the site:** `site_settings.privacy` (migration 034), set in Site settings → Privacy. Blank at first, and not
  in the code because the repository is public.
- **After the first deploy:** fill in Site settings → Privacy. Until then the notice says to ask whoever invited you.
- **Rollback:** image tag; the migration only adds a column, which an older image ignores.

### Any text answers (2026-12-31)

- A question's **How to match it** has **Any text** (`match: 'any'`, `value: ''`): anything but a blank is right. A digit or
  letter there is sealed with a fixed key, as there's no answer to seal it with. A scanned code never answers it.
- **Rollback:** no migration, but an older image treats it as an exact match with a blank answer, which nobody can get
  right. Change those checkpoints and publish before going back.

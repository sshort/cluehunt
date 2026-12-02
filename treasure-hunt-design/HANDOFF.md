# Treasure Hunt App: Design Handoff

UI designs for a wedding-venue treasure hunt: participant PWA, Builder (authoring), Games Master (live ops), plus testing and setup tools.
Use alongside `../Treasure_Hunt_Master.md` (the original plan).

## About the design files (`designs/*.dc.html`)
- They're **visual references, not production code.** Each file is one screen: layout, copy, colours, spacing and sample data.
- They need the canvas editor's runtime (`support.js`), so they won't open on their own in a browser. Read them as HTML/CSS.
- `{{name}}` placeholders, `<sc-for>` (loop) and `<sc-if>` (conditional) are template syntax. The `<script data-dc-script>` block at the bottom of each file holds sample data and simple state.
- `[BRACKETED TEXT]` marks content that's still to be decided (couple names, date, stops 4–5, exact spots).

## Screens
| File | App | Screen |
|---|---|---|
| Main.dc.html | Player (phone) | Join: starter key / Starter QR, name, solo or team code |
| Clue.dc.html | Player | Current stop: clue, answer, tiered hints, digits collected |
| Scan.dc.html | Player | QR camera, NFC tap prompt, manual code fallback |
| Radar.dc.html | Player | **Hot or cold meter** (Geiger-style dial): ping for distance band, outdoor stops only. File name kept from the old "Radar" |
| Ranks.dc.html | Player | Leaderboard (teams/players) |
| Finale.dc.html | Player | Cryptex: 4 digit wheels, combination check |
| Builder.dc.html | Builder (desktop) | Section tabs; stop list + stop editor with tabs: Clue & answer, QR & NFC, Hints, Placement (incl. Hot or cold settings) |
| Playtest.dc.html | Builder | Tabletop playtest: simulate triggers, timing, score, notes |
| SetupPlan.dc.html | Builder | Setup plan: items/spots/owners/status, kit list, crew routes |
| GamesMaster.dc.html | Games Master (desktop) | Live console: teams, overrides, map, announcements, audit log |
| DryRun.dc.html | Games Master | Test mode + dry-run report |
| Rehearsal.dc.html | Phone | On-site tech rehearsal checklist |
| SetupWalk.dc.html | Phone | Setup walkthrough: place → scan to register → **set GPS coordinates** → photo |

## Design tokens
- Fonts: Fraunces (display), Inter (UI), both from Google Fonts
- Background `#F5F3EE`, card `#FFFFFF`, border `#DDD8CC`, ink `#1F2A24`, muted text `#5B6660`
- Primary green `#2F6B4F` (hover `#1F4A36`, tint `#E4EFE8`)
- Brass/gold for digits and finale: fill `#E9D9B4`, text `#5E4210`, accent `#E3B861`
- Error `#A3402D` on `#FBF1EE`; warning `#5E4210` on `#F3E6C6`
- Radius: 8–10 px controls, 12–16 px cards. Touch targets ≥ 44 px.

## Decisions made
- **Platform:** the player app is a mobile-first PWA, so guests install nothing. Builder and Games Master are responsive web apps.
- **No Bluetooth beacons.** Ruled out: a PWA can't scan beacons, and a native app is too much friction for wedding guests.
- **Links and challenges:** every trigger item (QR card, NFC tag, plaque) carries one link, `https://<domain>/t/<CODE>`. In the Builder (QR & NFC tab → "What the link opens") a stop can open straight to the clue, or to a **challenge that must be solved before the stop proceeds**: a press-and-hold button, a switch puzzle, a jigsaw (tap to swap; picture URL or a generated one) or a sequence game. Puzzles are generated from the stop code; the player's moves are sent as a proof and the server replays them, so a challenge can't be skipped. The setup plan shows each item's link, QR, NFC and challenge, and prints a QR & NFC tag sheet.
- **Phases (time-based activation):** a phase groups stops and has an optional start and end (date and time) plus optional daily windows: one or more a day, which may run past midnight (e.g. 18:00–19:45 and 20:00–23:00 around the speeches). While a phase is closed, its QR / NFC links (even for guests who haven't joined), clues, answers, challenges, hints and the cryptex show the phase's message: before it opens, between windows, or after it has closed, with the next opening time and a countdown. A link left open carries on by itself when the phase opens. Stops with no phase are always active. The Games Master sees each phase's status and how many teams are waiting. Dry runs and tabletop playtests ignore phase times.
- **Import / export:** the Builder exports the draft as a hunt file (JSON: stops, clues, answers, hints, codes, challenges, placement, hot-or-cold, scoring; optionally the setup plan and kit list without photos) and a stops CSV. Imports are validated, filled with defaults, and replace the draft only; publishing makes them live.
- **NFC:** tags (NTAG213; on-metal tags on metal surfaces) hold a plain URL, e.g. `https://<domain>/t/GRD-03`. The phone's OS opens it, so no Web NFC is needed to play. Tags are written with a free app (e.g. NFC Tools), and the Builder offers "Copy link" and a write QR. Every NFC stop also has a QR code and a printed short code as fallbacks.
- **Hot or cold meter (formerly "Radar"):** GPS only, outdoor stops only. It shows **distance, never direction**: a Geiger-counter dial with zones Cold (>60 m), Warm (~30 m), Hot (~15 m) and In the area. "In the area" means "use the clue now."
  - **Free:** it doesn't count as a hint and costs no points. Pings are counted for the Games Master and as a leaderboard tiebreaker ("fewest pings").
  - **Unlocks after a delay:** available only after a team has spent N minutes at a stop (default 4, set per stop). The Games Master can unlock it early for a team.
  - **Pings, not live tracking:** each ping shows for 20 s, then a 60 s cooldown. States: locked, ready, showing, cooldown. Ping history and "warmer/colder than last ping" are shown.
  - **Readings:** smooth GPS over a few seconds. If the reported accuracy is worse than the zone size, say so and point to the clue.
  - **Motion and sound:** the needle jitter and LED blink rate rise with closeness (about 24, 55, 130 and 300 clicks/min). Optional click sounds via Web Audio, started on a user tap. Vibration via `navigator.vibrate` works on Android only (iOS Safari doesn't support it). Honour `prefers-reduced-motion`.
  - **Builder settings per stop:** on/off, unlock delay, target circle radius.
- **Maps:** use the venue site plan as an image with pins and zones, not street map tiles. Players see only found stops and the current zone (no spoilers); the Games Master sees everything.
- **Images:** the couple's or venue's own photos only, compressed to about 100–200 KB. Use them on Join, clue cards (cropped-detail clues, "find me" photos) and the finale. No images on Scan, Hot or cold, or Ranks.

## Architecture
- **One shared backend:** the organiser's existing cloud server running Postgres, plus a TypeScript API service (see Tech stack). The apps never talk to each other directly.
- **Builder** saves drafts and publishes **immutable hunt versions**. Live play always runs against a published version.
- **Player app** sends trigger scans and answers. The **server** validates answers and unlock order, so answers are never sent to the client ahead of time.
- **Progress as events:** solved, hint used, wrong attempt and override are stored as timestamped events. Score, digits and the leaderboard are derived from them. Team members share one team state.
- **Games Master** subscribes to realtime changes. Overrides (unlock, grant hint, message, pause, waves, announcements) are events too, pushed to players and written to the audit log.
- **Offline:** the PWA caches the current clue and queues submissions until it's back online. Manual codes go through the same validation as scans. See "Poor signal" below.
- **Poor signal (links and mini-games):**
  - *Links:* every page, including `/t/<CODE>`, is the same app shell. A service worker caches it the first time a guest opens the hunt with signal, so a QR or NFC link later opens from the phone in a dead spot. Page loads try the network for 2.5 s at most and then use the cached copy (a weak connection is worse than none). The hard limit: a guest who has never opened the site and scans in a dead spot gets the browser's offline error, so **everyone joins at the reception on the venue Wi-Fi**, and every tag has a printed code to type later.
  - *Browser:* iOS keeps Safari and home-screen apps in separate storage, and NFC links open in Safari. So iPhone/iPad players join and play in Safari, and the app doesn't offer them the player app. On Android (where tag links open the installed app) the player app can be installed from Join or a dismissible banner; Builder and Games Master can be installed on any device (see README "Install as apps").
  - *Mini-games:* generated from the stop code and run entirely on the phone. The result is a proof (the moves) that goes in the outbox. The phone checks it with the same code for instant feedback, and the server replays it on sync, so solving offline is safe.
  - *Outbox:* scans, challenge proofs, answers and hints are queued as events with a client id (idempotent) and the time on the phone, and sent when signal returns. Phase windows are checked on the phone's clock, and again on the server using the event time (with a small allowance for clock drift). The team sees "saved on this phone, syncing" until the server confirms. If teammates on two phones disagree (both solve offline), the earliest event wins.
  - *Answers offline:* answers aren't sent to the phone in plain text. To check them offline, the clue carries a salted hash of the normalised answer, which gives instant right/wrong feedback that the server confirms on sync. A single-digit answer can be guessed from its hash. For a wedding game that's acceptable; if not, queue the answer and show "will check when back in signal".
  - *Hot or cold:* GPS needs no mobile data (it's satellite). Only the first fix is slower without signal.
  - *Pictures:* jigsaw images and fonts are cached on first load. Pictures hosted elsewhere must allow caching, or be uploaded to the hunt's file store.
  - *Planning:* the tech rehearsal measures signal at every stop. Dead spots are fine for the hunt itself, but the Games Master can't see progress there until teams move on, and "Message the Games Master" queues too. Avoid a dead spot for a Live-staff stop or the finale.
- **Test mode:** test sessions and teams are flagged and excluded from live data, with a "Clear test data" action before the event.
- **GPS while building:** the Builder's **route walk** (phone) goes through the stops in order and sets each stop's GPS location at its hiding spot (it can also be typed in on the Placement tab). Each location records how it was set: route walk, set on site, typed in, or an estimate from the site plan, which doesn't count as set. That location is the hot-or-cold target.
- **Setup:** "scan to register" links a physical item to its stop. **Setting GPS coordinates is its own, important setup step:** if the stop was located while building, crew **confirm** it: a reading within tolerance (15–40 m depending on accuracy) is confirmed; a reading further away asks crew to choose "it's here, use this position" or "I moved it, retake". If it was never located, crew are asked to set it. Changed locations need a publish; the setup plan says so. crew stand at the hiding spot and save a smoothed reading (lat/lng, accuracy, timestamp). For hot-or-cold stops it is required, since that reading becomes the meter's target; the setup plan flags any hot-or-cold stop still missing GPS, or with accuracy worse than its radius. Indoor items may skip it. A photo is then taken and reused as the "find me" hint and for pack-down.

## Tech stack (v1, to be refined later)
| Area | Choice | Notes |
|---|---|---|
| Repo | One TypeScript web app with routes `/play`, `/build`, `/gm` (plus `/setup`, `/test` modes) | Shared components and types; one deploy. Split later if needed. |
| Frontend | React + Vite + TypeScript; PWA plugin (e.g. `vite-plugin-pwa`) for service worker and offline cache | Mobile-first for `/play`; desktop/tablet layouts for `/build` and `/gm` |
| Styling | CSS variables from the design tokens above (Tailwind optional) | Fonts: Fraunces + Inter |
| Database | **Existing self-managed Postgres** on the organiser's cloud server | Schema migrations in the repo (e.g. Drizzle ORM or Kysely + migration tool). Separate database/schema for this app. |
| API | Node + TypeScript API service (Fastify or Hono) on the same server, behind a reverse proxy with HTTPS | All game logic here: answer validation, unlock order, scoring, overrides. Never trust the client. Share types with the front end. |
| Realtime | Server-Sent Events (or WebSockets) from the API; Postgres `LISTEN/NOTIFY` triggers fan-out | Channels per team (player) and per hunt session (Games Master) |
| Guest auth | No accounts. Joining with starter key/team code returns a signed session token (e.g. JWT or signed cookie) bound to player + team | Re-join flow if a phone is lost or changed |
| Organiser auth | Email/password or magic link via a standard auth library; roles: owner, editor, games master, crew | Crew role only sees setup mode |
| File storage | Server disk folder or S3-compatible bucket (photos, AR links, print files) | Compress images on upload (~100–200 KB) |
| Hosting | Front end: static build served by the same server's reverse proxy (or Vercel/Netlify/Cloudflare Pages). API: process manager (systemd/pm2) or Docker on the server. | Decide once the server's current setup is known |
| QR scanning | Native `BarcodeDetector` where available, with a JS decoder library as fallback | Must work in iOS Safari; always keep the manual-code input |
| QR generation | A styled-QR library (colours, logo, SVG/PNG/PDF export) | For the Builder's QR designer and print sheets |
| NFC | No in-app NFC needed. Tags hold `https://<domain>/t/<CODE>` | Optional Web NFC write button on Android Chrome only |
| Location | Browser Geolocation API (`watchPosition`, use `accuracy`) | Hot or cold meter on outdoor stops only |
| Maps | Site-plan image plus an SVG overlay for pins and zones | Upgrade to a pan/zoom library only if needed |
| AR | An external hosted no-code WebAR platform (e.g. MyWebAR), launched by link from the clue | **8th Wall is no longer available as a hosted service** (shut down Feb 2026; engine open-sourced). Pick the platform after an on-site device test. |
| Domain | A short custom domain for tag and QR links | Printed links can't change, so redirect through `/t/<CODE>` |

Open stack decisions: how the server is currently set up (Node? Docker? Nginx/Caddy?), the WebAR platform, the domain name.

### Event-day reliability (self-hosted)
- HTTPS certificate valid on the hunt domain; auto-renewal checked the week before.
- API auto-restarts on crash; health-check endpoint monitored.
- Database backup taken before the event; restore tested once.
- Load test with ~150 simulated phones during the dry run.
- Fallback if the server is down: Games Master manual unlocks plus a paper copy of the digits at the bar.

## Data model (starting point)
Hunt, HuntVersion, Phase (name, start/end, daily windows[], before/between/after messages), Stop (phase, type, location/zone, clue, answer rules, output digit, hints[], fallback code, backup spot, hot-or-cold on/off, unlock delay and radius), Ping (team, stop, band, accuracy, time), Trigger (QR | NFC | AR | staff | cache; code, URL, style), Challenge (button | switches | jigsaw | sequence; settings), Asset, Zone/Map, Player, Team, Session (live | test), Event (progress/override/announcement), SetupItem (stop, spot, owner, status, photo, GPS), CrewRoute, KitItem.

## Open items (from the plan)
Final stop count and order, exact placements, Stop 4–5 mechanics, staff script, prize, digit-order rule, WebAR platform choice, hunt time window.

To do: a **Photo stop**, found by scanning the correct photo instead of a QR code or NFC tag (design in `docs/BUILD_PLAN.md` → Feature backlog).

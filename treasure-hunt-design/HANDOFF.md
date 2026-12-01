# Treasure Hunt App: Design Handoff

UI designs for a wedding-venue treasure hunt: participant PWA, Builder (authoring), Games Master (live ops), plus testing and setup tools.
Use alongside `Treasure_Hunt_Master.md` (the original plan).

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
| SetupWalk.dc.html | Phone | Setup walkthrough: place → scan to register → photo |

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
- **Offline:** the PWA caches the current clue and queues submissions until it's back online. Manual codes go through the same validation as scans.
- **Test mode:** test sessions and teams are flagged and excluded from live data, with a "Clear test data" action before the event.
- **Setup:** "scan to register" links a physical item to its stop and stores GPS, timestamp and a photo. The photo is reused as the "find me" hint and for pack-down.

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
Hunt, HuntVersion, Phase, Stop (type, location/zone, clue, answer rules, output digit, hints[], fallback code, backup spot, hot-or-cold on/off, unlock delay and radius), Ping (team, stop, band, accuracy, time), Trigger (QR | NFC | AR | staff | cache; code, URL, style), Asset, Zone/Map, Player, Team, Session (live | test), Event (progress/override/announcement), SetupItem (stop, spot, owner, status, photo, GPS), CrewRoute, KitItem.

## Open items (from the plan)
Final stop count and order, exact placements, Stop 4–5 mechanics, staff script, prize, digit-order rule, WebAR platform choice, hunt time window.

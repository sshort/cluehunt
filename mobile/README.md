# Cluehunt phone app

The player app for iPhone and Android: React Native with Expo, one TypeScript codebase for both. It has native screens, not the website in a wrapper. Organisers keep using the website.

It exists because iPhones don't reliably keep a web app's camera and location permissions. For an installed app, iOS and Android keep the player's answer themselves.

## What works

- Find a hunt by starter key, team code or QR; join solo or with a team; carry on from another phone.
- Clues, hints, questions, passwords, points, the Games Master's messages and checks, asking for help, sharing the team's position.
- QR scanning and typed codes, finding a photo or recognising a place with the camera, hot or cold or the radar by GPS, the finale's code.
- What the stores ask for: terms agreed on joining, reporting a problem (which hides that player's name), deleting your own details, contact and privacy links before and after joining, and a Licences screen. After adding or updating a library, run `node scripts/licences.mjs`.
- **Try the demo hunt**: always open, no code needed, all playable from a desk. It's what to point Apple's and Google's reviewers at (starter key `DEMO`); the server makes it (`server/demo.ts`).
- The leaderboard, warnings as a time limit runs out, and an About tab: the venue's plan, how the screen looks, sounds, and leaving.
- All 19 mini-games, with sounds and vibration. Those played by moving the phone (marble run, compass lock, steady hand, shake to charge) also have buttons or sliders. Jigsaw pictures are kept on the phone when the hunt arrives.
- Playing without signal: everything is kept on the phone and sent later.

Not yet: reading NFC tags inside the app (a tapped tag opens the website; its printed code can be typed in), and the pretend distance organisers can use in a test run. A hunt with a mini-game newer than the app says so at the start, and points players to the website.

## How it's laid out

| Where | What |
|---|---|
| `app/` | Screens. Paths match the website's (`/g/<slug>/join`, `/g/<slug>/play/clue`, `/g/<slug>/t/<CODE>`) |
| `src/core/` | The hunt on this phone: storage, syncing, playing. No React, so its tests run against the real server code |
| `src/shared.ts` | The website's own rules, from `../src/shared`. Never copy them here |
| `src/games/` | The mini-games' screens. The puzzles and their checking are the website's. A kind added to the website doesn't compile here until it has a screen |
| `src/camera/` | The camera for Photo and Sight checkpoints. Matching is the website's. The recognition model is the website's own file, put inside the app, so an organiser's pictures have the same fingerprints in both |
| `src/supported.ts` | What still needs the website |
| `src/sound.ts`, `scripts/sounds.mjs` | Sounds, and the script that makes them into `assets/sounds/` |
| `e2e/` | The phone checks: both apps played in simulators |

`ios/` and `android/` are made from `app.json` by `npx expo prebuild` and aren't committed.

## Check it

From the repository root:

```bash
npm ci && npm ci --prefix mobile
npx vitest run mobile
npm run typecheck --prefix mobile
```

`.github/workflows/mobile.yml` also checks every pull request that touches the app or the shared rules:

- **Build check** (must pass before merging): both apps compile, open, join a hunt and answer a clue. The iPhone one also plays on without the server, and everything arrives later.
- **Full tour**: the rest, in parts that run side by side. iPhone permissions (asked once only: not after closing the app, restarting the phone or an update), camera and demo, and mini-games; Android demo and camera. If one fails, look into it before merging.

A part that fails is tried once more from a clean start, as GitHub's Macs can be too slow to notice a tap. The run's summary lists any that needed it: one that keeps needing it has a real fault. `e2e/labels.test.ts` runs with the ordinary tests and says at once if the checks look for words the app no longer has. Pictures from each part are kept with the run for 7 days.

A simulator has no camera, so the iPhone is shown made-up scenes (`e2e/scenes.ts`). Scanning a real code, the compass and movement need a real phone.

`EXPO_PUBLIC_SITE` points a test build at another server; without it the app uses https://hunt.shortcentral.com.

## Try it on an Android phone

Each run of the **Phone app** workflow keeps the Android app for 30 days, signed with a test key. On the phone, signed in to GitHub in the browser:

1. Open the pull request's **Checks**, then **Phone app**, then **Summary**, and download `cluehunt-android.apk` under **Artifacts**.
2. Open the download. Android asks to allow installing apps from the browser: allow it, then **Install**.

A later build installs over it and keeps the hunt being played. The store version will have another key, so uninstall this one first. It plays hunts on the live site.

## Before the first store release

- Signing: Apple team and Google Play account. Keys never go in this repository, which is public.
- Opening hunt links in the app: the site must serve `/.well-known/apple-app-site-association` (with the Apple team ID) and `/.well-known/assetlinks.json` (with the Android signing certificate). Until then links and tags open the website.
- A demo hunt a reviewer can play at a desk, and the stores' privacy answers.

# Cluehunt phone app

The player app for iPhone and Android: React Native with Expo, one TypeScript codebase for both. It has native screens, not the website in a wrapper. Organisers keep using the website.

It exists because iPhones don't reliably keep a web app's camera and location permissions. For an installed app, iOS and Android keep the player's answer themselves.

## What works (step 1, the trial)

- Find a hunt by starter key, team code or QR; join solo or with a team; carry on from another phone.
- Clues, hints, questions, passwords, points, the Games Master's messages and checks, asking for help, sharing the team's position.
- QR scanning and typed codes, hot or cold by GPS, the switches mini-game, the finale's code.
- Playing without signal: everything is kept on the phone and sent later.

Not yet: the other mini-games, finding a photo, recognising a place, a finale with two locks, the radar, the leaderboard, sounds, and reading NFC tags inside the app (a tapped tag opens the website; its printed code can be typed in). A hunt that needs one of the first four says so at the start, and points players to the website.

## How it's laid out

| Where | What |
|---|---|
| `app/` | Screens. Paths match the website's (`/g/<slug>/join`, `/g/<slug>/play/clue`, `/g/<slug>/t/<CODE>`) |
| `src/core/` | The hunt on this phone: storage, syncing, playing. No React, so its tests run against the real server code |
| `src/shared.ts` | The website's own rules, from `../src/shared`. Never copy them here |
| `src/games/`, `src/supported.ts` | Mini-games built so far, and what still needs the website. Change them together |
| `e2e/` | The app in an iPhone simulator |

`ios/` and `android/` are made from `app.json` by `npx expo prebuild` and aren't committed.

## Check it

From the repository root:

```bash
npm ci && npm ci --prefix mobile
npx vitest run mobile
npm run typecheck --prefix mobile
```

`.github/workflows/mobile.yml` also compiles both apps for every pull request that touches the app or the shared rules, and plays the iPhone one in a simulator (`e2e/run.sh`). It allows the camera and location once, then closes the app, restarts the phone and installs the app again, and fails if it is asked a second time. A simulator has no camera, so scanning needs a real phone.

`EXPO_PUBLIC_SITE` points a test build at another server; without it the app uses https://hunt.shortcentral.com.

## Before the first store release

- Signing: Apple team and Google Play account. Keys never go in this repository, which is public.
- Opening hunt links in the app: the site must serve `/.well-known/apple-app-site-association` (with the Apple team ID) and `/.well-known/assetlinks.json` (with the Android signing certificate). Until then links and tags open the website.
- A demo hunt a reviewer can play at a desk, and the stores' privacy answers.

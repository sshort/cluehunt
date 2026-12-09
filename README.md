# cluehunt

Working model of the treasure hunt from `treasure-hunt-design/` (designs + `HANDOFF.md`). The app has no venue of its own: every hunt (checkpoints, places, clues, site plan, puzzles) is game data on the server, and the example hunts are hunt files in `hunts/`, such as the **Sedgeford Hall Estate** hunt from `sedgeford_hunt.md`.

One TypeScript web app (React + Vite) implements the routes from the handoff's tech stack.

## Open the live apps

| App | URL |
|---|---|
| Home: join a hunt, or sign in to organise | https://hunt.shortcentral.com/ |
| Player: join the Sedgeford example game | https://hunt.shortcentral.com/g/sedgeford/join |
| Player: any game (asks for the game link or a team code) | https://hunt.shortcentral.com/play/join |
| Builder (opens your current game; each game has its own `/build/<slug>` link) | https://hunt.shortcentral.com/build |
| Add and edit checkpoints, also on a phone while walking the venue (Builder → **Checkpoints**: tap **+ Add checkpoint**; drag ⠿ to reorder) | `https://hunt.shortcentral.com/build/<slug>` (the old `/quick` link redirects here) |
| Delete a game you own (for good; type its link to confirm, **Export** first to keep a copy) | Builder → Games → **Delete** |
| Sight checkpoint: players find a landmark by pointing their camera at it (set the checkpoint's type to **Sight**, add reference photos, then **Try it with the camera** on site). A reference photo given as a web address on a site that won't let the browser read it (The Met, the Computer History Museum) is fetched by the hunt server and kept as one of the game's own pictures when it's added or its fingerprints are updated | Builder → **Checkpoints** → a checkpoint → **Sight** tab |
| Checkpoint editor: each checkpoint has **Clue** (the clue that leads players there), **Arrival** (how players prove they're at the spot: scan a QR code, tap an NFC tag, a password from staff, a code in a hidden cache, find a photo, recognise a real thing, or no check when it's all done on the phone), **At the checkpoint** (what they do once there: an instruction, a mini-game, a question to answer, and the cryptex digit it gives), **Hints** and **Placement**. Name, place, area, minutes and phase sit on one line under the title (**Edit details**). **Mini-games** is a gallery to try every game; choose one for a checkpoint on its At the checkpoint tab. | Builder → **Checkpoints** (`/build/<slug>`) |
| Builder teams: define up to six logical teams (e.g. Red, Blue) in Builder → **Teams**, then on each checkpoint pick a team's **Version** tab to give it its own clue, question and answer, mini-game (such as a jigsaw picture), photo to find or thing to recognise at any checkpoint. Builder teams have no players or join codes. In Games Master → **Teams**, create the live teams (each with its join code), choose the Builder team each one plays (several can share one), and move players between teams before their wave starts. A wave can't start until every joined team has a Builder team. Each Builder team can have a **symbol** (an emoji, e.g. 🧝 or 🦌) and an optional uploaded **logo**. Live teams playing it show it on the Games Master's venue map and leaderboard, on players' phones (leaderboard, clue screen, About and Welcome back) and on printed join cards, scorecards and that team's clue cards. The logo is used where there's room and the symbol elsewhere; a piece the Games Master picks for a team still wins. Phones get only each team's symbol and logo (`hunt.teamMarks`), never its clues. Builder → Teams is two tables. **Teams**: symbol (click it, or **Edit look**, for the symbol picker and logo upload), name, how many checkpoints it has its own content at, how many join cards, and **+ Card** (another table playing it) and **Remove**. **Join codes**: one row per printed table card, with its card name, code, published or not, **New code** and **Remove**, and **Plays**, the version its players get: a Builder team, or the default clues (the Games Master can still assign one). Changing Plays moves a code without losing printed cards. Each new team gets a code of its own; **+ Add a code** / **+ Add 4** add tables. Codes are only codes, not teams: once published, the first player to join with one makes its live team, and the codes work again in each new run. A team's unpublished codes follow its name when renamed. Builder → Print lists the join cards it will print (only the picked team's, when you pick one) and links back here. Downloadable files tagged for a team the hunt doesn't have (the Christmas files' Team C and D, when you have two Builder teams) show as **Spare team files**, not packs | Builder → **Teams** (`/build/<slug>/teams`) and each checkpoint's **Version** tabs; Games Master → **Teams** |
| Venue map picture and how it fills the map: **Its own shape** (default: the map takes the picture's shape, no borders, nothing cut off), **Fill the frame** (crops the edges), or **Whole picture in the frame** (borders where shapes differ) | Builder → **Venue map**, under the picture; used in the Builder and the Games Master console |
| Checkpoint dot size on venue maps: **X-small**, **Small** (default), **Medium**, **Large** or **Off**. The Builder and the Games Master each have their own setting, kept on that device only (not part of the hunt) | Builder → **Venue map**, and the Games Master console's **Venue map**: *Checkpoint dots* |
| A real lock at the finale: the cryptex on the phone (default), **a real cryptex** or **a real combination padlock**, set to the digits in checkpoint order (the Builder shows the code and warns if the lock's wheel count doesn't match). A team's finish is recorded by entering the same code on the phone, typing a word they find inside, or the host pressing **Finished** on the Games Master console. The host script says what to set the lock to | Builder → finale checkpoint → **At the checkpoint** → The cryptex |
| Checkpoint route in Google Maps, or a KML file for Google My Maps | Builder → **Venue map** → Google Maps; Games Master console under its map, and the **Setup** page |
| Print pack: **Player** (join cards, clue cards, scorecards), **Crew** (QR tags, setup checklist, labels) or **Organiser** (host script with answers). Preview, then Print or Save as PDF. Pick a Builder team to print its own clue cards. Builder join cards print the printed join codes; Games Master join cards print the live teams' codes. In **Downloads**, checkpoint names appear on file cards and saved filenames; preview files, select several for a ZIP, or download a team pack that includes its shared files. Assign downloadable files to Builder teams and checkpoints in Builder → **Teams**. The **Print** tab keeps pack settings beside the print preview. | Builder → **Print** (`/build/<slug>/print`); Games Master → **Teams** → Print team cards or Setup → List & tools → **Print the crew pack** (`/gm/<slug>/print`) |
| Games Master (`/gm/<slug>` per game) | https://hunt.shortcentral.com/gm |
| Setup and pack up on a phone: walk every item (or one route) in checkpoint order: spot, photo, Google Maps link; place, scan, GPS, photo, or tick it collected. **List & tools** has the counts, print sheets, kit list and Google Maps | Games Master → **Setup** / **Pack up** (`https://hunt.shortcentral.com/gm/<slug>/setup`, `…/pack-up`) |

The apps share one website. Open the relevant URL in a browser; the Player, Builder and Games Master pages also offer installation where supported. See [Install as apps](#install-as-apps) for device details.

## Routes

| Route | Screen (design file) |
|---|---|
| `/g/:slug/join` | Join: starter key or Starter QR, name, solo/team (`Main`). `?key=NOEL` fills the starter key (the printed starter card, Builder → Settings → General → Print starter card); the in-game scanner also reads team codes and checkpoint cards. The link behind the QR on invitations and team cards. A phone without the game loads it from the hunt server (published games), joins there, and syncs its team's progress with every other phone |
| `/g/:slug/play/clue` | Players can message the Games Master from their clue. Common help reasons cover joining, clues, scans, camera matching, answers, missing items and staff where relevant; players may edit the selected reason or type their own message before sending. |
| `/g/:slug/play/clue` | Current checkpoint, answer, tiered hints, digits (`Clue`) |
| `/g/:slug/play/scan` | QR camera, NFC prompt, manual code (`Scan`) |
| `/g/:slug/play/hot-cold` | Hot or cold meter, or the radar (distance and direction), as the game chooses (`HotCold`, `Radar`) |
| `/g/:slug/play/ranks` | Leaderboard (`Ranks`) |
| `/g/:slug/play/finale` | Cryptex (`Finale`) |
| `/g/:slug/t/:code` | What an NFC tag / printed QR opens: the checkpoint's challenge, if it has one |
| `/g/:slug/play/challenge` | Current checkpoint's mini-game, opened from the clue or after scanning (`Challenge`) |
| `/play/join` | "Which hunt?": a game link (typed or scanned) or a team code / starter key sends the guest to that game's join page |
| `/play`, `/play/:screen` | The game this phone last joined, else "Which hunt?" |
| `/t/:code` | Links printed before game URLs: redirects to the game with that code (the last joined, the only one on this phone, else the server's lookup) |
| `/` | Landing page: **Play** (continue or join) and **Organise** (Builder, Games Master, Account) |
| `/build` | Builder: **Your games** you can edit on the hunt server (sign in), and **+ New game** (blank, a copy, or from a hunt file such as one in `hunts/`) |
| `/build/:slug`, `/build/:slug/:section` | Writing the hunt (`Builder`). The top bar is the app: **Builder** (all your games), the game picker, + New game, Install app and your account. Below it, the open game: its title, draft status, Playtest and Publish. Tabs are the design: Checkpoints, Teams, Phases, Messages (game-specific replies and announcements), Venue map (site plan and pins), Print and **Settings**, which holds everything else about this game in one place: General (title, venue, prize, starter key, routes), Features, Scoring & hints, Sharing (game link and QR, and **People**: owners add co-organisers by their account email as Owner, Editor, Games Master or Setup, change roles and take people off; a game always keeps an owner) and Files & versions (import, export, published versions). The Mini-games gallery (`/build/:slug/minigames`) opens from a checkpoint's mini-game editor. Owners and editors only; no live teams or players |
| Builder header: **Undo / Redo / Reset** | **↶ Undo** and **↷** step back and forward through edits to the draft (also Ctrl/⌘+Z and Ctrl+Y / ⇧⌘Z outside text boxes; edits within a second, like typing a word, are one step; this tab only, cleared on reload). **Reset ▾**: *Discard unpublished changes* puts the draft back to the live version (undoable); *Reload from the hunt server* (server games) starts this device's copy again from the server: draft, versions, teams, play and setup come down fresh, and changes not yet sent from this device are dropped |
| `/build/:slug/puzzles` | **Puzzles to make**: physical mini-games the app generates print and cut files for. First kind: **letter grid & mask**: a square grid of letters (print) and a card mask (Cricut cut file: outline, windows, alignment hole) whose windows, read left to right and top to bottom, spell the answer. Pick the checkpoint (or none yet: an unplaced puzzle waits in the hunt and doesn't block publishing; a checkpoint's *At the checkpoint* tab can place it), grid size (4–12 × 4–12), printed size (60–200 mm), the default answer and optionally each Builder team's own. Each team gets its own variant (different cells and filler letters, so tables can't copy and another team's mask shows nonsense), plus a default variant when any table plays the default clues. The puzzle writes the answers into its checkpoint and each team's version; publishing is refused while one is unfinished. Preview each variant (grid, mask and the two together), shuffle layouts, download SVGs; Print → Downloads packs the files by team. The checkpoint's *At the checkpoint* tab says when a puzzle sets its answer. **Shared grids (decoys)**: every table gets every grid, each marked with a symbol; a riddle on each table's team card (generated) says which is theirs; the masks' windows never overlap, so a mask on a wrong grid reads a real decoy word (your list, or a built-in one). Without Builder teams it makes 2–6 table kits with the same answer (the Christmas game's Carol Code design). **Players find which way round the mask goes** (harder): no orientation triangle and no label on the mask; on a square grid the mask fits eight ways (four turns, face up or down) and the generator reshuffles until only the right way spells a word, on every grid (the preview lists the other seven readings). **Jigsaw**: your picture with the answer printed across it (optional), at an exact size, plus a Cricut cut file of tab-and-blank pieces (2–10 × 2–10); each team's pieces are a different shape; optional printed piece lines for cutting by hand; warns when it's bigger than Print Then Cut's 171 × 235 mm. **Cipher wheel**: two card discs (A–Z outside, a scrambled alphabet and ★ inside) joined by a paper fastener, a cut file for the discs, and a message card with the key ("turn the ★ to K") and the coded answer; each team's wheel is scrambled differently. **QR tangram**: the seven classic tangram pieces cut from a square (80–170 mm) printed with the answer as a QR code (or a picture, like the jigsaw), plus the cut file; the code is laid diamond-wise so no cut crosses its corner finder squares, and the long cuts fall between modules, so it scans once the pieces are back together even a little crooked. Players scan the finished square with the app's Scan button (a scanned code that is the current checkpoint's answer solves it; anything else is just an unknown code, never a wrong-answer penalty) or read the word with a phone camera. **Scytale (wrap strip)**: a strip of letters that only reads wound round an object of the right thickness; pick a pencil, broom handle, kitchen-roll tube, drinks can or drainpipe, or give any object's diameter (and what players call it, e.g. "the black bollard by the bridge"). The app spaces the letters so one line along the object reads the answer and the rest are random; anything up to about a quarter thinner works too (players leave small gaps between turns), thicker doesn't. Long strips come as numbered pieces on Print Then Cut sheets to tape end to end; the preview shows what it reads on the right object and on a thicker one. **Sliceform (torch shadow)**: 4–8 card strips (100–160 mm wide) slotted into low rails to build a dome; every strip is full of small square holes. Shine a phone torch through it from about a metre in front and light gets through only where every strip has a hole: the answer, lit up in the dark shadow on a wall or card behind. The answer's dots are holes in every strip; every other dot is blocked by one randomly picked strip and is a hole in each of the rest by chance, so a strip on its own is random holes. The holes are scaled towards the torch (a point, not the sun), and the strips are symmetric, so each slots in either way round and only the right way lets the word through (or tick *Mark which way round each strip goes*). The preview shows the shadow built right and with one strip the wrong way round, and checks it still reads with the torch 30 cm nearer and 3 cm to the side. Cricut cut files only (black card, about 300 gsm; you give its thickness for the slots). Up to 6 letters at 160 mm. Puzzles (with their answers) never reach players' phones |
| `/workshop` | **Workshop**: make, test and keep puzzles to print and cut (every kind on Builder → Puzzles) before any hunt needs them, stored on the hunt server against your account. Same editor, previews and files (each puzzle's **All files** list), no checkpoint. Puzzles of people you share a game with are listed under *Shared with you*: use them or *Copy to mine*; only the owner changes them. Pictures uploaded here belong to you, not a game. A hunt uses one by copying it in, from a checkpoint's **At the checkpoint** tab (*From the Workshop…*) or its Puzzles tab (*+ From the Workshop*); the copy remembers where it came from, and when the Workshop's changes the hunt offers *Update from the Workshop* (it keeps its checkpoint and Builder teams' answers). A hunt's own puzzle can be kept with *Save to the Workshop*. Linked from the Builder's and Games Master's headers |
| `/gm/:slug/day` | **Event day**: hosts, date, hunt window, hunt length (with 45/60/90/120 shortcuts) and when the leaderboard hides the top three. Set on the day, not in the hunt design: no publish needed, every phone picks it up within seconds, and it stays when you start a new run. Every value is optional. Defaults: no window, no length limit, and the top three hidden 15 minutes before the window ends (never, with no window) until **Reveal results**. Games published before this keep their own values until the Games Master saves here. `/build/:slug/event` opens this page |
| `/gm/:slug/teams` | **Teams**: create team codes, choose waves, see joined players and open the player pack to print team cards |
| `/build/:slug/playtest`, `/build/:slug/walk` | Tabletop playtest (`Playtest`); GPS route walk to set checkpoint locations (`RouteWalk`) |
| `/gm` | Games Master: **Your games** on the hunt server (sign in), **Run** or, for the setup role, **Set up** |
| `/gm/:slug` | **Console**: a full-width leaderboard above a two-column grid of the venue map, Announcement, Lockbox digits, From the phones, Phases, Past runs and Audit log panels; the panels stack on narrow screens. The leaderboard defaults to rank order, shows elapsed time, and has **Score details** for each team. Switch to **Time at checkpoint** for operational monitoring. Each row also has player management, hints, messages and overrides. Standard replies and announcements are always available alongside published game-specific presets; choose one, edit it, then send or schedule it. After **End hunt**, **Start a new run** keeps standings and score details under **Past runs** (CSV download). |
| `/gm/:slug/setup`, `/gm/:slug/setup/walk` | **Setup**: what goes where, placement status, GPS confirmation, kit list, printable placement and tag sheets (`SetupPlan`); the phone walkthrough per route (`SetupWalk`) |
| `/gm/:slug/rehearsal` | **Rehearsal**: tech rehearsal checklist on a phone (`Rehearsal`) |
| `/gm/:slug/test` | **Test mode** and dry-run report (`DryRun`). Testers join with a test team's code (`TEST-A-…`) and play apart from live play |
| `/gm/:slug/pack-up` | **Pack up**: tick off each item as it's collected, route by route; download the pack-up list; **Clear live teams & progress** (owner; the standings are kept under Past runs) (`PackUp`) |
| Roles on a server game | Owner and editor: Builder and Games Master. Games Master: the Games Master app. **Setup** (stored as `crew`): the Games Master's Setup and Pack up tabs only, including the kit list |
| Older links | `/setup/walk` and `/test/rehearsal` open that page for the device's last server game; `/build/:slug/setup` and `/gm/:slug/dry-run` redirect to their new pages; `/build/teams` and similar go to the game list. Page names can't be game slugs |
| Games | Every game lives on the hunt server, and phones only ever play the server's game, so everything a player does reaches the console |

## Run it

```sh
npm install
npm run dev        # http://localhost:5173 (also on your LAN, so you can open it on a phone)
npm test           # engine tests
npm run build      # typecheck + production build
```

To try the live example game: open `/g/sedgeford/join`, join with key **LOVE** and team code **ROSE-42**, type **KIT-01** on Scan, and the cryptex opens with **7319**.

## Example hunt files

`hunts/` holds ready-made hunts as JSON. Each file is a complete, importable hunt game — the clues, locations, answers and settings live in the file, not in app code. The hunt server offers them too: **Builder → Games → + New game → An example hunt** starts a game from one without downloading anything. You can also pick a file with **+ New game → A hunt file**, or import one into the open game with **Builder → Settings → Files & versions → Import hunt file**:

- `hunts/north-pole-banquet.hunt.json` — **The North Pole Banquet Mystery**, an 8-checkpoint Christmas dinner-table hunt (from `cluehunt_xmas_treasure_hunt.txt`; checkpoints 4–8 completed to the same recipe). It uses all five Christmas mini-games, a letter cryptex (STAR) in the Yule-log envelope, a hidden cache, a Live-staff “sommelier” and a cryptex finale (7 · 2 · 9 · 4); starter key **NOEL**. Santa’s Flight Plan is a **Mini-game** checkpoint, played straight from the clue with no card to hide; the rest use QR cards, the cache and live staff, with no GPS, phases, photos or NFC. Publish, then add teams in Games Master → Teams (e.g. Team Tinsel, Team Mistletoe, Team Nutcracker) and print their codes.
- `hunts/hartley-wintney.hunt.json`: **The Hartley Wintney Village Trail**, an outdoor walking loop of about 1.3 km round Hartley Wintney, Hampshire. It goes from Victoria Hall across the Common, past St John's war memorial, Hatton's Pond, the High Street phone boxes and the penny-farthing cycle rack, to the duck pond and cricket pavilion, and finishes with a cryptex at The Cricketers (1 · 9 · 6 · 2); starter key **OAKS**. The war memorial and the phone boxes are **Sight** checkpoints: players find them with the camera (backup codes HW-03 and HW-05).
- `hunts/odiham.hunt.json`: **The Odiham Trail**, a harder outdoor trail of about 1.6 km with no QR codes. It starts at the stocks and whipping post on the Bury and goes past the French prisoners' graves at All Saints, the Pest House (1622), the Cottage Hospital, the George (where the 1783 meeting led to the Veterinary College) and the war memorial. Then it goes up London Road past the Old School (the old boys' school, now the Vine Church) to the Basingstoke Canal, where a cipher wheel mini-game on the phone (its key, A = C, comes from Colt Hill) decodes the finale: a cryptex at the Waterwitch (1 · 7 · 8 · 3); starter key **BURY**. Players prove arrival by answering what they see on site; the stocks, the church and the war memorial are **Sight** checkpoints. Hot/cold unlocks after a minute, and hints cost more. The venue map is OpenStreetMap (© OpenStreetMap contributors). Check the Waterwitch's hours (CAMRA lists it closed on Sundays), and walk the route to confirm the GPS points and that the French graves and the George's blue plaques are still easy to see.
  - Every checkpoint has a GPS location, hot-or-cold on (40 m) and a question answered on the spot.
  - The organisers-only spot photos come from Wikimedia Commons (CC BY-SA); each checkpoint's notes credit the photographer and link the original.
  - The GPS is the photos' geotags, so walk the route to confirm the spots and the answers, and agree QR card spots and the finale table with the hall and the pub.
- `hunts/desk-general-knowledge.hunt.json` — **The Online Curiosity Trail**, thirteen online-only checkpoints with a UK lean: space, ancient writing, Japanese art, the Prime Meridian, Stonehenge, a museum’s blue whale, Shakespeare’s Globe, penicillin, Flying Scotsman and the first Wimbledon. The Apollo 11 date safe is checkpoint 4, the ship-name cryptex is checkpoint 8, and Cracker Snap is penultimate. NASA’s Blue Marble and The Met’s Great Wave are Sight checkpoints.
- `hunts/desk-computer-geeks.hunt.json` — **The Computer Geek Web Quest**, thirteen online-only checkpoints covering the Bombe at Bletchley Park, Babbage’s engine, the first website, RAMAC, early email, the first recorded computer bug, QR Code history, the original mouse, Colossus and the Manchester Baby. The PDP-1 specifications safe is checkpoint 4, the computer-game cryptex is checkpoint 8, and Cracker Snap is penultimate. The Bombe and RAMAC images are Sight checkpoints.
  - To play either desk hunt, sign in at `https://hunt.shortcentral.com`, choose **New game → An example hunt**, select the title, and publish it. Open the resulting `/g/<slug>/join` link on a desktop browser to join. Clues give search leads; optional hints provide more detail and direct source links. Safe and cryptex codes come from the cited web pages; Cracker Snap opens directly from its clue. Show a Sight image on a second screen and point a webcam at it. Its final hint gives a backup code if image recognition fails. No venue visit, printed card, GPS or physical lock is needed.
- `hunts/sedgeford.hunt.json` — **The Sedgeford Hunt**, the 12-checkpoint house-and-grounds example (checkpoints below): site plan, phases, messages, setup plan and kit list; add teams in Games Master → Teams. Its phases have no times; set them in Builder → Phases.
- `hunts/christmas-table.hunt.json` — **The Christmas Table & Online Hunt**, an 8-checkpoint game for a table or remote players. Two Sight checkpoints use NASA's Blue Marble and The Met's Great Wave; four checkpoints use the Christmas Cracker, Fairy Lights, Carol Cryptex and Wrapping mini-games; a carol question leads to a four-digit gift-box finale (4 · 2 · 8 · 6). Sign in at `https://hunt.shortcentral.com`, choose **New game → An example hunt**, select the title, publish, and add teams in Games Master → Teams. Players open the resulting `/g/<slug>/join` link. For Sight, show the source image on a second screen to the camera; the third hint gives a manual checkpoint code if recognition fails. A real cracker or prize box is optional. At checkpoint 5, optional [Cricut team masks and word grids](hunts/christmas-carol-mask.md) give two to four teams distinct riddle-selected grids; the correct pairing reveals the in-app cryptex word, while wrong pairings reveal other real words. At checkpoint 7, an optional [fold-and-reveal Cricut present](hunts/christmas-present-fold.md) gives each team a symbol-selected insert that reveals the answer through four windows; remote players use the gift-wrap history clue. Open **Builder → Print → Downloads** to inspect a thumbnail, description and material guide, then download individual SVGs or select the files you need for one ZIP. For the parcel, use the current net and letter faces together; older straight-window nets do not align with the updated inserts. Earlier imported copies of this Christmas hunt also show the bundled files. Upload cut files to Cricut Design Space. No GPS, NFC, staff handoff or timed pudding course is required.

**What a hunt file holds.** **Export whole game** (Builder → Settings → Files & versions) writes one self-contained file (format `cluehunt.hunt`, version 2) of the game's design: the hunt (checkpoints, clues, answers, hints, codes, challenges, places and pins, zones, GPS, scoring, phases, quick messages, features, site plan), the setup plan (items, spots, routes, GPS readings and photos) and the kit list. Uploaded pictures (site plan, jigsaw pictures, organisers' spot photos) travel inside the file, and the server stores them as the new game's own uploads. **No live data, ever:** no teams (organisers' or players' own solo teams), players, events, scores, scheduled announcements, rehearsal results, or setup and packing progress (every setup item goes out as *Not placed*, every kit item unpacked). Importing leaves the same things behind if an older file has them, and says so. Version 1 files still import.

Optional Print tab downloads, such as the Christmas Cricut SVGs, are served separately from `public/printables/`. An exported hunt file contains their links; a different deployment needs those files copied over too.

Importing into the open game replaces its draft (and, if you tick it, its setup plan and kit list), so make a new game first if you want to keep what is open. Its link and teams are not changed. Teams are set up per event in Games Master → Teams.

**Which game a link opens.** Every game has a short slug (the example game's is `sedgeford`), set in Builder → New game or Settings → Sharing and fixed once the game is published. Player URLs, printed QR codes and NFC tags all carry it (`/g/<slug>/…`), and a player tab plays the game its URL names, even while the Builder in another tab has a different game open. Phones play only the server's copy of a game, so every phone and the Games Master see the same one.

Camera QR scanning and GPS need a secure context: `localhost` works, but a phone on your LAN needs HTTPS (for example `vite --host` behind a tunnel, or `@vitejs/plugin-basic-ssl`). The manual-code box and the Hot or cold "Demo controls" work everywhere.

Poor signal: production builds (`npm run build && npm run preview`) register `public/sw.js`, so once the hunt has been opened with signal, tag/QR links and puzzles open offline. The dev server skips it. To try it, open the preview, load a page, then turn on DevTools → Network → Offline and open `/g/sedgeford/t/LNK-05`.

## Install as apps

Each part installs as its own app (PWA) with its own icon: **Player** (`/play.webmanifest`, scope `/`, so tag and QR links open in it), **Builder** (`/build.webmanifest`, scope `/build`) and **Games Master** (`/gm.webmanifest`, scope `/gm`). `src/shared/install.ts` switches the page's manifest to match the route. The **Install app** button is on the Join page, the Builder and Games Master headers, and the home page. Player screens also show a dismissible banner. Chrome, Edge and Samsung Internet show their own install dialog. On iPhone/iPad, macOS Safari and Firefox, the button explains the menu steps instead (Share → Add to Home Screen, and so on). Installing needs HTTPS (or `localhost`). Icons are in `public/icons/` (SVG sources plus PNGs rendered with ImageMagick).

The **Install** button is also on the player's **About** tab and the *Which hunt?* page. On iPhone/iPad (Safari, or Chrome on iOS 16.4+) the player app is offered too, with a warning: a home-screen app keeps its own storage, separate from the browser, and codes scanned with the Camera app or tapped NFC tags open in the browser, where the player hasn't joined. So iPhone players who install join in the app and scan from its Scan tab. On Android, tag links open in the installed app. Builder and Games Master are offered everywhere.

## Deploy

Production runs on the Hetzner server in Coolify, next to Selecta, at **https://hunt.shortcentral.com**. GitHub Actions (`publish-image.yml`) tests and builds the image on every push to `main`, publishes it to `ghcr.io/sshort/cluehunt-web` (`:production` and `:sha-<commit>`), then has Coolify checkpoint and start the service and waits for `/healthz`. The container is Caddy serving `dist/` (`docker/Caddyfile`), on the `coolify` network. A second image, `ghcr.io/sshort/cluehunt-api`, runs the API (`migrate` then `api` in `compose.production.yaml`) on the `cluehunt` database; Caddy proxies `/api/*` to it. Player links (`/g/<slug>/…`, "Which hunt?", old `/t/` links) use it, and so do the Builder, Games Master, setup and rehearsal screens once an organiser signs in (Builder → Games) and opens a server game. Rollback, setup steps and checks: `docs/BUILD_PLAN.md` → Phase 1, and Phase 2 for turning the API on in Coolify.

## API

`server/` is a Hono API on Node, bundled by esbuild (`npm run build:server` → `dist-server/`). It uses the shared engine, slug and validation code from `src/shared/`.

```sh
docker run -d --name cluehunt-pg -e POSTGRES_USER=cluehunt -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:18-alpine
export DATABASE_URL=postgres://cluehunt:dev@localhost:5432/cluehunt
npm run cli -- migrate
npm run cli -- organiser add you@example.com "Your Name"   # initial bootstrap: emails a one-use setup link through Resend
npm run cli -- import hunts/sedgeford.hunt.json sedgeford you@example.com --publish   # an example hunt as /g/sedgeford
npm run dev:api                                            # :3000; `npm run dev` proxies /api to it
```

Organisers sign in at `/build` or `/gm`. That page links to **Forgot your password?**; the reset email contains a one-use link valid for 30 minutes. Signed-in organisers use **Account security** to change their password, which signs out other devices. The first organiser is a site administrator. Administrators see **Accounts** on that page: they add organisers (email, name, role Administrator or Organiser; the new person is emailed a one-use link to set their password, or the administrator is shown the link if email fails), change roles (the site always keeps one administrator), and set the password rule: a minimum length (15 characters by default, 4–128 configurable for tests) and optional checkboxes requiring a lowercase letter, an uppercase letter, a number and a symbol (a space counts). Password forms show the rule as a checklist that ticks off as you type. Existing passwords keep working until changed. Players do not create passwords: they join with the game link and their team code or starter key, then that phone keeps a revocable player token. **Coming back:** the phone remembers the player, so reopening the hunt link shows *Welcome back* and **Continue the hunt** (joining again is behind *Join as someone else*). On a new phone or browser (cleared data, or a tag that opened in a different browser), *Carry on with your code* takes the team code, or the solo code shown under each clue, and the team's progress is kept. Leave and *Join as someone else* first send any updates still waiting on the phone, and refuse while there is no signal so nothing is lost. New team codes generated in Games Master → Teams have 12 letters/digits; existing short codes should be replaced before using a real hunt.

**Sign in on a TV with your phone:** Open [Games Master](https://hunt.shortcentral.com/gm) or [Builder](https://hunt.shortcentral.com/build/games) on the TV and select **Show phone sign-in QR**. Scan it with your phone, sign in to your organiser account there if needed, check that the six-digit code matches the TV, then tap **Approve this TV**. The TV signs in automatically. The code expires after five minutes and can be used once; select **New code** if it expires. Sign out on the TV when finished.

Password email uses Resend. Set `RESEND_API_KEY` and a Resend-verified `MAIL_FROM` on the Cluehunt API service; these are delivery credentials, not password policy or reset controls. Set `CLUEHUNT_PUBLIC_URL` to the public HTTPS origin so emailed links open the right app. For initial local setup, the same Resend configuration is needed when running `organiser add`.

Phones receive a **sealed** copy of the published hunt (`src/shared/seal.ts`): answers and the finale combination as salted hashes, digits sealed until the checkpoint is solved; clues, hints and codes as usual. Organiser devices get the full hunt. Phase windows are checked on the server at the phone's time (up to 3 hours back, 2 minutes ahead) in the API's timezone (`TZ`, default `Europe/London`). Offline player actions appear on the phone immediately and remain provisional until they sync. The server checks the checkpoint sequence, code, answer and challenge evidence, and uses its receipt time for official progress. A phone cannot prove when it acted offline; an organiser should allow for that when comparing finish times.

| Endpoint | |
|---|---|
| `GET /api/health` | Liveness and database check |
| `GET /api/games/:slug` | A published game's title, venue and version (no checkpoints or answers) |
| `POST /api/lookup {code}` | Team code or starter key → `{slug, teamCode \| starterKey}` |
| `GET /api/tags/:code` | Old `/t/<CODE>` link → `{slug}` when exactly one published game has that code |
| `GET /api/play/:slug` | Before joining: a preview without checkpoints or codes. With a player bearer token: the published hunt, leaderboard data and that team's private events |
| `GET /api/play/:slug/events?after=<cursor>` | With a player bearer token: new team and leaderboard events, plus teams, players and the published version |
| `POST /api/play/:slug/join {name, mode, teamCode?, starterKey?, newPlayer?}` | Join a team by its code, or solo on a new team → player, team and a player token. `mode: 'rejoin'` carries on with an existing team from a new phone or browser: the team code (or a solo player's `SOLO-…` code) is the proof, so no starter key; a solo player gets their own player back and the old phone's token checkpoints working. A solo join with a name already playing solo gets 409 (“are you the same person? carry on with your SOLO code”) unless `newPlayer: true` |
| `POST /api/play/:slug/events {events}` | The phone's own player events (`Authorization: Bearer <token>`); progress evidence is checked by the server and stored once per event id |
| `POST /api/play/:slug/leave` | Revoke this phone's player token |
| `POST /api/auth/login`, `/logout`, `GET /api/auth/me` | Organiser sign-in (HttpOnly session cookie) |
| `POST /api/auth/remote`, `GET /api/auth/remote/:id`, `POST …/:id/approve`, `POST …/:id/claim` | Five-minute phone approval for a TV organiser session; TV alone holds the claim verifier |
| `GET/POST /api/auth/accounts`, `PUT /api/auth/accounts/:id` | Site administrators: list accounts, add one (emails a setup link), set Administrator/Organiser |
| `GET/PUT /api/auth/password-policy` | Read the password rule (minimum length, required character classes); site administrators change it under Accounts |
| `POST /api/auth/forgot-password`, `/reset-password`, `/change-password` | Email a one-use reset link, consume it, or change a signed-in organiser's password |
| `GET/POST /api/organiser/games` | My games with my role; create a game (title, optional slug and hunt) |
| `GET /api/organiser/games/:slug` | Draft and published versions |
| `PUT …/:slug/draft`, `POST …/:slug/publish` | Save the draft (`baseSavedAt` guards against overwriting someone's changes); publish a version |
| `PATCH …/:slug {slug}`, `PUT …/:slug/members {email, role}` | Change the link before publishing; set a member's role (owner, editor, gm, crew = the setup role) |
| `GET …/:slug/sync?after&version&savedAt&stateAt` | What changed for a device's copy: the draft, the published hunt and setup state only when they changed; teams, players, new events |
| `PUT …/:slug/state` | Setup, kit and rehearsal items, merged by id (setup role: setup and kit only); rehearsal notes; scheduled announcements |
| `PUT …/:slug/stops/:stopId/gps` | One checkpoint's location (setup and route walks; owner, editor, crew) |
| `PUT …/:slug/teams`, `POST …/:slug/events`, `POST …/:slug/clear-test` | Teams; Games Master and dry-run events; clear test data (owner, editor, gm) |
| `POST …/:slug/players/:playerId/revoke` | Revoke a player's phone token (owner, editor, gm); the player can rejoin with their team code |
| `POST …/:slug/players/:playerId/remove` | Take a player out, e.g. a duplicate join (owner, editor, gm): their phone goes back to the join screen; a solo team left empty goes too, with its events; a real team keeps its progress |
| `GET /api/organiser/examples`, `GET …/examples/:name` | The example hunts in `hunts/` (title, checkpoints, puzzles), and one example's hunt file, for **New game → An example hunt** (signed-in organisers) |
| `POST /api/organiser/import {slug, game}` | Move a device's game (draft, versions, teams, events, setup) to the server |

CLI (`node dist-server/cli.js` in the image): `migrate`, one-time `organiser add <email>` bootstrap (later accounts are added in the app under Accounts), `import <hunt-file> <slug> [owner-email] [--publish] [--demo]` (example files are in the image under `hunts/`), `grant <slug> <email> <owner|editor|gm|setup>`. Password policy, reset and change happen in the app. Tests (`server/api.test.ts`) run against PGlite, in-process Postgres, as part of `npm test`.

## How it's built

```
src/shared/types.ts    Data model from the handoff (Hunt, Stop, Team, Event, SetupItem…)
src/shared/engine.ts   Pure game logic: derive team state from events; validate codes,
                       answers, hints, finale; scoring; leaderboard; dry-run report
src/shared/challenges.ts  Link challenges: hold button, switch puzzle, jigsaw, sequence game,
                       marble run, cipher wheel, safe dial, rhythm knock, scratch card,
                       compass lock, steady hand, shake to charge, cryptex;
                       generated from the stop code,
                       verified by replaying the player's moves
src/shared/xmas.ts     The Christmas set: Cracker Snap, Fairy Light Untangler, Sleigh Route,
                       Carol Chimes, Wrapping Paper Fold (screens in src/play/XmasGames.tsx)
src/shared/io.ts       Hunt files: export the whole game (pictures inside) and import it (validated), stops CSV
src/shared/hotcold.ts  Distance bands, haversine, GPS smoothing, Web Audio clicks
src/shared/games.ts    New games: blank, a copy, or from a hunt file; default GM messages
hunts/                 Example hunt files (no venue lives in app code)
test/fixtures/         Tests only: the Sedgeford file plus made-up teams, events and a dry run
src/shared/slug.ts     Game slugs and URLs (/g/<slug>/join, /play/…, /t/<CODE>), link parsing
src/shared/store.ts    Games on this device (localStorage + cross-tab sync), by slug. Server games
                       sync with the API: phones send their events (outbox + polling); organiser
                       devices send each change (draft, stop locations, setup items, teams,
                       events) and fetch everyone else's
src/shared/api.ts      The phone's calls to the play API
src/play|build|gm|tools  Screens
src/components         Scanner (BarcodeDetector → jsQR fallback), styled QR, site-plan map
```

- **Progress is events.** Found, solved, hint, wrong, ping, help, GM overrides, waves, pause and announcements are timestamped events. Score, digits, current checkpoint, flags and ranks are all derived by `engine.ts`.
- **The engine is the server boundary.** Every player and GM action goes through an engine command that validates it (unlock order, answers, pause/wave/end). When the Fastify/Hono API exists, these functions move there unchanged and the client checkpoints receiving answers.
- **Builder drafts vs published versions.** The Builder edits a draft; **Publish** snapshots an immutable version, and live play always uses the latest one.
- **Realtime.** `store.ts` writes to `localStorage` and listens for `storage` events, so a Games Master tab and player tabs update each other live. This plays the part of SSE + Postgres `LISTEN/NOTIFY`.
- **Test mode.** Test teams and events carry `session: 'test'`, so they never appear on the live board. **Clear test data** removes them.

## The Sedgeford example: how the clues map to checkpoints

`hunts/sedgeford.hunt.json`. Each clue in the sheet becomes a checkpoint. Checkpoint *n* shows clue *n*, and players solve it by scanning or tapping the code hidden at clue *n*'s target. Some checkpoints need an extra step, so all four mechanics from the plan get used:

| Checkpoint | Target | Type | Code | Extra |
|---|---|---|---|---|
| 1 | Main Hall Kitchen | QR | KIT-01 | |
| 2 | Snooker Room | NFC | SNK-02 | |
| 3 | Theatre / Drawing Room | QR | DRW-03 | Digit #1 = 7 |
| 4 | Conservatory | QR | CON-04 | |
| 5 | Galley / West Snug door | NFC | LNK-05 | |
| 6 | West Wing Sitting Room | QR | WWS-06 | Digit #2 = 3 |
| 7 | West Wing Entrance Hall | NFC | WWH-07 | |
| 8 | Indoor Pool entrance | QR | POL-08 | Hot or cold |
| 9 | Courtyard Bar & BBQ | Live staff | BAR-09 | UV napkin, Digit #3 = 1, hot or cold |
| 10 | Corten firepit | QR + NFC | FIR-10 | Hot or cold |
| 11 | Lake viewpoint | Hidden cache | LAK-11 | Digit #4 = 9, hot or cold |
| ★ | Dining Room | Lockbox | CRY-12 | Cryptex 7319 |

The hints, which digits go where, the bar staff's password and the GPS targets are invented example data. The GPS points sit on a placeholder grid near the estate; the setup walkthrough's **Set GPS coordinates** step (required for every hot-or-cold checkpoint, and flagged on the setup plan until done) overwrites them with real readings taken on site.

## Not in this model yet

- Players' phones poll for updates every 4 s; only organiser devices (Games Master console, Builder) get changes pushed.
- Print files (Phase 8), the WebAR platform (AR links are placeholders), the Phase 1 prelude (Map Tour / Google Form), and the wet-weather route from the clue sheet.
- From the venue checklist in `Treasure_Hunt_Master.md`: a printable placement map for the venue coordinator, and an out-of-app lifeline (WhatsApp / SMS "HINT"). In the app, "Message the Games Master" covers help.

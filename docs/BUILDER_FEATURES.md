# Cluehunt Builder: feature list for game builders

This is everything you can use when you build a Cluehunt game, written for organisers, writers, hosts and crew.

**Open the Builder:** https://hunt.shortcentral.com/build

The Builder edits a **draft**. Players keep playing the last published version until you press **Publish**. You can try the sample game at https://hunt.shortcentral.com/g/sedgeford/join.

---

## At a glance

| Area | What you can do |
|---|---|
| Game setup | Start blank, copy an existing game, or start from the Sedgeford sample |
| Where a game lives | Keep it on one device, or on the hunt server so organisers share it |
| Ways to find stops | QR codes, NFC tags, live staff, hidden caches and photo stops |
| Mini-games | Thirteen core mini-games and five Christmas games, used as a link puzzle or a whole stop |
| Stop puzzles | Optional answers, plus an optional cryptex finale with digits |
| Help | Three tiered hints per stop with point costs |
| Competition | Team scoring, leaderboard, hot-or-cold GPS meter, waves |
| Timing | Date- and time-based phases, including daily windows |
| Live running | Games Master console with messages, announcements, pauses and overrides |
| Venue | Upload a site plan, place pins, set GPS by walking the route |
| Setup | Placement plan, kit list, crew routes, printable sheets, setup walkthrough |
| Testing | Preview at a desk, and test runs with a report |
| Reuse | Import/export hunt files, export stops as CSV, copy a game |

---

## 1. Starting a new game

**Builder → + New game**

- **Name** — the game title.
- **Link** — the game's own slug, e.g. `garden-party`, used in its join link `/g/garden-party/join` and in every player link, QR code and NFC tag. It can be changed until the game is published, then it is fixed.
- **Start from**
  - **Blank** — one ordinary stop and a finale, ready to fill in.
  - **Copy of "…"** — copies the stops, settings, messages, team codes and kit list. It does not copy players, progress or published versions.
  - **Sedgeford sample** — the full 12-stop demo hunt with sample teams and progress.
- **How it plays** — answers, hints, hot or cold, teams, leaderboard, starter key and phases. You can change them later in **Builder → Settings → How it plays**.
- **Where**
  - **On the hunt server** — every organiser's laptop and phone sees it; publish it for players.
  - **Only this device** — good for trying ideas; you can **Move to server** later.

At least one trigger must stay on: **QR codes**, **NFC tags**, **Live staff**, **Hidden caches**, **Photo stops** or **Sight checkpoints**.

### Games and game switching

- Build and keep several games at once.
- The **game switcher** in the Builder header moves between games.
- A game can live in this browser, on the hunt server, or both.
- **Builder → Games** lists every game you can open, with its link, role and whether it is published.
- Signed-in organisers can **Move to server** a game made on one device.
- Local games live in that browser's storage, so **Export** is the backup.

### Organiser roles

On a server game, each person can have a role:

| Role | Can do |
|---|---|
| **Owner** | The whole Builder, plus managing the game |
| **Editor** | The whole Builder |
| **Games Master** | Read-only Builder, plus the live Games Master console |
| **Crew** | Setup plan, Route walk, Setup walk |

### Publishing

- The Builder header shows **Draft · saved … · live vN**, or **not published**.
- **Publish** snapshots an immutable version.
- Live play always uses the latest published version.
- Stop, feature, phase, message, team and scoring changes reach players only after publishing.
- Previous published versions stay listed under **Settings → Published versions**.

---

## 2. Building the trail: the Stops editor

**Builder → Stops**

Each stop (the app calls it a **checkpoint**) is one place players go. The list groups them by zone, numbers them, marks the finale with a star, and says what each one still needs (a clue, a picture, GPS, something to do).

The editor has two tabs:

- **What players do** — numbered steps in the order players meet them: the clue and hints, how they arrive, a physical puzzle, a mini-game, your message, a question, the Games Master's check, then what they get. Only the steps this checkpoint uses are listed. Press one to edit it (one opens at a time), or use the **+** buttons to add another.
  **+ Mini-game** lists every game, with **Try it** for each. A physical puzzle has a line for the default and one for each team.
- **Hiding and printing** — for whoever sets it up: the code and whether its QR card or tag is made, the hiding spot and backup, and the map, GPS and hot or cold

If the hunt has Builder teams, pick **Default** or a team beside the checkpoint's name. A team can have its own clue, hints, photo or picture, puzzle (and team card), mini-game, and question, each on its own: anything else follows the default. A team's own mini-game needs a default one to differ from. The name, code, arrival method, message, Games Master check and hiding spot are shared by every team.

On a phone, tap a checkpoint, then **Edit all details**: both tabs are one list, and each step opens full screen.

For every stop you can set:

- **Stop name**
- **Location** — where in the venue it is
- **Type** — Clue, QR, NFC, QR + NFC, Live staff, Hidden cache, Lockbox, Photo, Sight or Mini-game. The picker shows every type and a short comparison; choosing a switched-off type enables its feature.
- **Zone** — Main Hall, West Wing or Grounds
- **Estimated minutes** — used for timing estimates and Preview
- **Phase** — when the stop is active, if phases are on
- **Clue shown to players**
- **Instruction after finding** — optional, e.g. "Shine your UV torch on the napkin"
- **Question and correct answer** — optional, if **Answers** is on
- **Cryptex digit** — optional, if **Cryptex finale** is on
- **"Find me" description** — the exact hiding spot
- **Backup spot** — where to move it if needed
- **Manual code** — the fallback code players can type
- **Pin on the site plan**
- **GPS location** — latitude and longitude, or set it by walking the route
- **Hot or cold** — on/off, unlock delay and target circle, if the feature is on
- **Preview notes** — added while using Preview

You can:

- **Add stop**, move stops up and down, and delete them.
- Give a stop its own **link puzzle** (see section 4).
- Choose **Mini-game** as the stop type to let players solve a game directly from the clue; solving it unlocks the stop and moves to the next clue (or to its optional answer).
- Put the finale at the end. With **Cryptex finale** on, the finale is a **Lockbox** stop and cannot be moved or deleted.

---

## 3. Ways players find a stop

Choose one on each stop's **Arrival** tab; there's nothing to switch on first.

### QR codes

- Each stop gets a printable QR code that opens that stop's link.
- The printed code appears beside the QR as a fallback.
- Download a **print file** as SVG.
- Three print colours: **Sage**, **Brass**, **Ink**.
- Optional **monogram in the centre · 4 cm**.

### NFC tags

- Each stop gets a **Tag link** that can be written to an NFC tag.
- **Copy link**, **Show write QR**, **Write tag now** (Android Chrome where Web NFC is available) and **Test link**.
- Write tags with a free app such as NFC Tools.
- Recommended tags: **NTAG213**; use on-metal tags on metal surfaces.
- Works as a backup trigger on stops that use another type.

### Live staff

- A stop where players get the code or password from a briefed person, e.g. the bartender.
- Put the password or instructions in the clue, instruction or hints; staff then hand over the stop card or code.

### Hidden caches

- A container holds the code players need.
- The stop's manual code is what they type.

### Photo stops

- Players point the camera at the correct photo, e.g. one framed photo among several.
- Upload the **Photo to find**.
- Add up to **12 decoys**.
- Set **How sure the match must be**: **Relaxed**, **Normal** or **Strict**.
- **Try it with the camera** includes a live score meter and last match, so you can calibrate at the venue.
- Recognising a decoy counts as a wrong guess.
- The stop code always works as a fallback; put it on the back of the frame.

### Sight checkpoints

- Players point the camera at an object or image; the game recognises one of up to four reference views.
- An optional outline helps align the camera. A GPS range can be added, but is not required.
- Unlike Photo, Sight does not have an explicit decoy list or a wrong-guess penalty for a decoy.

**Manual code fallback:** every stop has a code, so players can always type it on the Scan screen. A game with QR and NFC off becomes a link-and-code game.

---

## 4. Mini-games

**Builder → Stops → the trigger tab → What the link opens**

A stop's QR code or NFC tag can open straight to the clue, or to a puzzle players must solve first. Alternatively, choose the **Mini-game** stop type: the player opens the game from the clue, and solving it unlocks that stop. Puzzles are generated from the stop's code, and the server checks the player's proof.

Thirteen core mini-games are available, plus five Christmas mini-games:

| Mini-game | What players do | Settings |
|---|---|---|
| **Hold button** | Press and hold a big on-screen button | Hold for 1–15 seconds |
| **Switch puzzle** | Each switch flips itself and its neighbours; turn all lights on; request a new layout | 3–8 switches |
| **Jigsaw** | Tap two tiles to swap them until the picture is whole | 2–5 tiles a side; upload a picture or use a generated one |
| **Sequence game** | Watch the pads light up, then repeat the growing pattern; request a new sequence | 2–8 rounds |
| **Marble run** | Tilt the phone or use arrows to roll a marble to the gold ring; request a new maze | 4–7 squares a side; five speeds; tilt controls on/off |
| **Cipher wheel** | Turn a letter wheel, decode a word, then type it | Hidden word up to 24 letters; shift 1–25; show the key on/off |
| **Safe dial** | Turn a safe dial and set each number | 2–5 numbers from 0–39; clicks on/off |
| **Cryptex** | Turn letter rings to set a code | Custom 3–8 letter code, or generated code and ring count |
| **Rhythm knock** | Listen and watch a knock pattern, then tap it back; request a new pattern | 4–7 knocks; slow, normal or fast pace |
| **Scratch card** | Clear a frosted card and enter the hidden code; request a new card | 3–6 digits; 20–40 patches to clear |
| **Compass lock** | Face a bearing and hold it steady; request a new generated bearing | Generated or chosen bearing; hold time and tolerance; motion or on-screen control |
| **Steady hand** | Centre a bubble and hold it there | Hold time and tolerance; motion or on-screen control |
| **Shake to charge** | Shake the phone or tap to charge | 4–10 separate bursts |

For each one you can edit the **Title** and **Instructions shown to players**, and preview it with **Try it**.

**Mini-games playground: Builder → Mini-games**

- Try every puzzle with the same widget players see.
- Use a **Seed / stop code** to generate a repeatable puzzle.
- **Show solution** reveals the proof and confirms whether the server check accepts it.
- **Load settings from a stop…** and **Save these settings to a stop** move a puzzle between the playground and the game.
- Saving changes the draft; publish to make it live.

---

## 5. Answers and the cryptex finale

### Answers

Turn on **Answers** to make players answer a question after finding a stop.

- **Question**
- **Correct answer**
- **How to match it**
  - **Exact, ignore capitals**
  - **Any from a list (comma-separated)**
  - **Number only**
  - **Any text** — whatever players type is right, as long as it isn't blank. The accepted answer stays empty. Only typing counts: scanning a code doesn't answer it.

Wrong answers can cost points (set in **Hints & scoring**).

### Cryptex finale

Turn on **Cryptex finale** to make the last stop a combination lock.

- Give stops a **Lockbox digit**. The digit is revealed when that stop is solved.
- The combination is the digits **in stop order** (Digit #1, #2, …), even when teams find them in another order on rotated routes.
- The last stop becomes a **Lockbox** where players enter the combination.
- The Lockbox itself does not give a digit.
- The digital cryptex opens the prize message.
- If the last stop is not a Lockbox, the Builder warns you that the combination will still be asked there.
- Turning the feature off removes digits and makes the last stop an ordinary stop.

---

## 6. Hints, scoring and leaderboard

**Builder → Hints & scoring** (shown as **Scoring** when hints are off)

### Hints

- Every stop has exactly **three hints**.
- Hints are shared by the team and revealed in order.
- Set point costs for **Hint 1**, **Hint 2** and **Hint 3**; a cost of zero shows **Free**.
- A hint granted by the Games Master is free.

### Scoring

- **Points per stop solved**
- **Wrong answer penalty**
- **Flag a team after (min at one stop)** — shows the team as needing attention in the Games Master console.

Teams rank by **points, finished status, checkpoints solved, fastest elapsed time, fewest hot-or-cold pings, then team name**.

The Games Master console defaults to rank order and shows each team's elapsed time. **Score details** lists every point change and names the field used to break an equal-score ranking. **Time at checkpoint** switches back to the monitoring order. New archived runs keep score details and tie breakers under **Past runs**; older archived runs retain their original totals only.

### Leaderboard

- **Leaderboard** is an optional feature.
- It shows **team and player rankings**.
- **Hide top three after** a set time, so the finish stays a surprise.

### Hot or cold: meter or radar

When **Hot or cold** is on, **Builder → Scoring → Hot or cold** picks how players hunt outdoor checkpoints:

- **Hot or cold meter** — each ping shows only a band (Cold, Warm, Hot, In the area), never distance or direction. Set **Reading shows for (s)** and **Cooldown between pings (s)**.
- **Radar** — it follows players like a sat nav whenever the radar screen is open (no start button): continuous GPS, smoothed so it doesn't jump, showing the **real distance** at any range and the **direction**: heading-up from the phone's compass, or north-up when the phone has none (iPhones need one tap on **Turn on the compass**). A **wedge** round the arrow shows how sure the direction is, from the player's and the checkpoint's GPS error: narrow far away, widening close in, and a full circle once GPS can't tell (then "use the clue"). The radar asks players to calibrate the compass when an iPhone reports it's off. A reading is logged as a ping every **Time between pings (s)** (15 by default), so the Games Master still sees pings and teammates' phones show the latest one.

New games start on the radar; older games keep the meter until you switch. Pings are free and do not cost points, but they are counted for the Games Master and can break ties. Either way the Games Master sees each ping's band.

---

## 7. Teams, joining and the starter key

### Teams

**Builder → Settings → How it plays → Teams** decides whether players join teams or everyone plays solo.

When teams are on, **Builder → Teams** lets you:

- Add teams with a name and a **wave** (1–4).
- Generate a **team code** for each team: a four-letter name prefix, a hyphen, then eight random letters/digits.
- See which players have joined each team.
- Change a team's wave.

Team codes are made to go on table cards. With Teams off, everyone joins solo.

### Routes (optional)

**Builder → Settings → Routes → Start each team at a different checkpoint** stops teams following each other or crowding one checkpoint. It's off unless you switch it on.

- Every team walks the **same loop**: the checkpoints in your list order, joined at a different point. Each route is the same loop, so none is much longer than another. Order the list as a tidy loop.
- The **finale stays last**. **Everyone starts at checkpoint 1** keeps the first checkpoint first (e.g. a briefing point) before teams join the loop.
- **Send every other team round the loop the other way** gives more variety for the same distance.
- Starts are shared out evenly when the Games Master **starts each wave**, and later waves are shifted round. A team that joins after its wave started takes the least-used start. A wave started before routes were switched on keeps the list order.
- The card shows the **shortest and longest route**, by GPS when every checkpoint has a location, otherwise by the site-plan pins.
- Clues must **stand alone**: teams reach checkpoints in different orders. The card warns about checkpoints with phase opening times.
- Players' "Checkpoint 3 of 12" counts their own route. The Games Master console shows each team's current checkpoint by name.

### Joining

Players join through the game link, a printed QR code or an NFC tag.

- **Team code** — joins an existing team.
- **Starter key** — an optional 4-letter key from an online prelude or Map Tour, needed before joining.
- **Starter QR** — encodes `STARTER-<KEY>`.
- **Solo** — when teams are off, or when a player joins without a team.
- **Carry on with your code** — a new phone or browser can rejoin a team with its team code, or a solo player with their solo code, without losing progress.

The joining phone keeps its place, so a returning player sees **Continue the hunt** instead of joining from scratch.

---

## 8. Timing with phases

**Builder → Phases** (only when the feature is on)

A phase switches a group of stops on and off by time. Use it for:

- A garden that opens after the speeches.
- A bar that only opens in the evening.
- Different parts of the day at a venue.

For each phase you can set:

- **Name**
- **Starts** and **Ends** — blank means no limit at that end.
- **Daily windows** — e.g. 18:00–19:45 and 20:00–23:00; a window may run past midnight.
- **Message before it opens**
- **Message between daily windows**
- **Message after it closes**

Then assign stops to phases in the phase table.

- **Always active** stops ignore phases.
- Outside the schedule, a stop's QR/NFC link, clue, answers and hints show the phase message instead.
- The opening time is added to each message automatically.
- A phase that ends before it starts never opens; the Builder flags it.
- Preview and test runs ignore phase times.
- Publish phase changes to make them live.

---

## 9. Messages and the Games Master console

### Ready-made messages

**Builder → Messages**

Set up two groups:

- **Messages to one team** — appear in the Games Master's Message dialog for a team.
- **Announcements to everyone** — appear above the announcement box, to send now or schedule.

Each message has:

- **Button label**
- **Message**
- **Used for** — To one team / To everyone
- Move up, move down and delete controls

Messages to one team can use `{team}` and `{stop}`, replaced with the team's name and current stop. Picking a ready-made message fills the box and can still be edited before sending.

### Games Master console

**`/gm/<slug>`**

The live console gives the Games Master:

- **Teams playing**, **Reached the cryptex**, **Hints used** and **Need attention** at a glance.
- A team table with stop, digits, time at stop, hints, pings and score.
- **Start wave / Start the hunt**, **Pause all / Resume all**, **End hunt**, **Reveal results**.
- Per-team **Unlock stop**, **Grant hint**, **Hot/cold now** and **Message**.
- **Announcements** sent now or scheduled.
- Live venue map with team positions.
- Phase status.
- An **audit log** of overrides and actions.
- A **Join QR** for players.

Messages and announcements can be sent as ready-made or typed by the Games Master.

---

## 10. Venue map and GPS

### Venue map

**Builder → Venue map**

- Upload the venue's **site plan picture** — a map or a photo of one. Only organisers see it.
- Click the plan to place each stop's pin.
- Pins stay in place if you replace the picture.
- See how many GPS locations are set, and how many hot-or-cold stops still need one.
- Players only see found stops and their current zone; the Games Master sees everything.
- The sample game uses a built-in Sedgeford plan until you upload one.

### Route walk

**Builder → Venue map → Walk the route** (or `/build/<slug>/walk`)

- Walk the route with a phone.
- For each stop: **Set GPS location here**, **Set again here** or **Clear location**.
- Shows accuracy, timestamp, distance and walking time from the previous located stop.
- Warns when the reading is fuzzy (over 30 m, or wider than the hot-or-cold target).
- GPS changes go into the draft; publish them before they affect live play.

### Hot or cold

**Checkpoint → Hiding and printing → Map and GPS → Hot or cold**

- Turn it on for outdoor stops.
- Set **Unlocks after (seconds at this checkpoint)** (30 by default; **Scoring → Hot or cold → Unlocks after** sets every checkpoint at once) and **Target circle (m)**.
- Distance bands: **Cold**, **Warm**, **Hot**, **In the area** (the meter shows these; the radar shows the distance and direction).
- Needs a real GPS reading. A site-plan estimate is not enough.
- Setup later confirms the location on site.

---

## 11. Setup and crew tools

These screens help a team install and pack down the hunt. The Setup plan reads the **published** hunt, so publish location changes first.

### Setup plan

**Builder → Setup**

- Status counts: **Verified in place**, **Placed, not yet scanned**, **Not placed yet**, and **Problems**.
- A **What goes where** table with item, stop, exact spot, link/QR/NFC, GPS, route and status.
- Statuses: **Verified**, **Placed**, **Not placed**, **Problem**.
- **Kit list** with packed ticks and quantities.
- **Crew routes**, with verified counts per route.
- GPS warnings when hot-or-cold stops have no location, when site GPS does not match the plan, or when stop locations changed since the last publish.
- **Print placement sheets**
- **Print QR & NFC tag sheet**
- **Pack-down list**
- **Open crew walkthrough**

The setup plan shows a 10:00–13:00 install window on the hunt date.

### Setup walk (crew phone)

**`/setup/walk`**

For each item, crew can:

1. **Place it**
2. **Scan to register** it (or confirm it in place)
3. **Confirm or set its GPS location**
4. **Take a photo in place** — used for the "find me" hint and pack-down

Crew can also check the phone signal at the spot (optional), and can skip GPS for indoor items. If the reading differs from the planned spot, crew choose whether to keep the new position or move the item.

---

## 12. Testing before the day

**Builder → Preview**

Preview never changes the live hunt.

### 1. Preview

- Walk through the stops using a script.
- Simulate **Scanned the QR**, **Tapped the NFC tag**, **Scanned the photo**, **Typed the code**, **Solved the challenge**, **Been given the napkin** or **Opened the AR scene**.
- Check answers, combinations and hints.
- Add notes with quick chips such as **Clue unclear**, **Two possible answers**, **Too easy**, **Too hard**, **Hint gives too much** or **Handoff confusing**.
- See **Timing**, **Score so far** and a **Phone preview**.
- Preview notes are saved to the stop's draft.

### 2. Test run

**`/gm/<slug>/test`**

- Add **test teams** and play with real phones using test team codes.
- Test teams, scores and hints never reach the real leaderboard.
- See average hunt time, slowest stop, hints used, wrong tries and stops to review.
- Get suggested fixes, such as sharpening a clue or starting earlier.
- **Export report** as Markdown, including tester comments.
- **Clear test data** before the real hunt.

---

## 13. Import, export and reuse

**Builder → Settings → Import & export**

- **Export hunt + setup plan** — a JSON hunt file including the setup plan and kit list.
- **Export hunt only** — the hunt without setup data.
- **Export stops as CSV** — for spreadsheets.
- **Import hunt file…** — replaces the draft only; teams and the game link stay unchanged.

A hunt file holds stops, clues, answers, hints, codes, challenge settings, placement and hot-or-cold settings, plus scoring. Use it to back up, share with a co-organiser, or start a new venue from an existing game.

Import shows a preview with title, venue, stop count, challenge count and warnings, and can optionally replace the setup plan and kit list.

**Setup photos are not included in exports. GPS readings and placement status are.**

You can also start a new game as a **Copy** of an existing one. A copy includes the draft stops, settings, messages, team codes and kit list, but not players, progress or published versions.

---

## 14. What players get

This is the player experience your game settings control:

- Join by game link, QR, NFC tag, team code or starter key.
- **Welcome back** and **Continue the hunt** on a phone that has already joined.
- **Carry on with your code** on a new phone or browser.
- Scan QR codes with the camera, tap NFC tags, or type a code.
- Solve link puzzles before the clue opens.
- Point the camera at a photo for Photo stops.
- Read the clue, answer a question, and reveal up to three hints.
- See the hot-or-cold meter on enabled outdoor stops.
- See the leaderboard, with the top three optionally hidden later.
- Enter the cryptex combination at the finale.
- Receive messages from the Games Master.
- Install **Player**, **Builder** or **Games Master** as separate apps where the device supports it.
- Keep playing offline once the hunt has been opened with signal: tag/QR links and puzzles open from the phone's copy, and progress syncs when signal returns.

Camera QR scanning, NFC writing and GPS need a secure context. `localhost` works; a phone on your local network needs HTTPS.

---

## 15. Good to know: limits and current gaps

### Limits

- **Zones** are fixed to **Main Hall**, **West Wing** and **Grounds**. Use the stop's **Location**, **"Find me"** and clue for finer placement. You can upload a site-plan picture, but there is no per-game zone editor yet.
- **Hints** are exactly three per stop.
- **Team waves** are 1–4.
- **Photo stops** allow up to 12 decoys.
- **QR codes** use three colours; the centre monogram is a fixed **S**.
- **Link puzzles** are generated from the stop code. You can configure their settings and seed, but not hand-author a custom puzzle layout. Players can request a new generated layout in Switch puzzle, Sequence game (a new sequence), Marble run, Fairy Light Untangler, Sleigh Route and Wrapping Paper Fold, as well as a new pattern, card or bearing in Rhythm knock, Scratch card and Compass lock. The server checks the proof against the layout the player was given.
- **The cryptex finale** is always the last stop, and its combination uses digits in stop order. The separate **Cryptex mini-game** can be used at any Mini-game stop with its own letter code.
- **Live staff** and **Hidden caches** use the stop code as the trigger. Put staff passwords and cache instructions in the clue, instruction or hints.
- Challenge ranges: hold 1–15 seconds; 3–8 switches; jigsaw 2–5 tiles a side; sequence 2–8 rounds; marble 4–7 squares a side and five speeds; cipher shift 1–25 and word up to 24 letters; safe dial 2–5 numbers from 0–39.
- **Setup plan** uses the published hunt, not the draft.
- **Phases** are ignored by Preview and test runs.
- **Hot or cold** needs a real GPS reading; a site-plan estimate is not enough.
- **Setup photos** are not included in exports.
- **Local games** live in the browser that made them. Use **Export** to back them up, or **Move to server** to share them.
- **Publishing** is required before changes reach players. Published versions are immutable and live play always uses the latest one.

### Not wired yet

- In-browser NFC writing needs Web NFC, typically Android Chrome. Otherwise use an app such as NFC Tools.

---

## 16. Quick recipes

### Dinner-table or indoor game

Turn off **Hot or cold**, **Phases** and **Photo stops**. Use **QR codes**, **NFC tags**, **Hidden caches** and **Live staff** as triggers. Keep **Answers**, **Hints**, **Teams**, **Leaderboard**, **Starter key** and **Cryptex finale** on. Upload or print cards for the table, then use **Setup** and **Playtest**.

### Outdoor venue or estate

Use **QR codes + NFC tags** for most stops, with **GPS** and **Hot or cold** on outdoor ones. Add **Phases** for timed areas, **Photo stops** for framed pictures or landmarks, and **Answers** plus **Cryptex finale** for the finish. Walk the route with a phone before publishing.

### Bar, café or staffed venue

Use **Live staff** stops for password handovers, plus **QR codes** on menus or tables. Keep the Game Master console open for messages and unlocks. Use **Hidden caches** for table or room-based surprises.

---

## 17. Builder checklist

- [ ] Choose the game's features and turn off anything you do not need.
- [ ] Set the game link and title.
- [ ] Write each stop: clue, location, find-me text and manual code.
- [ ] Pick the trigger for each stop: QR, NFC, staff, cache or photo.
- [ ] Add link puzzles where the stop should be earned.
- [ ] Add answers and cryptex digits if using them.
- [ ] Write all three hints and set their costs.
- [ ] Set scoring, flags and leaderboard hiding.
- [ ] Add teams, codes and waves.
- [ ] Write Games Master messages and announcements.
- [ ] Upload the site plan and place pins.
- [ ] Walk the route to set GPS; enable hot or cold where needed.
- [ ] Add phases and their closed messages.
- [ ] Go through it in Preview.
- [ ] Print placement sheets and QR/NFC tag sheets.
- [ ] Walk Setup on site, with the signal check at each spot.
- [ ] Do a test run with test teams, export the report, then clear test data.
- [ ] Publish and open the Games Master console.

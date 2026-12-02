# Treasure Hunt Master (Plan + Stop Types + App Sketch)

Consolidated reference for the wedding venue treasure hunt plan, stop typing/naming, and app feature sketch (builder + play/runtime).

---

## Part 1 — Wedding Venue Treasure Hunt Plan (from source PDF)

### Title
**Multi-Tech Wedding Venue Treasure Hunt Plan** — A two-phase blueprint combining online clues, NFC, QR codes, tactile props, and augmented reality.

### Concept Overview
This experience unfolds in two distinct phases. Phase 1 builds anticipation prior to arrival using digital puzzles to unlock a starter key. Phase 2 takes place live on-site at the wedding destination, blending discreet physical triggers (NFC tags, custom QR codes, hidden caches) with interactive Augmented Reality (AR) overlays to guide players through the venue grounds.

### Phase 1: The Online Prelude (Pre-Arrival)
Deploy these digital puzzles in the days leading up to the event (or during travel to the destination) so participants arrive with their **“Starter Key”** ready.

#### 1) Interactive Google My Maps Tour
Create a private custom map featuring meaningful locations from your relationship. Each pin holds a trivia question; the first letters of the answers spell out a 4-letter starter password.

#### 2) Digital Escape Room (Google Forms)
Build a multi-section Google Form using Response Validation so players cannot advance until they enter the exact answer to a personal riddle or photo puzzle. The final screen displays a **Starter QR Code** to screenshot for Phase 2.

#### 3) Cropped Venue Detail & Audio Cipher
- **Visual Recon:** Send a tightly cropped photo of an architectural feature at the venue (a statue, garden arch, or stained-glass window) to spot upon arrival.
- **Audio Clue:** Send a short WhatsApp voice note with subtle background audio (church bells, a specific song, or Morse code) hinting at the first physical starting point.

### Phase 2: The On-Site Venue Hunt
Once at the destination, use non-invasive, venue-friendly triggers that blend seamlessly into the wedding decor while encouraging exploration.

#### A. Seamless Digital Triggers (NFC & QR)
**Discreet NFC “Tap” Props** — Program **NTAG213** stickers and hide them inside wedding decor (under a centerpiece, inside the guestbook cover, on coasters, tucked into florals). Tapping a phone launches a private video clue or riddle.

**Camouflaged Branded QR Codes** — Custom-coloured QR codes (e.g., QRCode Monkey/Hovercode) matching the palette, printed on faux “Reserved” plaques, bespoke bottle labels, or vintage bookmarks.

#### B. Augmented Reality (AR) Experiences
Browser-based WebAR (e.g., **MyWebAR**, **8th Wall**, **Adobe Aero**) so no app install is required (QR/NFC can launch the AR camera).

- **AR Image-Tracked Artwork & Signage:** trigger tied to welcome sign/menu/painting; the static image comes to life: a video message from the couple, hidden floating symbols, or an animated 3D arrow pointing to the next clue.
- **Floating 3D Virtual Props & Clues:** QR/NFC in open areas (courtyard, garden lawn) spawns a 3D object (e.g. a floating treasure chest, virtual rings, glowing constellations); players walk around it on-screen to read a passcode on the back.
- **Custom AR Celebration Filter & Toast Finale:** an Instagram/Snapchat or WebAR face-and-world filter (bespoke wedding graphics, virtual confetti, a floating digital guestbook banner) for a commemorative photo as proof of completion.

#### C. Tactile, Sensory & Live Interactions
- **The Bartender “Password”:** brief staff; correct phrase earns a UV-ink stamped napkin (revealed with mini UV keychain torch) or a physical brass key.
- **Nano-Geocaches:** tiny waterproof magnetic containers in outdoor metal spots with micro-scroll/cipher digits.
- **The Venue Cryptex / Lockbox:** central locked container opened by digits from NFC/QR/AR stations; reveals final prize (e.g., champagne, letters, favours).

### Master Tech & Clue Sequence Matrix
| Stage | Location | Tech / Mechanic | Player Action & Output |
|---|---|---|---|
| **Phase 1 Prelude** | Online (Pre-Arrival) | Google My Maps + Locked Google Form | Solve relationship trivia to unlock a screenshot of the Starter QR Code and first venue landmark hint. |
| **Stop 1: Arrival** | Venue Entrance / Garden Arch | Cropped Photo + NFC Tag | Locate the architectural detail from Phase 1; tap hidden NFC sticker to launch a video riddle leading to the bar. |
| **Stop 2: Refreshment** | Main Bar / Lounge | Live Staff Password + UV Ink Napkin | Give secret phrase to bartender; use mini UV torch on napkin to reveal **Digit #1** and a garden bench clue. |
| **Stop 3: Grounds** | Garden Bench / Courtyard | Camouflaged QR + 3D AR Object | Scan plaque QR code; walk around the floating 3D AR object on screen to spot **Digit #2** on its reverse side. |
| **Stop 4: Hidden Nook** | Iron Gate / Outdoor Lantern | Magnetic Nano-Cache + Image-Tracked AR | Retrieve micro-scroll directing to a framed venue painting; scan painting with AR to animate **Digits #3 & #4**. |
| **Finale: Reveal** | Reception / Cake Table Lounge | 4-Digit Lockbox + AR Celebration Filter | Enter the 4-digit code to open the keepsake chest; scan final lid QR to launch the AR confetti photo toast. |

### Venue Logistics & Execution Checklist
- **Verify Wi-Fi & mobile signal:** historic manors and rural venues often have thick stone walls and weak reception. Confirm guest Wi-Fi reaches garden stops, and keep WebAR files lightweight (**under 5–10 MB**) for fast loading.
- **Coordinate with venue staff:** give the venue coordinator a **placement map** of all temporary stickers, plaques and magnetic caches so catering or housekeeping staff don't clear them away.
- **Test device compatibility:** confirm WebAR links open smoothly in default mobile browsers (Safari on iOS, Chrome on Android) without app downloads.
- **Set up a "lifeline":** a dedicated WhatsApp contact or automated SMS keyword (e.g. texting **HINT**) in case a player gets stuck or a garden area is temporarily busy with photos. (The app's "Message the Games Master" covers this in-app; keep the WhatsApp/SMS route as the out-of-app fallback.)

### Notes (from plan)
- Source: `Wedding_Venue_Treasure_Hunt_Plan.pdf`, fully transcribed here and then removed from the repo (still in git history: `git show 2bfd237:Wedding_Venue_Treasure_Hunt_Plan.pdf > plan.pdf`).
- 8th Wall (named above) is no longer available as a hosted service; see `treasure-hunt-design/HANDOFF.md` → Tech stack → AR.

---

## Part 2 — Stop Types & Naming (tracking)

### Naming decision
Use **“Stops”** for clue nodes/checkpoints in this experience.

### Stop types (by category/mechanic)
- **NFC “Tap” stops (digital trigger):** NTAG213 tags hidden in decor; tapping launches video clue/riddle.
- **QR code stops (digital trigger):** camouflaged/branded QR codes in-theme leading to clues/content.
- **AR stops (WebAR via QR/NFC, no app):** image-tracked AR; floating 3D AR prop stops (inspect object on-screen for codes/info); AR celebration/filter finale stop.
- **Live/staff-assisted stops:** secret password to briefed staff → UV-ink item (mini UV torch) or physical key.
- **Hidden physical cache stops:** nano-geocaches in outdoor metal spots with micro-scroll/cipher digits.
- **Final lockbox/solution stop (grand finale):** locked container opened by collected digits; reveals final prize.
- **Photo stops (to do):** the player finds the stop by pointing the camera at the correct photo (e.g. one framed photo among decoys); recognised on the phone. Design: `docs/BUILD_PLAN.md` → Feature backlog.

### Example stop contexts (from matrix)
- **Phase 1 Prelude (online):** Maps + locked Form → Starter QR + first landmark hint.
- **Stop 1: Arrival** (Venue Entrance / Garden Arch): cropped photo + NFC tag.
- **Stop 2: Refreshment** (Main Bar / Lounge): staff password + UV ink napkin.
- **Stop 3: Grounds** (Garden Bench / Courtyard): QR + 3D AR object.
- **Stop 4: Hidden Nook** (Iron Gate / Outdoor Lantern): nano-cache + image-tracked AR.
- **Finale: Reveal** (Reception / Cake Table Lounge): 4-digit lockbox + AR celebration filter.

### Open questions / TODO
- Confirm final count/order of stops and which types per stop.
- Assign exact physical/digital placements per venue.
- Define required outputs per stop (codes, digits, media links, AR assets).
- Confirm staff briefing details for live-assisted stops.
- Confirm finale prize/container and digit assembly rules.

---

## Part 3 — App Features Sketch (Builder + Play/Runtime)

### Overview
This product is a **treasure hunt builder** (authoring/configuration) **and** a **play/runtime** app (participant experience + operator controls). Features extend core **Stops** with authoring, collaboration/competition, navigation aids, progression aids (hints/scoring), and operator tooling.

### Teams (optional)
- Join/assign teams; shared progress/state options; team identity; join via code/link/QR.
- Notes: solo vs team toggle, conflict handling on shared state, scoring impact.

### Leaderboards (optional)
- Rankings by time/points/completion (team and/or individual). Metrics can include hints/penalties. Live vs finale display; fairness and privacy considerations.

### Radar / Range Finder Display (optional)
- Proximity UI (bands/blips) to hint nearby Stops/objects; can pair with AR or be hint-only.
- **Sensing:** Bluetooth beacons (BLE, RSSI bands; better indoors), GPS/geofences (coarse outdoor), or hybrid.
- Notes: beacon placement/batteries, permissions, signal variability (use bands), avoid unsafe searching, gate vs hint-only.

### Hint Levels (optional)
- Progressive hints per Stop (tiered), limits, in-app delivery by mechanic. Costs/penalties paired with scoring. Games Master can grant overrides.
- Notes: free vs paid, cooldowns, sharing in team mode.

### Scoring Systems (optional)
- Models: points-based, time-based, or hybrid. Elements: base points, bonuses, hint/wrong-attempt penalties. Define team vs individual scoring and primary ranking metric; consider showing score live vs end; log overrides/anti-gaming measures.

### GPS Coordinates (optional)
- Geofences/target points, area confirmation, optional puzzle use of coords. Notes: indoor accuracy, permissions/battery, fallbacks (manual codes/staff).

### Treasure Hunt Builder (authoring)
- Configure hunt metadata/phases; build ordered **Stops** (type, context, actions); attach assets (media, QR/NFC targets — including workflows to **code/program NFC tags** — and **printable QR codes with custom styles, formats, colours, logos, and sizing**, AR config, prompts/cache notes).
- Configure hints, scoring, teams/leaderboard/waves, GPS geofences/coords and BLE beacon notes/bands behavior.
- Preview/test mode (simulate scans/AR/hints). **Tabletop playtesting:** step through script digitally/on-paper to validate flow, timing, hint/scoring balance, finale before on-site tests.
- Notes: multi-hunt/versioning/drafts, roles (owner/editor/games master), templates/export/import.

### Games Master Overview (operator view / play-time controls)
- Live monitoring (team/player state, progress, timestamps, hints). Manual overrides (unlock/grant/complete/message). Event controls (waves, pause, announcements, end). Audit log.
- Notes: access control, offline/connectivity needs, tie-in to leaderboards/finale.

### Cross-cutting considerations
- Mobile web first (QR/NFC/AR-friendly). Offline/resilience planning. Privacy (location, photos, team data). Accessibility/fallbacks when GPS/radar/AR hard to use.

### Platform & delivery (advice)
- **Hosted web app (recommended):** Builder (authoring) and Games Master/ops dashboards as responsive web apps (desktop/tablet friendly). Easier deployment and iteration than app stores.
- **Participant app: PWA-first (recommended starting point):** mobile web/PWA for join/play flow, hints, progress, maps, and launching AR/links. Use camera-based QR scanning in-browser with manual-entry fallback.
- **NFC strategy (important):** prefer programming tags with a **URL/record that opens the PWA/page** so taps work on most phones without requiring in-app Web NFC. Reserve **Web NFC** only for advanced in-app read/write needs (mainly Android; iOS Safari does not support Web NFC). Plan fallbacks (QR or manual code) if NFC tap is unreliable.
- **AR:** many WebAR experiences run in mobile browsers; launch from PWA links and test target devices/lighting.
- **GPS:** Geolocation works in PWAs with permission (coarse outdoors); expect poor indoor accuracy—use fallbacks.
- **Bluetooth beacons / radar ranging:** **not well supported** for multi-beacon RSSI scanning/radar UX in standard browser PWAs (Web Bluetooth is not a substitute for beacon advertisement scanning). Treat BLE “radar/range finder” as **optional/native-likely** or limit to foreground hints with careful UX; consider a native/wrapper app later if BLE ranging is a must-have. GPS zones or manual check-ins can substitute.
- **PWA capability summary:** PWAs can cover QR, camera, GPS (permissioned), and launching WebAR/links well; they do **not** reliably provide full NFC write/read parity on iOS and do **not** provide robust BLE beacon scanning for range-finder style features.

### Suggested next steps
- Decide MVP split: builder-first vs play/runtime-first (or both).
- Pick minimal viable set (e.g., Builder for Stops + basic play flow + Games Master overrides).
- Data model basics: Hunt, Stop, Asset/Content, Player, Team, Progress, HintsUsed, Score/Time, Event/Session, Beacon/Geo config.
- Define hint policy and primary scoring model.
- Wire features to the **Stops** list and sequence matrix.

---

## Part 4 — Planning To-Dos (flesh out later / track now)

### General fleshing-out checklist
- **Per-Stop clue content (end-to-end):** riddles/questions, answers/validation, media/actions, and handoffs to next Stop (beyond current matrix).
- **Finale mechanics:** total digits/codes, which Stops produce what, lockbox/cryptex rules, prize contents, and Games Master fallback if stuck.
- **Physical placements & assets:** exact spots, print specs/materials/weatherproofing, install/test timeline and owners.
- **NFC/QR execution:** tag types/counts, payloads/URLs, QR destinations/design files, device/browser test checklist.
- **AR specifics:** chosen WebAR platform, targets/3D assets, hosting, load/fallback behavior, lighting/location constraints.
- **Live/staff-assisted script:** exact wording, password flow, UV item details, staff cheat sheet/training, backups if staff unavailable.
- **Run of show & logistics:** Prelude send schedule, on-site windows, roles (including Games Master), wave/start rules, comms plan.
- **Product/MVP decisions:** builder vs play-first priority, auth/join (codes/links), offline behavior, primary scoring metric if used.
- **Navigation/proximity:** GPS vs BLE vs neither per Stop, beacon list/placement if used, geofence radii, fallbacks on signal failure.
- **Accessibility & safety:** alternatives for AR/NFC/GPS/barriers, language needs, venue safety (“no unsafe searching”).
- **Testing:** tabletop playtest → on-site tech rehearsal → small-group dry run with pass/fail checks per Stop.

### Locations, Rooms & Maps (to flesh out later)
- **Venue map base:** obtain floor/site plan(s); mark entrances, zones, staff-only areas; separate maps/labels for levels if needed.
- **Room/zone inventory:** named spaces with indoor/outdoor, lighting, connectivity/reliability notes (GPS/BLE/cell), crowding risk.
- **Stop-to-location mapping:** for each Stop record zone/room/landmark, precise placement notes, and backup location if unavailable.
- **Map annotations for play:** numbered pins, allowed paths, no-go areas, phase/time constraints (e.g., bar hours).
- **In-app map usage:** upload static maps per area/overview; optional “near Zone B” hints; optional geofence/BLE zone overlays (hint-only or gated, decide later).
- **Indoor/outdoor notes:** indoors favor BLE/NFC/QR/check-in over GPS; outdoors plan weatherproofing and AR/image target constraints.
- **Games Master map (private):** all Stop locations, optional team tracking view, staff/lock notes.
- **Assets checklist:** versioned map files, labeled photos per Stop spot, short “find me” fallback text per Stop.

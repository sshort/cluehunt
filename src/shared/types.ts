import type { YoungGame } from './young';
import type { MadePuzzle } from './puzzles';
// Shared domain types. Mirrors the handoff's "Data model (starting point)".
// Everything a team has done is an Event; score, digits and ranks are derived.

import type { PhotoSig, Strictness } from './photomatch';

export type StopType = 'Clue' | 'QR' | 'NFC' | 'QR + NFC' | 'Live staff' | 'Hidden cache' | 'Lockbox' | 'Photo' | 'Mini-game' | 'Sight';

/** One reference view of a Sight checkpoint's subject. */
export interface SightRef {
  emb: string; // image fingerprint: a MobileNet embedding, int8 base64 (src/shared/sight.ts)
  zoom?: string[]; // fingerprints of other views of the photo: its middle zoomed in, and (fp 2) square views
  fp?: number; // 2: fingerprinted with the square views (src/components/sightViews.ts)
  heading?: number; // compass heading the photo was taken facing, 0–359
  photo?: string; // the reference photo (organisers only: players' copy drops it)
  /** Made from a puzzle's picture (Use the jigsaw's picture): which puzzle, and its picture then. Builder → Issues says when it's changed since. */
  fromPuzzle?: { id: string; picture: string };
}
/** A Sight checkpoint is found by pointing the camera at a real thing: a sculpture, building, tree or sign. */
export interface SightStop {
  refs: SightRef[]; // 1–4 views, ideally from different sides
  ghost?: string; // outline of the first view, laid over the camera to line it up
  showGhost: boolean;
  threshold: number; // similarity needed, about 0.6–0.85
  radiusM: number; // the scanner opens within this distance of the checkpoint's GPS
  /**
   * Fingerprints of this checkpoint's other versions (the default's, other Builder teams'): worked out
   * for each team's copy (huntForClueSet), never stored, so a team's camera must tell its own apart.
   */
  rivals?: string[];
}

/** One photo a Photo stop knows: its fingerprint, shape, and a small thumbnail (Builder only). */
export interface PhotoRef {
  sig: PhotoSig;
  aspect: number; // width / height
  thumb?: string; // small JPEG data URL, for the Builder
  label?: string; // e.g. the file name
}

/** A Photo stop is found by pointing the camera at the target photo. Decoys are the photos near it. */
export interface PhotoStop {
  target?: PhotoRef;
  decoys: PhotoRef[];
  strictness: Strictness;
  /** An outline of the photo (white edges, transparent PNG), laid over the frame to line it up. */
  ghost?: string;
  showGhost?: boolean;
  /**
   * This checkpoint's other versions' photos (the default's, other Builder teams'): worked out for
   * each team's copy (huntForClueSet), never stored. Seeing one is no wrong guess: it's another team's.
   */
  rivals?: PhotoRef[];
}
export const MATCH_RULES = ['exact', 'list', 'number', 'any'] as const;
/** How a typed answer is matched. 'any': whatever they type, as long as it isn't blank (`value` stays ''). */
export type MatchRule = (typeof MATCH_RULES)[number];

export interface HotColdConfig {
  enabled: boolean;
  unlockMin: number; // minutes at the stop before the meter or radar unlocks (fractions allowed: the Builder sets it in seconds)
  radiusM: number; // target circle ("In the area")
  /** @deprecated legacy target; the stop's `gps` is the target now (read via E.stopGps). */
  lat?: number;
  lng?: number;
}

// Where a stop is. Set while building (route walk, or typed in), confirmed or set
// on site during setup. It is the hot-or-cold target and what setup checks against.
/** A room's name at a place on a plan (0-100 × 0-70): placing a pin near it names the checkpoint's location. */
export interface PlanRoom { name: string; x: number; y: number }
/** One plan picture: a floor or area of the venue. The main plan is the hunt's sitePlan (id ''). */
export interface PlanFloor { id: string; name: string; plan?: string; fit?: 'shape' | 'fill' | 'fit'; rooms?: PlanRoom[]; geo?: GeoAnchor[] }
/** The same spot on a plan (x, y) and on the real map: two or more line the plan up with the map. */
export interface GeoAnchor { x: number; y: number; lat: number; lng: number }

/** Players' phones: Outdoor (high contrast for daylight), Indoor (dark, for dim rooms), or Automatic (each phone's own setting). */
export type PlayerTheme = 'outdoor' | 'indoor' | 'auto';

/** How the venue is mapped: a real map from GPS, a site plan picture, or both. */
export type VenueMapStyle = 'gps' | 'plan' | 'both';

export type GpsSource = 'walk' | 'setup' | 'manual' | 'estimate' | 'map' | 'photo';

export interface StopGps {
  lat: number;
  lng: number;
  acc?: number; // metres, for readings
  at?: number;
  by: GpsSource; // estimate = placeholder from the site plan, not a real reading
}

// What the stop's QR / NFC link opens: a puzzle that must be solved before the
// stop counts as found. Puzzles are generated from the stop code.
export type ChallengeKind =
  | 'button' | 'switches' | 'jigsaw' | 'sequence' | 'marble' | 'cipher' | 'dial' | 'rhythm' | 'scratch'
  | 'compass' | 'steady' | 'shake' | 'cryptex'
  | 'activity' // a game or activity away from the phone: players say when they've done it
  // Christmas set
  | 'cracker' | 'lights' | 'sleigh' | 'chimes' | 'wrapping';

export type CrackerSpeed = 'slow' | 'medium' | 'fast';
export type LightsPalette = 'multicolour' | 'warm';
export type ChimesMelody = 'jingle' | 'deck' | 'wish' | 'twelve' | 'hark' | 'faithful' | 'random';
export type WrapPattern = 'candy' | 'tartan' | 'holly';

export type MarbleDir = 'up' | 'down' | 'left' | 'right';

export interface Challenge {
  kind: ChallengeKind;
  title: string;
  prompt: string;
  holdSec?: number; // button, compass, steady
  size?: number; // switches: count · jigsaw: grid side · marble: grid side
  rounds?: number; // sequence
  image?: string; // jigsaw picture URL (defaults to a generated one)
  allowTilt?: boolean; // marble: offer tilt controls when the device supports them
  rollSpeed?: number; // marble: 1 (slowest) to 5 (fastest); steady hand: how lively the ball is, 1 (gentlest) to 5 (wildest); default 3
  word?: string; // cipher hidden word or cryptex code (blank = picked from the stop code)
  shift?: number; // cipher: Caesar shift 1–25 (blank = picked from the stop code)
  showKey?: boolean; // cipher: show one letter pair (A = D) as the key; default on
  tumblers?: number; // dial: number count 2–5; cryptex: letter count 3–8
  target?: number[]; // dial: the combination, each 0–39 (blank = picked from the stop code)
  clicks?: boolean; // dial: the dial clicks on the right number; default on
  beats?: number; // rhythm: number of knocks, 4–7
  pace?: number; // rhythm: 1 slow, 2 normal, 3 fast
  digits?: number; // scratch: number of hidden digits, 3–6
  patches?: number; // scratch: patches to clear, 20–40
  bearing?: number; // compass: target heading in degrees; blank = generated
  tolerance?: number; // compass or steady: target window in degrees
  shakes?: number; // shake: bursts needed, 4–10
  pulls?: number; // cracker: pulls in a row, 2–5 (default 3)
  speed?: CrackerSpeed; // cracker: how fast the tension needle swings (default medium)
  bulbs?: number; // lights: bulbs on the string, 6–14 (default 8)
  palette?: LightsPalette; // lights: coloured or warm-white bulbs
  blocked?: number; // sleigh: snowy trees blocking roofs, 0–4 (grid side is `size`, 4–6)
  melody?: ChimesMelody; // chimes: the carol (default Jingle Bells)
  notes?: number; // chimes: notes to ring back, 4–10 (default 6)
  flaps?: number; // wrapping: flaps to fold, 3–6 (default 4)
  pattern?: WrapPattern; // wrapping: the paper's print
}

// A phase groups stops and opens / closes them on a schedule: an optional start
// and end (local 'YYYY-MM-DDTHH:MM'; blank = no limit) and, optionally, one or
// more daily windows ('HH:MM'–'HH:MM'; a window may run past midnight). Outside
// the schedule its links and clues show a message instead of proceeding.
export interface DailyWindow {
  from: string;
  to: string;
}

export interface Phase {
  id: string;
  name: string;
  start?: string;
  end?: string;
  daily?: DailyWindow[]; // none: open all day between start and end
  beforeMsg: string; // before it first opens
  betweenMsg: string; // outside today's windows
  afterMsg: string; // after it has closed for good
}

export interface Stop {
  id: string;
  name: string; // the place the clue leads to
  location: string; // where in the venue
  zone: string; // the area of the venue (the hunt's own names; groups stops in the Builder and setup routes)
  type: StopType;
  clue: string; // riddle shown to players
  code: string; // trigger code printed beside the QR and written to the NFC tag
  answer?: { value: string; match: MatchRule; prompt: string; hashes?: string[] }; // optional second step after finding · players' copy: value blank, hashes of each accepted form (seal.ts)
  /** The physical puzzle the default clues play here: a puzzle's id, or 'none'. Missing: the first puzzle placed here. */
  puzzleId?: string;
  /** Printed on the default clues' team card for the puzzle here. */
  cardText?: string;
  instruction?: string; // e.g. "Shine your UV torch on the card"
  /** The Games Master checks the team's work (a finished puzzle, say) before it moves on: a solve here waits for their Approve. */
  gmCheck?: boolean;
  digit?: number; // lockbox digit this stop unlocks (absent from players' copy: see sealedDigit)
  lock?: PhysicalLock; // the finale only: a real cryptex or padlock instead of the one on the phone
  opensWith?: 'word'; // the finale only: its wheels are letters, set to the mystery word (missing: number wheels, the checkpoints' digits)
  sealedDigit?: number[]; // players' copy: the digit, sealed per accepted answer form (seal.ts)
  letter?: string; // one letter (A–Z) of the hunt's mystery word that this stop gives (absent from players' copy: see sealedLetter)
  sealedLetter?: number[]; // players' copy: the letter (0–25), sealed per accepted answer form, like sealedDigit
  hints: [string, string, string];
  phaseId?: string; // no phase: always open
  gps?: StopGps;
  challenge?: Challenge; // must be solved on the link before the stop proceeds
  photo?: PhotoStop; // Photo stops: the photo to find (and decoys)
  sight?: SightStop; // Sight stops: what the camera must recognise
  findMe: string; // exact hiding spot
  spotPhoto?: string; // organisers' photo of the spot (Builder and setup only; never sent to players)
  backupSpot: string;
  estMin: number;
  hotCold: HotColdConfig;
  map: { x: number; y: number; unplaced?: true; floor?: string }; // floor: a PlanFloor id (missing: the main plan) // pin on the site plan (0-100 %); unplaced: added since, not put on the plan yet
  notes: string[]; // playtest notes
}

/**
 * A real lock at the finale, set to the combination (the digits in checkpoint order). How a team's
 * finish is recorded: `code`, they enter the same digits on the phone; `word`, they type the word
 * they find inside (the finale's answer); `host`, the Games Master marks them finished (Unlock).
 */
export interface PhysicalLock {
  kind: 'cryptex' | 'padlock';
  wheels?: number; // how many number wheels it has (the Builder checks the digit count matches)
  finish: 'code' | 'word' | 'host';
  /**
   * A second real lock on the same box: a combination lock with this code, digits (a padlock, '347') or
   * numbers of one or two digits joined by dashes (a safe-style dial, '12-34-56'). The first team
   * to reach the finale opens the lock above; every team after it gets this code on the phone once it
   * enters the combination (players' copy: code blank, `sealed` holds it, opened by the combination).
   */
  second?: { code: string; sealed?: number[] };
}

/**
 * A mystery word (players see "Mystery Word", or a title like "Letters from Santa") whose letters some checkpoints give, one each, in no useful
 * order; at `stopId` players unscramble them, and the word is that checkpoint's answer.
 */
export interface MysteryWord {
  word: string; // letters only, upper case; blank in players' copy
  stopId: string; // where it's asked for: its answer is the word
  title?: string; // what players see it called; missing: "Mystery Word"
}

/** What one Builder team sees differently at a checkpoint. Anything missing uses the checkpoint default. */
export interface ClueSetOverride {
  clue?: string;
  answer?: { prompt: string; value: string; match: MatchRule };
  challenge?: Challenge; // its own mini-game (a different jigsaw picture, cipher word…)
  photo?: PhotoStop; // Photo stops: its own photo to find
  sight?: SightStop; // Sight stops: its own thing to recognise
  /** The physical puzzle (Builder → Puzzles) this team plays here: a puzzle's id, or 'none'. Missing: the default's. */
  puzzleId?: string;
  /** Printed on this team's card for the puzzle here (a letter grid's riddle saying which grid is theirs). */
  cardText?: string;
  /** This team's three hints, in order; a blank one uses the default's hint in that place. */
  hints?: string[];
}

/**
 * A Builder team: a logical team ("Red", "Blue") with its own clues, answers and pictures.
 * Design-time only: no join codes or players. The Games Master links each live team
 * (which has the join code) to one of these before its wave starts; several live teams may share one.
 */
export interface ClueSet {
  id: string;
  name: string;
  overrides: Record<string, ClueSetOverride>;
  symbol?: string; // an emoji for the team: its piece on the map, by its name on leaderboards and cards
  logo?: string; // optional picture (an /api/media/… address, web address or data URL) used in place of the symbol where there's room
}

/** How a team looks: its logo where there's room, else its symbol. */
export interface TeamMark {
  symbol?: string;
  logo?: string;
}

/**
 * A join code printed from the Builder before the day: only a code and the name on its card.
 * It is not a team. The first player to join with it makes a live team in the running game
 * (server play.ts join); the Games Master then chooses its Builder team and moves players.
 */
export interface JoinCode {
  code: string;
  label: string; // printed on the card, and the live team's starting name
  clueSetId?: string; // its Builder team: whoever joins with it plays that team's clues, no assigning needed
}

export interface Scoring {
  solvePts: number;
  hintCosts: [number, number, number];
  wrongPenalty: number;
  flagAfterMin: number;
  pingShowSec: number;
  pingCooldownSec: number;
}

// Ready-made Games Master messages, set up in the Builder (Messages). `{team}` and
// `{stop}` are filled in when sent to a team: its name and its current stop.
export type QuickMessageFor = 'team' | 'all';

export interface QuickMessage {
  id: string;
  label: string; // short button text
  text: string;
  for: QuickMessageFor; // 'team': the per-team Message dialog · 'all': announcements
}

// What a game uses. Switched off, a feature disappears from the Builder's options
// and from the player app, and the engine ignores it. The ways of finding checkpoints
// and the mini-games are worked out from the checkpoints (see shared/features.ts).
export interface Features {
  qr: boolean;
  nfc: boolean;
  staff: boolean; // Live staff stops
  cache: boolean; // Hidden cache stops
  photo: boolean; // Photo stops: scan the correct photo
  sight: boolean; // Sight stops: recognise a real thing (sculpture, building, sign) in the camera
  challenges: Record<ChallengeKind, boolean>; // link mini-games
  answers: boolean; // a question after finding a stop
  hints: boolean;
  hotCold: boolean;
  leaderboard: boolean;
  teams: boolean; // off: everyone plays solo
  phases: boolean;
  starterKey: boolean;
  cryptex: boolean; // off: no digits; the last stop is an ordinary stop
}

/** One page of an uploaded printable, as a picture, and the size it prints at. */
export interface PrintPage {
  src: string; // /api/media/… (a data URL in a game kept only on this device)
  w: number; // mm
  h: number; // mm
}

export interface PrintableFile {
  label: string;
  path: string;
  description?: string;
  group?: string;
  teamPack?: string; // files with the same name form one team's downloadable pack
  spareFor?: string; // worked out, never stored: tagged for a team this hunt doesn't have (a bundled "Team C")
  hidden?: boolean; // the organiser took it off Downloads ("Not needed"); kept, so it can be put back
  puzzleId?: string; // worked out, never stored: the made puzzle it comes from
  unused?: boolean; // worked out, never stored: a bundled file whose checkpoint the hunt no longer has
  kind?: string; // worked out, never stored: what it's for ("Jigsaw", "Carol masks"), for Downloads' filter
  checkpointId?: string; // adds the checkpoint name to the Downloadables label
  fileName?: string; // the name to save it as (generated files, whose path is a data URL; an uploaded file's own name)
  // An uploaded file (path /api/media/…) prints in the Print studio too: its pages as pictures at
  // their real size, in one pack (never the player pack unless the organiser chose it).
  pages?: PrintPage[];
  pack?: 'player' | 'crew' | 'organiser';
  perTeam?: boolean; // print a copy for each team (else one)
  png?: number; // worked out, never stored: saved as a PNG at this many dpi, drawn from its SVG (Design Space shows a picture inside an SVG as black)
}

export interface Hunt {
  title: string;
  couple: string; // hosts' names, shown under the title ("couple" for older files)
  date: string;
  venue: string;
  starterKey: string;
  windowStart: string; // HH:MM
  windowEnd: string;
  hideTopAfter: string; // HH:MM — top three hidden on the leaderboard after this
  prize: string;
  /** Minutes each wave has from its start; phones warn at 15 and 5 minutes left. Missing or 0: no limit. */
  timeLimitMin?: number;
  /** How outdoor checkpoints are hunted: the hot-or-cold meter (distance bands only) or the radar (distance and direction). Missing: meter. */
  hotColdView?: 'meter' | 'radar';
  scoring: Scoring;
  phases?: Phase[];
  quickMessages?: QuickMessage[];
  /** Optional downloadable cut/print assets shown in Printables. Paths are served by this app. */
  printables?: PrintableFile[];
  mysteryWord?: MysteryWord; // some checkpoints give letters; a later one asks for the word they make
  puzzles?: MadePuzzle[]; // puzzles to make (Builder → Puzzles): the app generates their print and cut files
  joinCodes?: JoinCode[]; // printable join codes (up to 60); a live team is made when one is first used
  clueSets?: ClueSet[]; // Builder teams (up to six); absent means every team uses the defaults
  teamMarks?: Record<string, TeamMark>; // phones only: each Builder team's symbol and logo (clueSets aren't sent to phones)
  features?: Partial<Omit<Features, 'challenges'>> & { challenges?: Partial<Features['challenges']> }; // missing = on
  sitePlan?: string; // venue site plan picture: an /api/media/… address, a web address or a data URL
  venueMap?: VenueMapStyle;
  sitePlanName?: string; // the main plan's name when there are floors ('Ground floor')
  planRooms?: PlanRoom[]; // room names on the main plan
  planGeo?: GeoAnchor[]; // the main plan lined up with the real map
  moreFloors?: PlanFloor[]; // more plans: upstairs, the garden, …
  trackTeams?: boolean; // phones share their team's position with the Games Master during play (players are told)
  playerPlan?: boolean;
  playerTheme?: PlayerTheme; // how players' phones look; missing: from the venue (playerThemeOf) // players can open the plan pictures (no checkpoint pins) // missing: worked out from what the hunt has (venueMapStyle)
  sitePlanFit?: 'shape' | 'fill' | 'fit'; // how the plan fills the map (SiteMap PlanFit); missing: its own shape
  /** Optional: teams start at different points on the checkpoint loop (routes.ts). Missing: everyone follows the list in order. */
  routes?: RouteSettings;
  stops: Stop[]; // last stop is the finale lockbox
  /** One team's copy only (routes.ts huntForTeam): each stop's position in the organiser's list. Never saved. */
  order?: number[];
  seal?: { salt: string; combo: string }; // players' copy only: answers and digits are sealed (seal.ts)
  /** Pre-join preview only (no stops): what the phone must allow to play (E.deviceNeeds). */
  needs?: DeviceNeeds;
  /** Pre-join preview only: the hunt has Builder teams, so someone joining without a code waits for the Games Master to put them in a team. */
  assignsTeams?: boolean;
  /** Players' copy only: the organisation has the young people setting on (nicknames, nobody alone). */
  young?: boolean;
  /** Pre-join preview only: which live run this is (bumped by Start a new run), so a phone can tell an old sign-in from this run's. */
  liveRun?: number;
}

/**
 * Rotated routes: every team walks the same loop of checkpoints, each starting at a
 * different point, so teams don't follow each other or crowd one checkpoint.
 */
export interface RouteSettings {
  rotate: boolean;
  fixedFirst?: boolean; // everyone starts at the first checkpoint, then goes round the loop
  alternate?: boolean; // every other team goes round the loop the other way
}

/** Where one team joins the loop: set when its wave starts (the wave event's data.routes). */
export interface TeamRoute {
  start: number; // position in the loop
  reverse?: boolean;
}

/** What a player's phone must allow before joining. */
export interface DeviceNeeds {
  camera: boolean;
  location: boolean;
}

export interface HuntVersion {
  version: number;
  publishedAt: number;
  hunt: Hunt;
}

export type SessionKind = 'live' | 'test';

export interface Team {
  id: string;
  name: string;
  code: string;
  wave: number;
  session: SessionKind;
  bot?: boolean; // seeded sample team
  icon?: string; // its piece on the Games Master's map (an emoji); missing: one is picked for it
  clueSetId?: string; // the Builder team whose content this live team plays, set by the Games Master before its wave starts
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
}

export type EventKind =
  | 'join'
  | 'found' // trigger scanned / tapped / code typed
  | 'challenge' // the link's puzzle solved
  | 'solved'
  | 'wrong'
  | 'hint'
  | 'ping'
  | 'finale_wrong'
  | 'finale_open'
  | 'help' // player asks the Games Master for help
  | 'where' // where the team is (data: lat, lng, acc), when the hunt shares positions (trackTeams)
  // overrides (Games Master)
  | 'gm_unlock'
  | 'gm_hint'
  | 'gm_hotcold'
  | 'gm_message'
  | 'gm_lock' // which lock a team opens at a finale with a second lock (data: lock 'first' | 'second')
  | 'gm_approve' // a checkpoint the Games Master checks (Stop.gmCheck): the team's solve is approved and it moves on
  | 'gm_reject' // …or sent back to finish it (data: reason?)
  | 'gm_points' // points given or taken away at any time (data: pts, a whole number, plus or minus; reason?)
  // session-wide
  | 'announce'
  | 'wave'
  | 'pause'
  | 'resume'
  | 'end'
  | 'unend' // End hunt undone (data: undoes, the ids of the end and reveal events it takes back)
  | 'reveal'
  | 'day'; // the Games Master's event-day settings (data: EventDay); the latest wins, and it outlives a new run

export interface HuntEvent {
  id: string;
  t: number;
  kind: EventKind;
  session: SessionKind;
  teamId?: string;
  playerId?: string;
  stopId?: string;
  data?: Record<string, unknown>;
}

export type SetupStatus = 'Not placed' | 'Placed' | 'Verified' | 'Problem';

export interface SetupItem {
  id: string;
  item: string;
  code: string;
  stopId: string | null;
  spot: string;
  route: string;
  status: SetupStatus;
  problem?: string;
  placedAt?: number;
  gps?: { lat: number; lng: number; acc: number; at?: number };
  collectedAt?: number; // picked up after the hunt (Games Master → Pack up)
  gpsSkipped?: boolean; // crew marked "no GPS needed" (indoor item, not a hot-or-cold target)
  // Setup reading compared with the stop's planned location:
  // confirmed (close enough) · set (no plan existed) · updated (moved; plan replaced) · mismatch (far off; crew to decide)
  gpsCheck?: { outcome: 'confirmed' | 'set' | 'updated' | 'mismatch'; distM?: number };
  photo?: string; // compressed data URL
  /** Signal at the spot, measured on the crew's phone: how long a tiny request took (null: no connection). */
  signal?: { ms: number | null; at: number };
  /** The checkpoint's printed QR card and written NFC tag: the link each was made with, and when (tags.ts). */
  tags?: { qr?: { link: string; at: number }; nfc?: { link: string; at: number } };
}

export interface KitItem {
  id: string;
  name: string;
  qty: number;
  packed: boolean;
}

export interface RehearsalCheck {
  id: string;
  stopId: string;
  label: string;
  how: 'auto' | 'tick';
  code?: string; // auto-passes when this code is scanned in rehearsal
  status: 'todo' | 'pass' | 'fail' | 'warn';
  note?: string;
  at?: number;
}

export interface ScheduledAnnouncement {
  id: string;
  text: string;
  sendAt: number;
}

/** One entry in this device's list of games. Each game's DB is stored separately. */
export interface GameMeta {
  id: string;
  title: string;
  /** Short, unique name in the game's URLs (/g/<slug>/…). Fixed once the game is published. */
  slug: string;
  createdAt: number;
  /** Loaded from the hunt server to play: its events sync with every other phone. */
  server?: boolean;
  /** A game on the hunt server that this organiser device edits or runs: changes sync both ways. */
  cloud?: { role: 'owner' | 'editor' | 'gm' | 'crew'; demo?: boolean; young?: YoungGame }; // demo: made-up teams and progress, for showing the app
  /** An example game an older version of the app made on this device by itself. */
  sample?: boolean;
}

export interface DB {
  schema: number;
  draft: Hunt;
  draftSavedAt: number;
  versions: HuntVersion[];
  teams: Team[];
  players: Player[];
  events: HuntEvent[];
  scheduled: ScheduledAnnouncement[];
  setup: SetupItem[];
  kit: KitItem[];
  rehearsal: RehearsalCheck[];
  rehearsalNotes: string[];
  /**
   * A server game: what this copy holds from the server (events up to `cursor`, the draft saved at
   * `savedAt`, setup lists as of `stateAt`, live resets up to `liveEpoch`). Kept in the copy itself, so
   * a tab never asks for less than it lacks, even when another tab fetched it and couldn't save it.
   */
  sync?: { cursor: number; savedAt: string; stateAt: string; liveEpoch: number; refetch?: boolean }; // refetch: get the draft and latest version again (e.g. the server slimmed their pictures)
}

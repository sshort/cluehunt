// Shared domain types. Mirrors the handoff's "Data model (starting point)".
// Everything a team has done is an Event; score, digits and ranks are derived.

export type StopType = 'QR' | 'NFC' | 'QR + NFC' | 'Live staff' | 'Hidden cache' | 'Lockbox';
export type MatchRule = 'exact' | 'list' | 'number';

export interface HotColdConfig {
  enabled: boolean;
  unlockMin: number; // minutes at the stop before the meter unlocks
  radiusM: number; // target circle ("In the area")
  lat?: number;
  lng?: number;
}

export interface Stop {
  id: string;
  name: string; // the place the clue leads to
  location: string; // where in the venue
  zone: 'Main Hall' | 'West Wing' | 'Grounds';
  type: StopType;
  clue: string; // riddle shown to players
  code: string; // trigger code printed beside the QR and written to the NFC tag
  answer?: { value: string; match: MatchRule; prompt: string }; // optional second step after finding
  instruction?: string; // e.g. "Shine your UV torch on the napkin"
  digit?: number; // lockbox digit this stop unlocks
  hints: [string, string, string];
  findMe: string; // exact hiding spot
  backupSpot: string;
  estMin: number;
  hotCold: HotColdConfig;
  map: { x: number; y: number }; // pin on the site plan (0-100 %)
  notes: string[]; // playtest notes
}

export interface Scoring {
  solvePts: number;
  hintCosts: [number, number, number];
  wrongPenalty: number;
  flagAfterMin: number;
  pingShowSec: number;
  pingCooldownSec: number;
}

export interface Hunt {
  title: string;
  couple: string;
  date: string;
  venue: string;
  starterKey: string;
  windowStart: string; // HH:MM
  windowEnd: string;
  hideTopAfter: string; // HH:MM — top three hidden on the leaderboard after this
  prize: string;
  scoring: Scoring;
  stops: Stop[]; // last stop is the finale lockbox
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
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
}

export type EventKind =
  | 'join'
  | 'found' // trigger scanned / tapped / code typed
  | 'solved'
  | 'wrong'
  | 'hint'
  | 'ping'
  | 'finale_wrong'
  | 'finale_open'
  | 'help' // player asks the Games Master for help
  // overrides (Games Master)
  | 'gm_unlock'
  | 'gm_hint'
  | 'gm_hotcold'
  | 'gm_message'
  // session-wide
  | 'announce'
  | 'wave'
  | 'pause'
  | 'resume'
  | 'end'
  | 'reveal';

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
  gps?: { lat: number; lng: number; acc: number };
  photo?: string; // compressed data URL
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
}

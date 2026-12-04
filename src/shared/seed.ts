// Example data: the Sedgeford Hall Estate hunt (from sedgeford_hunt.md),
// plus sample teams and events so every screen has something to show.
import { toLocalInput } from './engine';
import type { DB, Hunt, Phase, HuntEvent, KitItem, Player, QuickMessage, RehearsalCheck, SetupItem, Stop, Team } from './types';

// Site-plan coordinates are 0-100 (x) by 0-70 (y); 1 unit ≈ 3 m. GPS is a
// placeholder grid anchored near the estate — re-capture on site with the
// setup walkthrough, which stores real GPS for each item.
const ORIGIN = { lat: 52.9112, lng: 0.5531 };
function gps(x: number, y: number) {
  const m = 3;
  return { lat: +(ORIGIN.lat - (y * m) / 111_320).toFixed(6), lng: +(ORIGIN.lng + (x * m) / 67_100).toFixed(6) };
}

type StopSeed = Omit<Stop, 'hotCold' | 'notes'> & { outdoor?: boolean };

const S: StopSeed[] = [
  {
    id: 'kitchen', name: 'Main Hall Kitchen', location: 'Main Hall · Kitchen', zone: 'Main Hall', type: 'QR',
    clue: 'To start your quest, seek out the heart of the house,\nWhere warmth radiates—not a fire, nor a mouse.\nIt’s heavy and cast-iron, always ready to bake,\nLook near its warm doors for the next step to take.',
    code: 'KIT-01',
    hints: ['Think cooking, not fireplaces.', 'It’s the big cast-iron range in the Main Hall Kitchen.', 'Check the jars and utensil pots beside the Aga.'],
    findMe: 'Taped to the side of a jar/utensil pot near the Aga (away from heat)', backupSpot: 'Kitchen table, under the fruit bowl', estMin: 5, map: { x: 36, y: 20 },
  },
  {
    id: 'snooker', name: 'The Snooker Room', location: 'Main Hall · Snooker Room', zone: 'Main Hall', type: 'NFC',
    clue: 'Step away from the ovens and follow the cue,\nTo a room made for potting the red, pink, and blue.\nFind the baize-covered table where champions play,\nCheck under the pockets to find your next way.',
    code: 'SNK-02',
    challenge: { kind: 'switches', title: 'Light the pockets', prompt: 'Each switch lights its pocket and flips the ones beside it. Light all six pockets to rack up your clue.', size: 6 },
    hints: ['Red, pink and blue are ball colours.', 'Head to the Snooker Room.', 'Feel inside or under the table pockets.'],
    findMe: 'Tucked just inside or underneath one of the snooker table pockets', backupSpot: 'Cue rack on the wall', estMin: 5, map: { x: 48, y: 15 },
  },
  {
    id: 'drawing', name: 'The Theatre / Drawing Room', location: 'Main Hall · Drawing Room', zone: 'Main Hall', type: 'QR',
    clue: 'No actors tread boards here, though “Theatre”’s the name,\nWhere curtains divide off the space for a game.\nSeek the grand drawing room where the open fire glows,\nAnd search near the hearth where the mantelpiece goes.',
    code: 'DRW-03',
    answer: { value: '7', match: 'number', prompt: 'What number is on the brass card?' },
    instruction: 'The card here carries Digit #1 for the cryptex.',
    digit: 7,
    hints: ['It’s called the Theatre, but no plays happen there.', 'The Drawing Room with the open fire.', 'Check the mantelpiece and the fireplace tools.'],
    findMe: 'On the mantelpiece or beside the fireplace tools', backupSpot: 'Side table by the window', estMin: 6, map: { x: 56, y: 26 },
  },
  {
    id: 'conservatory', name: 'The Conservatory', location: 'Main Hall · Conservatory', zone: 'Main Hall', type: 'QR',
    clue: 'From panelled old walls to a room full of light,\nSurrounded by glass, looking out left and right.\nStep into the space where the indoors meets green,\nLook under a seat where the garden is seen.',
    code: 'CON-04',
    challenge: { kind: 'jigsaw', title: 'Glasshouse jigsaw', prompt: 'Tap two tiles to swap them. Rebuild the picture to open the clue.', size: 3 },
    hints: ['A room made almost entirely of glass.', 'The Conservatory.', 'Look under the chairs and plant pots.'],
    findMe: 'Taped underneath one of the conservatory chairs or plant pots', backupSpot: 'Windowsill by the garden door', estMin: 5, map: { x: 58, y: 40 },
  },
  {
    id: 'link', name: 'Galley / West Snug Door', location: 'Ground floor link door', zone: 'Main Hall', type: 'NFC',
    clue: 'Two halves of a mansion made into one whole,\nFind the ground-floor connection to reach your next goal.\nSlip between Kitchen and Snug through the secret-style link,\nAnd check by the doorway before you can blink.',
    code: 'LNK-05',
    challenge: { kind: 'button', title: 'The secret door', prompt: 'Press and hold to ease the hidden link door open.', holdSec: 3 },
    hints: ['The house is two halves joined together.', 'Find the ground-floor door between the Galley kitchen and the West Snug.', 'Behind the doorstop or along the door frame.'],
    findMe: 'Tucked behind the doorstop or frame of the ground-floor link door', backupSpot: 'Light switch plate beside the door', estMin: 6, map: { x: 27, y: 22 },
  },
  {
    id: 'ww-sitting', name: 'West Wing Sitting Room', location: 'West Wing · Sitting Room', zone: 'West Wing', type: 'QR',
    clue: 'Now you’re in the West Wing, where panelled walls stand,\nAnd a wood-burning stove warms the room close at hand.\nLook down at the rug—rich and red on the floor—\nOr check in the log basket right by the door.',
    code: 'WWS-06',
    answer: { value: '3', match: 'number', prompt: 'What number is on the brass card?' },
    instruction: 'The card here carries Digit #2 for the cryptex.',
    digit: 3,
    hints: ['Panelled walls and a wood-burning stove, in the West Wing.', 'The West Wing Sitting Room.', 'Under the edge of the red rug, or in the log basket.'],
    findMe: 'Under the edge of the red rug or inside the log basket', backupSpot: 'Bookshelf, second shelf', estMin: 6, map: { x: 14, y: 16 },
  },
  {
    id: 'ww-hall', name: 'West Wing Entrance Hall', location: 'West Wing · Entrance Hall', zone: 'West Wing', type: 'NFC',
    clue: 'Look up to the ceiling where daylight pours through,\nA bright, airy hall with a vertical view.\nNear a basket of wicker or table and lamp,\nYour next cryptic message is waiting on camp.',
    code: 'WWH-07',
    challenge: { kind: 'sequence', title: 'Skylight sequence', prompt: 'Watch the skylight panes glow, then tap them back in the same order.', rounds: 4 },
    hints: ['Look up for a skylight.', 'The West Wing Entrance Hall.', 'Inside a wicker basket or under a lamp base.'],
    findMe: 'Inside a wicker basket or under a lamp base beneath the skylight', backupSpot: 'Coat stand by the door', estMin: 5, map: { x: 10, y: 30 },
  },
  {
    id: 'pool', name: 'Indoor Pool Entrance', location: 'Pool house · exterior door', zone: 'Grounds', type: 'QR', outdoor: true,
    clue: 'Twelve metres by eight of warm water inside,\nWith a sauna nearby where the steam likes to hide.\nDon’t splash in just yet—keep your boots on the ground,\nJust outside the pool doors, the next clue is found.',
    code: 'POL-08',
    hints: ['Twelve metres by eight of warm water.', 'The indoor pool, but stay outside!', 'The exterior door handle, or the bench nearby.'],
    findMe: 'Taped inside the exterior door handle or under a nearby bench', backupSpot: 'Planter beside the pool doors', estMin: 6, map: { x: 12, y: 50 },
  },
  {
    id: 'bar', name: 'Courtyard Bar & BBQ', location: 'Courtyard · outdoor bar', zone: 'Grounds', type: 'Live staff', outdoor: true,
    clue: 'Step out to the gravel where borders bloom bright,\nAnd a rustic wood bar serves the guests day and night.\nBeside the brick grill where the charcoal is laid,\nFind the next hidden note in the outdoor bar’s shade.',
    code: 'BAR-09',
    answer: { value: '1', match: 'number', prompt: 'What did the napkin reveal?' },
    instruction: 'Tell the bartender “Sedgeford sunset”, then shine your mini UV torch on the napkin to reveal Digit #3.',
    digit: 1,
    hints: ['Gravel, flowers and a brick grill.', 'The Courtyard outdoor bar & BBQ.', 'Behind a bar shelf or under the wooden counter. The password is “Sedgeford sunset”.'],
    findMe: 'Tucked behind a bar shelf or under the edge of the wooden counter', backupSpot: 'Bartender holds a spare card', estMin: 8, map: { x: 34, y: 48 },
  },
  {
    id: 'firepit', name: 'Corten Steel Firepit', location: 'Garden · firepit circle', zone: 'Grounds', type: 'QR + NFC', outdoor: true,
    clue: 'When evening draws in and the stars start to show,\nGuests gather around this rusted-steel glow.\nSearch the circle of seating built around the fire’s heart,\nFor the clue that will send you to the woodland part.',
    code: 'FIR-10',
    hints: ['Rusted steel that glows at night.', 'The Corten steel firepit.', 'Under one of the benches around it.'],
    findMe: 'Under one of the surrounding garden benches/seats', backupSpot: 'Log store next to the firepit', estMin: 6, map: { x: 50, y: 58 },
  },
  {
    id: 'lake', name: 'Private Lake Viewpoint', location: 'Parkland · lake bank', zone: 'Grounds', type: 'Hidden cache', outdoor: true,
    clue: 'Look out past the meadows where wild deer may graze,\nTo the glassy still water reflecting the rays.\nFollow the path toward the edge of the lake,\n(Keep dry on the bank!) for the next clue to take.',
    code: 'LAK-11',
    answer: { value: '9', match: 'number', prompt: 'What digit is on the scroll in the cache?' },
    instruction: 'Open the magnetic nano-cache: the micro-scroll carries Digit #4. Stay on the bank.',
    digit: 9,
    hints: ['Deer graze; still water reflects the sky.', 'The private lake viewpoint. Stay on the bank.', 'Fence post, tree trunk or bench overlooking the water.'],
    findMe: 'Attached to a fence post, tree trunk, or bench overlooking the water', backupSpot: 'Gate post at the start of the lake path', estMin: 10, map: { x: 84, y: 52 },
  },
  {
    id: 'cryptex', name: 'Venue Cryptex', location: 'Main Hall · Dining Room', zone: 'Main Hall', type: 'Lockbox',
    clue: 'You’ve wandered the parkland and searched every wing,\nNow return to the table fit for a king.\nWhere thirty can dine in the grandest of halls,\nLook beneath the main table—the final prize calls!',
    code: 'CRY-12',
    instruction: 'Set the cryptex to your four digits, in stop order.',
    hints: ['A table fit for a king.', 'The Main Hall Dining Room, the 30-seater table.', 'Underneath the centre of the grand dining table.'],
    findMe: 'Taped under the centre of the grand 30-seater dining table', backupSpot: 'Games Master holds the spare code card', estMin: 6, map: { x: 44, y: 32 },
  },
];

const PHASE_OF: Record<string, string> = {
  kitchen: 'house', snooker: 'house', drawing: 'house', conservatory: 'house', link: 'house', 'ww-sitting': 'house', 'ww-hall': 'house',
  pool: 'grounds', bar: 'grounds', firepit: 'grounds', lake: 'grounds', cryptex: 'finale',
};

/** Sample phases, placed around `now` so the demo always shows each state. */
function seedPhases(now: number): Phase[] {
  const r5 = (t: number) => Math.round(t / 300_000) * 300_000;
  const hhmm = (t: number) => { const d = new Date(r5(t)); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const H = 3_600_000;
  return [
    { id: 'house', name: 'The House', beforeMsg: '', betweenMsg: '', afterMsg: '' },
    {
      id: 'grounds', name: 'The Grounds',
      start: toLocalInput(r5(now - 3 * H)), end: toLocalInput(r5(now + 10 * H)),
      // Two windows a day: the bar shuts for speeches in between.
      daily: [{ from: hhmm(now - 3 * H), to: hhmm(now + 0.75 * H) }, { from: hhmm(now + H), to: hhmm(now + 6 * H) }],
      beforeMsg: 'The garden opens when the drinks reception moves outside.',
      betweenMsg: 'The courtyard bar is closed for the speeches. Enjoy them!',
      afterMsg: 'The grounds are closed after dark. Head back inside.',
    },
    {
      id: 'finale', name: 'The Finale',
      start: toLocalInput(r5(now + 0.75 * H)),
      beforeMsg: 'Keep your digits safe and gather in the Dining Room for the toast.',
      betweenMsg: '', afterMsg: '',
    },
  ];
}

/** The sample venue's site plan: a drawn sketch, as a picture (pins sit on its 100 × 70 grid). */
export const SAMPLE_SITE_PLAN = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70"><rect width="100" height="70" fill="#EEF1EC"/><g font-family="Inter,sans-serif" font-size="2.4" fill="#3E4842"><path d="M66 30 Q80 26 97 34 L97 68 L60 68 Q58 50 66 30z" fill="#E1EAD9" /><ellipse cx="85" cy="54" rx="11" ry="7" fill="#CFE0E6" stroke="#B5CDD6" stroke-width=".4" /><text x="79" y="64.5">Private lake</text><text x="70" y="33">Parkland</text><rect x="4" y="9" width="20" height="27" rx="1.5" fill="#DDE5DF" /><text x="5.5" y="12.5">West Wing</text><rect x="26" y="9" width="36" height="28" rx="1.5" fill="#DDE5DF" /><text x="27.5" y="12.5">Main Hall</text><rect x="53" y="36" width="10" height="8" rx="1" fill="#E6EEE7" stroke="#C9D6CC" stroke-width=".4" /><rect x="4" y="42" width="16" height="12" rx="1" fill="#D9E3E6" /><text x="5.5" y="45.5">Pool house</text><rect x="24" y="41" width="20" height="13" rx="1" fill="#EDE6D6" /><text x="25.5" y="44.5">Courtyard</text><circle cx="50" cy="58" r="4.5" fill="none" stroke="#B9895A" stroke-width=".6" stroke-dasharray="1 1" /><path d="M20 48 H24 M44 50 Q60 52 74 52" stroke="#C9C2B2" stroke-width=".8" fill="none" stroke-dasharray="1.5 1" /></g></svg>',
)}`;

export function seedHunt(now = Date.now()): Hunt {
  return {
    title: 'The Sedgeford Hunt',
    couple: '[COUPLE NAMES]',
    date: '[DATE]',
    venue: 'Sedgeford Hall Estate',
    sitePlan: SAMPLE_SITE_PLAN,
    starterKey: 'LOVE',
    windowStart: '18:30',
    windowEnd: '20:00',
    hideTopAfter: '21:00',
    prize: 'Collect your prize under the dining table and join the toast.',
    scoring: { solvePts: 50, hintCosts: [0, 10, 25], wrongPenalty: 5, flagAfterMin: 12, pingShowSec: 20, pingCooldownSec: 60 },
    phases: seedPhases(now),
    quickMessages: seedQuickMessages(),
    stops: S.map(({ outdoor, ...s }) => ({
      ...s,
      phaseId: PHASE_OF[s.id],
      notes: [],
      // Outdoor stops get a placeholder estimate from the site plan until the route walk sets a real one.
      ...(outdoor ? { gps: { ...gps(s.map.x, s.map.y), by: 'estimate' as const } } : {}),
      hotCold: outdoor ? { enabled: true, unlockMin: 4, radiusM: 30 } : { enabled: false, unlockMin: 4, radiusM: 30 },
    })),
  };
}

/* ---------------- sample teams & events ---------------- */

let n = 0;
const id = (p: string) => `${p}_${(++n).toString(36)}`;
const MIN = 60_000;

interface Plan {
  team: Team;
  players: string[];
  // per solved stop: [minutes, hints, wrongs]
  path: [number, number, number][];
  current?: { hints?: number; pings?: number; gmHint?: boolean };
}

function simulate(hunt: Hunt, plan: Plan, start: number, events: HuntEvent[], players: Player[]) {
  const session = plan.team.session;
  const ps = plan.players.map((name) => ({ id: id('p'), name, teamId: plan.team.id }));
  players.push(...ps);
  let t = start;
  ps.forEach((p, i) => events.push({ id: id('e'), t: start - (ps.length - i) * 30_000, kind: 'join', session, teamId: plan.team.id, playerId: p.id }));
  plan.path.forEach(([mins, hints, wrongs], i) => {
    const stop = hunt.stops[i];
    const who = ps[i % ps.length].id;
    const base = { session, teamId: plan.team.id, stopId: stop.id };
    for (let h = 0; h < hints; h++) events.push({ id: id('e'), t: t + ((h + 1) * mins * MIN) / (hints + 2), kind: 'hint', ...base, playerId: who });
    t += mins * MIN;
    const isFinale = i === hunt.stops.length - 1;
    events.push({ id: id('e'), t: t - 40_000, kind: 'found', ...base, playerId: who });
    for (let w = 0; w < wrongs; w++) events.push({ id: id('e'), t: t - 30_000 + w * 5000, kind: isFinale ? 'finale_wrong' : 'wrong', ...base, playerId: who, data: { input: '?' } });
    events.push({ id: id('e'), t, kind: isFinale ? 'finale_open' : 'solved', ...base, playerId: who });
  });
  const cur = hunt.stops[plan.path.length];
  if (cur && plan.current) {
    const base = { session, teamId: plan.team.id, stopId: cur.id, playerId: ps[0].id };
    if (plan.current.gmHint) events.push({ id: id('e'), t: t + 9 * MIN, kind: 'gm_hint', ...base, playerId: undefined, data: { reason: 'Stuck for a while' } });
    for (let h = 0; h < (plan.current.hints ?? 0); h++) events.push({ id: id('e'), t: t + (h + 2) * MIN, kind: 'hint', ...base });
    for (let p = 0; p < (plan.current.pings ?? 0); p++) events.push({ id: id('e'), t: t + (p + 5) * MIN, kind: 'ping', ...base, data: { band: p ? 'Warm' : 'Cold', acc: 8 } });
  }
}

export function seedDB(now = Date.now()): DB {
  n = 0;
  const hunt = seedHunt(now);
  const events: HuntEvent[] = [];
  const players: Player[] = [];
  const team = (name: string, code: string, wave: number, session: Team['session'] = 'live', bot = true): Team => ({ id: id('t'), name, code, wave, session, bot });

  const w1 = now - 62 * MIN;
  const w2 = now - 47 * MIN;
  events.push({ id: id('e'), t: w1, kind: 'wave', session: 'live', data: { n: 1, teams: 2 } });
  events.push({ id: id('e'), t: w2, kind: 'wave', session: 'live', data: { n: 2, teams: 4 } });

  const live: Plan[] = [
    { team: team('Team Peony', 'PEON-17', 1), players: ['Aunt Sue', 'Raj', 'Molly', 'Tom'], path: [[5, 0, 0], [6, 1, 0], [8, 0, 1], [5, 0, 0], [7, 0, 0], [6, 0, 0], [7, 0, 0], [8, 1, 0]], current: { pings: 1 } },
    { team: team('Team Ivy', 'IVY-08', 1), players: ['Jo', 'Priya', 'Sam'], path: [[6, 0, 0], [7, 0, 0], [9, 0, 2], [6, 0, 0], [8, 0, 0], [9, 0, 0], [7, 0, 0]] },
    { team: team('Team Magnolia', 'MAGN-33', 2), players: ['Grandpa Ken', 'Lily', 'Max', 'Ana'], path: [[7, 1, 0], [6, 0, 0], [12, 1, 1], [8, 0, 0]] },
    { team: team('Team Fern', 'FERN-51', 2), players: ['Uncle Bob', 'Zara', 'Leo', 'Ella', 'Finn'], path: [[9, 1, 0], [10, 1, 0], [12, 0, 1]], current: { hints: 1, gmHint: true } },
    { team: team('Team Willow', 'WILL-26', 2), players: ['Nan', 'Oscar', 'Isla', 'Ben'], path: [[11, 1, 0], [9, 0, 0]], current: {} },
  ];
  const rosewood = team('Team Rosewood', 'ROSE-42', 2, 'live', false);
  const waiting = [team('Team Hazel', 'HAZE-60', 3), team('Team Bramble', 'BRAM-75', 3)];
  for (const p of live) simulate(hunt, p, p.team.wave === 1 ? w1 : w2, events, players);
  players.push({ id: id('p'), name: 'Cousin Dan', teamId: rosewood.id }, { id: id('p'), name: 'Mia', teamId: rosewood.id });
  waiting.forEach((t, i) => players.push({ id: id('p'), name: ['Harriet', 'Brian'][i], teamId: t.id }));

  // Games Master overrides already in the log
  const willow = live[4].team;
  const fern = live[3].team;
  events.push({ id: id('e'), t: now - 18 * MIN, kind: 'gm_unlock', session: 'live', teamId: willow.id, stopId: hunt.stops[2].id, data: { reason: 'Card missing from the mantelpiece' } });
  events.push({ id: id('e'), t: now - 6 * MIN, kind: 'announce', session: 'live', data: { text: 'The courtyard bar closes for speeches at 19:45. Stop 9 reopens at 20:00.' } });
  void fern;

  // Dry-run (test) data: three test teams that completed the whole route
  const tStart = now - 26 * 60 * MIN; // yesterday
  events.push({ id: id('e'), t: tStart, kind: 'wave', session: 'test', data: { n: 1, teams: 3 } });
  const test: Plan[] = [
    { team: team('Test team A', 'TEST-A', 1, 'test'), players: ['Alex', 'Kat'], path: [[4, 0, 0], [6, 0, 0], [9, 1, 3], [5, 0, 0], [8, 1, 0], [6, 0, 0], [5, 0, 0], [6, 0, 0], [15, 1, 0], [6, 0, 0], [11, 1, 0], [7, 0, 1]] },
    { team: team('Test team B', 'TEST-B', 1, 'test'), players: ['Ollie', 'Bea'], path: [[5, 0, 0], [5, 0, 0], [10, 1, 2], [4, 0, 0], [9, 1, 0], [7, 0, 0], [6, 0, 0], [5, 0, 0], [14, 0, 1], [5, 0, 0], [10, 0, 0], [6, 0, 0]] },
    { team: team('Test team C', 'TEST-C', 1, 'test'), players: ['Ash'], path: [[6, 1, 0], [6, 0, 0], [8, 0, 1], [6, 0, 0], [7, 0, 0], [6, 0, 0], [7, 1, 0], [6, 0, 0], [16, 1, 0], [6, 0, 0], [12, 0, 0], [8, 0, 1]] },
  ];
  for (const p of test) simulate(hunt, p, tStart, events, players);

  events.sort((a, b) => a.t - b.t);

  return {
    schema: 2,
    draft: hunt,
    draftSavedAt: now - 40 * MIN,
    versions: [{ version: 1, publishedAt: now - 3 * 60 * MIN, hunt: structuredClone(hunt) }],
    teams: [...live.map((p) => p.team), rosewood, ...waiting, ...test.map((p) => p.team)],
    players,
    events,
    scheduled: [],
    setup: seedSetup(hunt),
    kit: seedKit(),
    rehearsal: seedRehearsal(hunt),
    rehearsalNotes: [
      '“Loved the napkin reveal at the bar. The snooker-pocket clue was easy once we found the room.” · Test team A',
      '“Didn’t know where to tap the tag on my Android at the link door.” · Test team C',
    ],
  };
}

function seedSetup(hunt: Hunt): SetupItem[] {
  const route = (s: Stop) => (s.zone === 'Grounds' ? 'Grounds' : s.zone === 'West Wing' ? 'West Wing' : 'Main Hall');
  const what: Record<Stop['type'], string> = {
    QR: 'QR card', NFC: 'NFC tag', 'QR + NFC': 'QR plaque + NFC tag', 'Live staff': 'Staff cheat sheet', 'Hidden cache': 'Nano-cache', Lockbox: 'Venue cryptex', Photo: 'Framed photo',
  };
  const statuses: SetupItem['status'][] = ['Verified', 'Verified', 'Verified', 'Placed', 'Verified', 'Placed', 'Not placed', 'Verified', 'Not placed', 'Problem', 'Not placed', 'Not placed'];
  const items: SetupItem[] = hunt.stops.map((s, i) => ({
    id: `si_${s.id}`,
    item: what[s.type],
    code: s.type === 'Lockbox' ? 'Combination 7319' : s.code,
    stopId: s.id,
    spot: s.findMe,
    route: route(s),
    status: statuses[i],
    problem: statuses[i] === 'Problem' ? 'NFC tag reads only on iPhone' : undefined,
  }));
  items.push(
    { id: 'si_napkins', item: 'UV napkins + torches', code: '8 sets', stopId: 'bar', spot: 'Under the bar in the labelled box', route: 'Grounds', status: 'Placed' },
    { id: 'si_cards', item: 'Team cards', code: '8 cards', stopId: null, spot: 'One per reception table', route: 'Main Hall', status: 'Not placed' },
  );
  return items;
}

function seedKit(): KitItem[] {
  return (
    [
      ['NFC stickers (NTAG213; on-metal for the firepit)', 6, true],
      ['QR cards and plaques', 8, true],
      ['Weighted plaque stands', 2, true],
      ['Nano-cache containers (magnetic)', 2, false],
      ['Mini UV torches', 8, true],
      ['Cryptex with spare code card', 1, true],
      ['Brass digit cards', 3, true],
      ['Team cards', 8, false],
      ['Staff cheat sheets', 2, true],
      ['Test phones (iPhone + Android)', 2, true],
    ] as const
  ).map(([name, qty, packed], i) => ({ id: `k${i}`, name, qty, packed }));
}

function seedRehearsal(hunt: Hunt): RehearsalCheck[] {
  const out: RehearsalCheck[] = [];
  hunt.stops.forEach((s, i) => {
    const pre = i < 4 ? 'pass' : 'todo';
    out.push({ id: `r_${s.id}_code`, stopId: s.id, label: `${s.code} opens the clue`, how: 'auto', code: s.code, status: pre });
    out.push({ id: `r_${s.id}_signal`, stopId: s.id, label: 'Mobile signal at the spot', how: 'auto', status: s.id === 'lake' ? 'warn' : pre, note: s.id === 'lake' ? 'No signal here: works from the offline copy. Players must have joined first; keep the printed code as backup' : undefined });
    if (s.type === 'NFC' || s.type === 'QR + NFC') out.push({ id: `r_${s.id}_nfc`, stopId: s.id, label: 'NFC tag reads on iPhone and Android', how: 'tick', status: s.id === 'firepit' ? 'fail' : pre, note: s.id === 'firepit' ? 'Android won’t read: use an on-metal tag' : undefined });
    if (s.digit !== undefined) out.push({ id: `r_${s.id}_digit`, stopId: s.id, label: `Digit card readable (${s.digit})`, how: 'tick', status: pre });
    if (s.type === 'Live staff') out.push({ id: `r_${s.id}_staff`, stopId: s.id, label: 'Bartender knows the password', how: 'tick', status: 'todo' }, { id: `r_${s.id}_uv`, stopId: s.id, label: 'UV napkin readable with torch', how: 'tick', status: 'todo' });
    if (s.challenge) out.push({ id: `r_${s.id}_challenge`, stopId: s.id, label: `Link opens the ${s.challenge.title} challenge and it can be solved`, how: 'tick', status: 'todo' });
    if (s.hotCold.enabled) out.push({ id: `r_${s.id}_gps`, stopId: s.id, label: 'GPS reading usable', how: 'auto', status: 'todo' });
  });
  return out;
}

export function seedQuickMessages(): QuickMessage[] {
  return [
    { id: 'qm-hint', for: 'team', label: 'Try a hint', text: '{team}, you’ve been at {stop} a while. Tap “Hint” on your clue screen for a nudge.' },
    { id: 'qm-close', for: 'team', label: 'You’re close', text: 'You’re very close! Look carefully around {stop}: high, low and behind things.' },
    { id: 'qm-coming', for: 'team', label: 'Help is coming', text: 'Help is on the way. Stay where you are and we’ll find you.' },
    { id: 'qm-checking', for: 'team', label: 'Checking the tag', text: 'We’re checking the tag at {stop}. If it won’t scan, type the code printed beside it on the Scan screen.' },
    { id: 'qm-unlocked', for: 'team', label: 'Unlocked for you', text: 'We’ve unlocked that stop for you. Your next clue is ready.' },
    { id: 'qm-bar', for: 'all', label: 'Bar closing', text: 'The courtyard bar closes for speeches at 19:45. Stop 9 reopens at 20:00.' },
    { id: 'qm-speeches', for: 'all', label: 'Speeches soon', text: 'Speeches start in 10 minutes. Please make your way to the Dining Room; the hunt pauses until they’re over.' },
    { id: 'qm-last', for: 'all', label: '15 minutes left', text: 'Fifteen minutes left! Head for the cryptex in the Dining Room.' },
    { id: 'qm-weather', for: 'all', label: 'Rain plan', text: 'Rain on the way: outdoor stops are paused. Stay inside and keep going with the house stops.' },
  ];
}

/**
 * The example hunt to start a real game from: its stops, clues, settings, setup
 * plan and kit list, with nothing made up. No teams, players or progress, and
 * the setup, kit and rehearsal not yet done. (seedDB keeps the made-up play for
 * the tests and this device's own trial copy.)
 */
export function sampleHuntDB(now = Date.now()): DB {
  const d = seedDB(now);
  return {
    ...d,
    teams: [],
    players: [],
    events: [],
    scheduled: [],
    setup: d.setup.map(({ id, item, code, stopId, spot, route }) => ({ id, item, code, stopId, spot, route, status: 'Not placed' as const })),
    kit: d.kit.map((k) => ({ ...k, packed: false })),
    rehearsal: d.rehearsal.map(({ note: _n, at: _a, ...c }) => ({ ...c, status: 'todo' as const })),
    rehearsalNotes: [],
  };
}

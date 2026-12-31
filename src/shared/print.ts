// The print pack (BUILD_PLAN Phase 8): every sheet a host prints, made from the hunt's
// own data, as one HTML document the browser prints or saves as PDF.
//   player:    join cards, clue cards, scorecards (no answers, codes, hints or combination)
//   organiser: the host script (everything, every page marked ORGANISER ONLY)
//   crew:      setup checklist, kit and item labels
// Checkpoint stickers and QR cards are documents of their own (Print → Stickers and Tags).
// Pure: the caller passes the links and a QR drawer, so this runs in tests too.
import { acceptedText } from './seal';
import { stopVersion, teamMark } from './clueSets';
import { combination, dayFromHunt, dayLine, finaleIndex, lockName, physicalLock, secondLockCodeText, stopLabel, type EventDay } from './engine';
import { effectiveHunt, featuresOf } from './features';
import type { Hunt, KitItem, PrintableFile, SetupItem, Stop, Team, TeamMark } from './types';
import { J8160, stickerSheets, type Sticker } from './stickers';

/** The host's line about a real finale lock: what to set it to, and how teams finish. */
function lockLine(hunt: Hunt): string {
  const lock = physicalLock(hunt)!;
  const name = lockName(hunt);
  const fin = hunt.stops[finaleIndex(hunt)];
  const how = lock.finish === 'code' ? 'teams enter the same code on their phone to record their finish'
    : lock.finish === 'word' ? `put a card inside with the word ${fin.answer?.value ? `“${fin.answer.value.split(',')[0].trim()}”` : '(not set yet!)'}; teams type it on their phone to finish`
    : 'when a team shows you the open lock, press Finished beside them on the Games Master console';
  const second = lock.second ? ` A second lock on the same box: a combination lock set to ${secondLockCodeText(lock.second.code)}. The first team to arrive gets the ${name}; every later team gets that code on its phone once it enters ${combination(hunt)}.` : '';
  return `A real ${name}${lock.wheels ? ` with ${lock.wheels} wheels` : ''}: set it to ${combination(hunt)}. ${how[0].toUpperCase()}${how.slice(1)}.${second}`;
}
export type PackKind = 'player' | 'organiser' | 'crew';
export type SheetKind = 'join' | 'clues' | 'scorecards' | 'host' | 'checklist' | 'labels' | `file:${string}`;

export const SHEETS: Record<PackKind, { kind: SheetKind; label: string; about: string }[]> = {
  player: [
    { kind: 'join', label: 'Join cards', about: 'QR, link and starter key; one per team with its team code' },
    { kind: 'clues', label: 'Clue cards', about: 'Each checkpoint’s riddle, for playing on paper or as a backup' },
    { kind: 'scorecards', label: 'Scorecards', about: 'Ticks, hints used, digits and the final boxes; no answers' },
  ],
  organiser: [{ kind: 'host', label: 'Host script', about: 'Run of show, codes, passwords, answers, hints, digits, the combination and how to unlock' }],
  crew: [
    { kind: 'checklist', label: 'Setup checklist', about: 'Every item, route by route, with tick boxes for setup and pack up' },
    { kind: 'labels', label: 'Kit and item labels', about: 'One label per kit item and per placed item' },
  ],
};

export interface PrintOptions {
  pack: PackKind;
  paper: 'A4' | 'Letter';
  inkSaver: boolean; // no tints or coloured accents
  largePrint: boolean; // 16 pt, one clue per page
  sheets: Partial<Record<SheetKind, boolean>>; // missing: on
  blankScorecards: number; // extra unnamed scorecards (and one per team)
  tagColor?: string; // QR cards: the QR code's colour
  tagLetter?: string; // QR cards: the letter in its middle ('' none; missing: the hunt title's first)
}

export const DEFAULT_OPTIONS: PrintOptions = { pack: 'player', paper: 'A4', inkSaver: false, largePrint: false, sheets: {}, blankScorecards: 2 };

export interface PackInput {
  hunt: Hunt;
  teams: Team[];
  setup: SetupItem[];
  kit: KitItem[];
  joinUrl: string; // the game's join link (with the starter key when it has one)
  qr: (text: string) => string; // an SVG
  starterKey?: string;
  day?: EventDay; // the Games Master's event day; without it, what the hunt says
  forTeam?: { name: string; mark: TeamMark }; // printing one Builder team's clue cards: its name and mark on each
  files?: PrintableFile[]; // the hunt's printables (printablesForHunt): uploaded ones with pages print in their pack
}

/** The uploaded files a pack prints, as sheets after its own: each file's pages at their real size. */
export function fileSheets(files: PrintableFile[] | undefined, pack: PackKind): { kind: SheetKind; label: string; about: string; file: PrintableFile }[] {
  return (files ?? []).filter((f) => f.pages?.length && !f.hidden && !f.unused && (f.pack ?? 'organiser') === pack).map((f) => {
    const p = f.pages![0];
    const size = `${Math.round(p.w)} × ${Math.round(p.h)} mm`;
    return { kind: `file:${f.path}` as SheetKind, label: f.label, about: `Your file · ${f.pages!.length === 1 ? size : `${f.pages!.length} pages, ${size}`}${f.perTeam ? ' · a copy for each team' : ''}`, file: f };
  });
}

/** The printable area of a page, mm: the paper less the 10 mm print margin and the sheet's 2 mm padding. */
const AREA = { A4: { w: 186, h: 273 }, Letter: { w: 191.9, h: 255.4 } } as const;

/**
 * An uploaded file's pages, at their real size, as many to a sheet of paper as fit (four A6 cards on A4),
 * a copy for each team when it asks; a dashed line at each page's edge to cut along. A page bigger
 * than the paper is shrunk to fit, and says so.
 */
function uploadedSheets(p: PackInput, o: PrintOptions, file: PrintableFile): string {
  // Room left under the pack's own line at the top (ORGANISER ONLY, Crew), and for the shrink note.
  const top = o.pack === 'organiser' ? 14 : o.pack === 'crew' ? 7 : 0;
  const area = { w: AREA[o.paper].w, h: AREA[o.paper].h - top };
  const copies = file.perTeam ? Math.max(1, printTeams(p.teams).length) : 1;
  const items = Array.from({ length: copies }, () => file.pages!).flat().map((pg) => {
    let fit = Math.min(1, area.w / pg.w, area.h / pg.h);
    if (fit < 1) fit = Math.min(area.w / pg.w, (area.h - 7) / pg.h);
    return { ...pg, w: pg.w * fit, h: pg.h * fit, fit };
  });
  const out: string[] = [];
  let run: typeof items = [];
  const flush = () => {
    if (!run.length) return;
    const { w, fit } = run[0];
    const cols = Math.max(1, Math.floor(area.w / w));
    const note = fit < 0.995 ? `<p class="small muted fit-note">Shrunk to ${Math.round(fit * 100)}% to fit ${o.paper} paper.</p>` : '';
    out.push(sheet(file.label, `${note}<div class="upload-grid" style="grid-template-columns:repeat(${cols},${w.toFixed(2)}mm)">${run.map((it) => `<img class="upload-page" src="${esc(it.src)}" alt="" style="width:${it.w.toFixed(2)}mm;height:${it.h.toFixed(2)}mm">`).join('')}</div>`, o.pack));
    run = [];
  };
  for (const it of items) {
    const head = run[0];
    const per = head ? Math.max(1, Math.floor(area.w / head.w)) * Math.max(1, Math.floor(area.h / head.h)) : 0;
    if (head && (Math.abs(head.w - it.w) > 0.5 || Math.abs(head.h - it.h) > 0.5 || run.length >= per)) flush();
    run.push(it);
  }
  flush();
  return out.join('');
}

/** A team's mark on paper: its logo, else its symbol, `mm` tall. */
function markHtml(mark: TeamMark, mm: number): string {
  if (mark.logo) return `<img class="mark" src="${esc(mark.logo)}" alt="" style="width:${mm}mm;height:${mm}mm">`;
  if (mark.symbol) return `<span class="mark" style="font-size:${mm * 0.85}mm">${esc(mark.symbol)}</span>`;
  return '';
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nl = (s: string) => esc(s).replace(/\n/g, '<br>');
/** A code, kept on one line when it's short (a long "code" is a sentence: let it wrap). */
const codeSpan = (c: string) => `<span class="${c.length <= 14 ? 'key' : 'muted'}">${esc(c)}</span>`;

/** The teams that print a card: the organiser's teams, not sample bots, test teams or players' own solo teams. */
export function printTeams(teams: Team[]): Team[] {
  return teams.filter((t) => !t.bot && t.session !== 'test' && !/^SOLO-/i.test(t.code));
}

function teamJoin(url: string, code: string) {
  return `${url}${url.includes('?') ? '&' : '?'}team=${encodeURIComponent(code)}`;
}

/* ---------------- sheets ---------------- */

function joinCards(p: PackInput): string {
  const { hunt } = p;
  const day = p.day ?? dayFromHunt(hunt);
  const teams = printTeams(p.teams);
  const card = (team?: Team) => {
    const url = team ? teamJoin(p.joinUrl, team.code) : p.joinUrl;
    return `<div class="cut"><div class="card join">
      ${team && markHtml(teamMark(hunt, team), 18) ? `<div class="mark-top">${markHtml(teamMark(hunt, team), 18)}</div>` : ''}
      <h2>${esc(hunt.title)}</h2>
      ${day.hosts || day.date ? `<p class="muted">${esc(dayLine(day, hunt.venue))}</p>` : ''}
      <div class="qr qr-l">${p.qr(url)}</div>
      <p><b>Scan to join on your phone</b></p>
      <p class="code">${esc(url.replace(/^https?:\/\//, ''))}</p>
      ${p.starterKey ? `<p>Starter key <b class="key">${esc(p.starterKey)}</b></p>` : ''}
      ${team ? `<p class="team">${markHtml(teamMark(hunt, team), 5)} ${/^team\b/i.test(team.name.trim()) ? '' : 'Team '}<b>${esc(team.name)}</b> · code <b class="key">${esc(team.code)}</b></p>` : ''}
      <ol class="steps"><li>Scan, or open the link</li><li>Type your name${team ? '' : ' and pick or start a team'}</li><li>Follow the first clue</li></ol>
    </div></div>`;
  };
  const cards = teams.length ? teams.map((t) => card(t)) : Array.from({ length: 4 }, () => card()); // no teams yet: a page of four to hand out
  return sheet('Join cards', `<div class="grid g2">${cards.join('')}</div>`, 'player');
}

function clueCards(p: PackInput, o: PrintOptions): string {
  const { hunt } = p;
  const fin = finaleIndex(hunt);
  const cards = hunt.stops.map((s, i) => `<div class="cut"><div class="card clue">
      <div class="num">${i === fin ? '★' : i + 1}</div>
      <p class="label">${i === fin ? 'The finale' : `Checkpoint ${i + 1} of ${hunt.stops.length}`}${p.forTeam ? ` · ${markHtml(p.forTeam.mark, 4)} ${esc(p.forTeam.name)}` : ''}</p>
      <p class="riddle">${nl(s.clue || '(No clue written yet)')}</p>
      ${s.instruction ? `<p class="muted">${nl(s.instruction)}</p>` : ''}
      ${s.answer ? `<p class="answer-line">${esc(s.answer.prompt || 'Your answer')}: <span></span></p>` : ''}
      ${s.digit !== undefined ? '<p class="muted">This one gives you a digit for the final lock.</p>' : ''}
    </div></div>`);
  return o.largePrint
    ? cards.map((c, i) => sheet(`Clue cards ${i + 1}/${cards.length}`, `<div class="grid g1">${c}</div>`, 'player')).join('')
    : sheet('Clue cards', `<div class="grid g2">${cards.join('')}</div>`, 'player');
}

function scorecards(p: PackInput, o: PrintOptions): string {
  const { hunt } = p;
  const f = featuresOf(hunt);
  const fin = finaleIndex(hunt);
  const digits = hunt.stops.filter((s) => s.digit !== undefined).length;
  const zones = hunt.stops.some((s) => s.zone);
  const names = [...printTeams(p.teams).map((t) => ({ name: t.name, mark: markHtml(teamMark(hunt, t), 6) })), ...Array.from({ length: Math.max(0, o.blankScorecards) }, () => ({ name: '', mark: '' }))];
  if (!names.length) names.push({ name: '', mark: '' });
  return names.map(({ name, mark }) => sheet('Scorecard', `
    <h2>${esc(hunt.title)} · scorecard</h2>
    <p class="team-line">Team: ${mark} <span>${esc(name)}</span></p>
    <table class="score"><thead><tr><th>#</th>${zones ? '<th>Area</th>' : ''}<th>Found</th>${hunt.stops.some((s) => s.answer) ? '<th>Answer</th>' : ''}${f.hints ? '<th>Hints used</th>' : ''}${digits ? '<th>Digit</th>' : ''}</tr></thead><tbody>
    ${hunt.stops.map((s, i) => i === fin ? '' : `<tr><td>${i + 1}</td>${zones ? `<td>${esc(s.zone || '')}</td>` : ''}<td><span class="box"></span></td>${hunt.stops.some((x) => x.answer) ? `<td>${s.answer ? '<span class="line"></span>' : ''}</td>` : ''}${f.hints ? '<td>○ ○ ○</td>' : ''}${digits ? `<td>${s.digit !== undefined ? '<span class="box"></span>' : ''}</td>` : ''}</tr>`).join('')}
    </tbody></table>
    ${digits ? `<p><b>The final lock</b>: put your digits in checkpoint order</p><p class="digits">${'<span class="box big"></span>'.repeat(digits)}</p>` : ''}
    ${hunt.prize ? `<p class="muted">Prize: ${esc(hunt.prize)}</p>` : ''}`, 'player')).join('');
}

function hostScript(p: PackInput): string {
  const { hunt } = p;
  const day = p.day ?? dayFromHunt(hunt);
  const f = featuresOf(hunt);
  const teams = printTeams(p.teams);
  const fin = finaleIndex(hunt);
  const run = `
    <h2>${esc(hunt.title)} · host script</h2>
    <table class="kv"><tbody>
      ${day.hosts ? `<tr><th>Hosts</th><td>${esc(day.hosts)}</td></tr>` : ''}
      <tr><th>When</th><td>${esc([day.date, day.windowStart && day.windowEnd ? `${day.windowStart}–${day.windowEnd}` : '', day.timeLimitMin ? `${day.timeLimitMin} min${day.waves ? ' per wave' : ''}` : ''].filter(Boolean).join(' · ')) || 'Not set (Games Master → Event day)'}</td></tr>
      ${hunt.venue ? `<tr><th>Where</th><td>${esc(hunt.venue)}</td></tr>` : ''}
      <tr><th>Join link</th><td class="code">${esc(p.joinUrl)}</td></tr>
      ${p.starterKey ? `<tr><th>Starter key</th><td><b class="key">${esc(p.starterKey)}</b></td></tr>` : ''}
      ${digits(hunt) ? `<tr><th>Final combination</th><td><b class="key">${esc(combination(hunt))}</b> (digits in checkpoint order)</td></tr>` : ''}
      ${physicalLock(hunt) ? `<tr><th>The ${lockName(hunt)}</th><td>${esc(lockLine(hunt))}</td></tr>` : ''}
      ${hunt.prize ? `<tr><th>Prize</th><td>${esc(hunt.prize)}</td></tr>` : ''}
    </tbody></table>
    ${f.phases && hunt.phases?.length ? `<h3>Phases</h3><ul>${hunt.phases.map((ph) => `<li><b>${esc(ph.name)}</b>${ph.start ? ` · from ${esc(ph.start)}` : ''}${ph.end ? ` to ${esc(ph.end)}` : ''}</li>`).join('')}</ul>` : ''}
    ${teams.length ? `<h3>Teams</h3><table class="list"><thead><tr><th>Team</th><th>Code</th><th>Wave</th></tr></thead><tbody>${teams.map((t) => `<tr><td>${esc(t.name)}</td><td class="key">${esc(t.code)}</td><td>${t.wave}</td></tr>`).join('')}</tbody></table>` : ''}
    <h3>If a team is stuck</h3>
    <ul>
      <li>Hints: players take them on their phone${f.hints ? '; they’re listed below to read out' : ''}.</li>
      <li>A code won’t scan: tell them the checkpoint’s code below to type.</li>
      <li>Still stuck: Games Master console → the team → <b>Unlock</b> opens their current checkpoint (and gives its digit).</li>
    </ul>`;
  // What a team is told and asked at a checkpoint: what a Builder team's own version can change.
  const versionRows = (s: Stop): string[] => [
    `<tr><th>Clue</th><td>${nl(s.clue)}</td></tr>`,
    s.challenge ? `<tr><th>Mini-game</th><td>${esc(s.challenge.title)}</td></tr>` : '',
    s.answer ? `<tr><th>Answer</th><td><b>${esc(s.answer.match === 'list' ? s.answer.value.split(/[,|]/).map((x) => x.trim()).filter(Boolean).join(' / ') : acceptedText(s.answer))}</b>${s.answer.match === 'list' ? ' <span class="muted">(any of these)</span>' : ''}${s.answer.prompt ? ` <span class="muted">(asks: ${esc(s.answer.prompt)})</span>` : ''}</td></tr>` : '',
    f.hints && s.hints.some(Boolean) ? `<tr><th>Hints</th><td><ol>${s.hints.filter(Boolean).map((h) => `<li>${esc(h)}</li>`).join('')}</ol></td></tr>` : '',
  ];
  // Printing for every team (no one team picked): each Builder team's own versions, so the host can
  // check whichever team is in front of them. A row every team shares prints once.
  const sets = p.forTeam ? [] : hunt.clueSets ?? [];
  const teamStops = sets.map((set) => ({ set, stops: effectiveHunt({ ...hunt, stops: hunt.stops.map((s) => stopVersion(hunt, s, set.id)) }).stops }));
  let split = false;
  const stops = hunt.stops.map((s, i) => {
    const versions = teamStops.length ? teamStops.map(({ set, stops: own }) => ({ set, rows: versionRows(own[i]) })) : [{ set: undefined, rows: versionRows(s) }];
    const shared = versions[0].rows.map((row, r) => versions.every((v) => v.rows[r] === row));
    const differ = shared.includes(false);
    if (differ) split = true;
    return `
    <div class="stop">
      <h3>${i === fin ? '★ Finale' : `${stopLabel(hunt, i)}.`} ${esc(s.name)} <span class="muted">· ${esc(s.type)}${s.zone ? ` · ${esc(s.zone)}` : ''}</span></h3>
      <table class="kv"><tbody>
        ${versions[0].rows.filter((_, r) => shared[r]).join('')}
        <tr><th>Hidden</th><td>${esc(s.findMe)}${s.backupSpot ? ` <span class="muted">· backup: ${esc(s.backupSpot)}</span>` : ''}</td></tr>
        ${s.type === 'Mini-game' ? '' : `<tr><th>${s.type === 'Live staff' ? 'Password' : 'Code'}</th><td><b class="key">${esc(s.code)}</b></td></tr>`}
        ${s.digit !== undefined ? `<tr><th>Digit</th><td><b class="key">${s.digit}</b></td></tr>` : ''}
      </tbody></table>
      ${differ ? versions.map(({ set, rows }) => `
      <h4 class="team-version">${set ? `${markHtml({ ...(set.symbol ? { symbol: set.symbol } : {}), ...(set.logo ? { logo: set.logo } : {}) }, 4)} ${esc(set.name)}` : ''}</h4>
      <table class="kv"><tbody>${rows.filter((_, r) => !shared[r]).join('')}</tbody></table>`).join('') : ''}
    </div>`;
  }).join('');
  const splitNote = split ? '<p class="muted">Where the Builder teams play different versions of a checkpoint, what differs is listed under each team’s name.</p>' : '';
  return sheet('Host script', run, 'organiser') + sheet('Host script: checkpoints', `<h2>Checkpoints in order</h2>${splitNote}${stops}`, 'organiser');
}

const digits = (hunt: Hunt) => hunt.stops.some((s) => s.digit !== undefined);

/**
 * Checkpoints' QR cards (Print → Tags): a document of its own, three across, each with a cut line.
 * The checkpoint's name is outside the line, so it isn't on the card players see.
 */
export function tagCardsHtml(hunt: Hunt, stops: Stop[], o: { paper: PrintOptions['paper']; url: (code: string) => string; qr: (text: string) => string }): string {
  const card = (s: Stop) => `<div class="tag"><p class="where">${esc(stopLabel(hunt, hunt.stops.indexOf(s)))} · ${esc(s.name)}</p>
    <div class="cut"><div class="qr">${o.qr(o.url(s.code))}</div><p class="tagcode">${esc(s.code)}</p><p class="how">${s.type === 'Hidden cache' ? 'Type this code on your clue screen, or scan it' : 'Scan with your phone’s camera, or type the code'}</p></div></div>`;
  const [w, h] = o.paper === 'A4' ? ['210mm', '297mm'] : ['8.5in', '11in'];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(hunt.title)}: QR cards</title><style>
@page { size: ${o.paper === 'A4' ? 'A4' : 'letter'}; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9pt/1.35 Inter, system-ui, sans-serif; color: #111; background: #fff; }
p { margin: 0; }
.tags { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5mm; padding-right: .5mm; }
.tag { break-inside: avoid; min-width: 0; display: flex; flex-direction: column; }
.where { font-size: 8pt; color: #555; margin-bottom: 1mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cut { flex: 1; border: 0.3mm dashed #999; padding: 4mm; text-align: center; }
.qr { width: 40mm; margin: 0 auto; } .qr svg { display: block; width: 100%; height: auto; }
.tagcode { font: 700 15pt/1.15 ui-monospace, monospace; letter-spacing: .06em; margin: 1mm 0; overflow-wrap: anywhere; }
.how { color: #555; }
.none { text-align: center; padding: 40px 20px; }
@media screen {
  body { background: #E8E4DA; padding: 16px 0; }
  .tags { width: ${w}; min-height: ${h}; margin: 0 auto; background: #fff; padding: 10mm; align-content: start; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
}
</style><body>${stops.length ? `<div class="tags">${stops.map(card).join('')}</div>` : '<p class="none">Pick checkpoints to see their cards here.</p>'}</body></html>`;
}

function checklist(p: PackInput): string {
  const { hunt } = p;
  const routes = [...new Set(p.setup.map((i) => i.route))];
  if (!p.setup.length) return sheet('Setup checklist', '<p>No setup items yet: publish the hunt to make them.</p>', 'crew');
  const name = (id: string | null) => (id ? hunt.stops.find((s) => s.id === id)?.name ?? '?' : 'Join');
  const body = routes.map((r) => `
    <h3>${esc(r)} route</h3>
    <table class="list"><thead><tr><th>Placed</th><th>Item</th><th>Checkpoint</th><th>Exact spot</th><th>Collected</th></tr></thead><tbody>
    ${p.setup.filter((i) => i.route === r).map((i) => {
      const s = hunt.stops.find((x) => x.id === i.stopId);
      return `<tr><td><span class="box"></span></td><td><b>${esc(i.item)}</b><br>${codeSpan(i.code)}</td><td>${esc(name(i.stopId))}</td><td>${esc(i.spot)}${s?.backupSpot ? `<br><span class="muted">Backup: ${esc(s.backupSpot)}</span>` : ''}</td><td><span class="box"></span></td></tr>`;
    }).join('')}
    </tbody></table>`).join('');
  return sheet('Setup checklist', `<h2>${esc(hunt.title)} · setup checklist</h2>${body}${p.kit.length ? `<h3>Kit</h3><table class="list"><thead><tr><th>Packed</th><th>Item</th><th>Qty</th></tr></thead><tbody>${p.kit.map((k) => `<tr><td><span class="box"></span></td><td>${esc(k.name)}</td><td>${k.qty}</td></tr>`).join('')}</tbody></table>` : ''}`, 'crew');
}

function labels(p: PackInput): string {
  const { hunt } = p;
  const name = (id: string | null) => (id ? hunt.stops.find((s) => s.id === id)?.name ?? '?' : 'Join');
  const kit = p.kit.flatMap((k) => Array.from({ length: Math.min(Math.max(1, k.qty), 20) }, (_, n) => `<div class="cut"><div class="card lbl"><b>${esc(k.name)}</b><span class="muted">${k.qty > 1 ? `${n + 1} of ${k.qty} · ` : ''}${esc(hunt.title)}</span></div></div>`));
  const items = p.setup.map((i) => `<div class="cut"><div class="card lbl"><b>${esc(i.item)} · ${codeSpan(i.code)}</b><span>${esc(name(i.stopId))}</span><span class="muted">${esc(i.route)} route</span></div></div>`);
  if (!kit.length && !items.length) return sheet('Labels', '<p>No kit list or setup items yet.</p>', 'crew');
  return sheet('Labels', `${kit.length ? `<h3>Kit</h3><div class="grid g3">${kit.join('')}</div>` : ''}${items.length ? `<h3>Placed items</h3><div class="grid g3">${items.join('')}</div>` : ''}`, 'crew');
}

/**
 * Stickers on Avery J8160: a document of its own (Print → Stickers), each sheet an A4 page with no
 * print margin, the stickers exactly where the labels are. The team's mark goes on the left when it
 * has one. `used`: labels already gone from the first sheet, left blank (and marked in the preview).
 */
export function stickersHtml(hunt: Hunt, list: Sticker[], inkSaver = false, used = 0): string {
  const one = (s: Sticker) => {
    const mark = markHtml(s.mark, 15);
    return `<div class="sticker${s.checkpoint ? '' : ' sticker-plain'}">${mark ? `<div class="sticker-mark">${mark}</div>` : ''}<div class="sticker-text">`
      + (s.team ? `<b class="sticker-team">${esc(s.team)}</b>` : '<span class="sticker-blank">Team: <span class="line"></span></span>')
      + (s.also ? `<span class="sticker-also">${esc(s.also)}</span>` : '')
      + `${s.checkpoint ? `<span class="sticker-stop">${esc(s.checkpoint)}</span>` : ''}<span class="sticker-puzzle">${s.puzzle ? `${esc(s.puzzle)} · ` : ''}${esc(hunt.title)}</span></div></div>`;
  };
  const n = stickerSheets(list.length, used);
  const cells = [...Array.from({ length: used }, () => '<div class="sticker-used"></div>'), ...list.map(one)];
  const pages = Array.from({ length: n }, (_, i) => `<section class="sticker-page" aria-label="Stickers"><div class="sticker-note${used && !i ? ' screen-only' : ''}">Stickers · Avery J8160 / L7160 · print at 100% (actual size) on A4${n > 1 ? ` · sheet ${i + 1} of ${n}` : ''}</div><div class="sticker-grid">${cells.slice(i * J8160.perSheet, (i + 1) * J8160.perSheet).join('')}</div></section>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(hunt.title)}: Stickers</title><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font: 11pt/1.4 Inter, system-ui, sans-serif; color: #111; background: #fff; }
.sticker-page { position: relative; width: 210mm; height: 297mm; overflow: hidden; break-after: page; background: #fff; }
.sticker-page:last-child { break-after: auto; }
.sticker-note { position: absolute; top: 6mm; left: ${J8160.left}mm; font-size: 7pt; color: #777; }
/* ${J8160.cols} labels across, ${J8160.w} × ${J8160.h} mm each. */
.sticker-grid { position: absolute; top: ${J8160.top}mm; left: ${J8160.left}mm; display: grid; grid-template-columns: repeat(${J8160.cols}, ${J8160.w}mm); grid-auto-rows: ${J8160.h}mm; column-gap: ${J8160.gapX}mm; }
.sticker { display: flex; align-items: center; gap: 3mm; padding: 3mm 4mm; overflow: hidden; break-inside: avoid; }
.sticker-mark { flex: none; width: 15mm; display: flex; justify-content: center; }
.mark { display: inline-block; vertical-align: middle; line-height: 1; object-fit: contain; border-radius: 1mm; }
.sticker-text { display: flex; flex-direction: column; gap: .8mm; min-width: 0; line-height: 1.15; }
.sticker-team { font: 700 12pt/1.1 Fraunces, Georgia, serif; color: ${inkSaver ? '#000' : '#2F6B4F'}; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sticker-blank { font-size: 9pt; font-weight: 600; } .line { display: inline-block; min-width: 28mm; border-bottom: 0.3mm solid #333; height: 4mm; }
.sticker-also { font-size: 8pt; font-weight: 600; color: #333; }
.sticker-stop { font-size: 8.5pt; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sticker-puzzle { font-size: 7pt; color: #555; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sticker-plain .sticker-team { font-size: 15pt; } .sticker-plain .sticker-also { font-size: 10pt; }
@media print { .screen-only { display: none; } }
.none { text-align: center; padding: 40px 20px; }
@media screen {
  body { background: #E8E4DA; padding: 16px 0; }
  .sticker-page { margin: 0 auto 16px; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
  .sticker { outline: 0.2mm dashed #ccc; border-radius: 1.5mm; }
  .sticker-used { border-radius: 1.5mm; background: repeating-linear-gradient(135deg, #e6e2d8 0 2mm, #f3f0e9 2mm 4mm); }
}
</style><body>${pages.join('') || '<p class="none">Pick checkpoints or teams to see their stickers here.</p>'}</body></html>`;
}

/* ---------------- the document ---------------- */

function sheet(title: string, body: string, audience: PackKind): string {
  // A table header repeats at the top of every printed page the sheet runs onto.
  if (audience === 'organiser') return `<section class="page" aria-label="${esc(title)}"><table class="frame"><thead><tr><td><div class="secret">ORGANISER ONLY · contains answers · keep away from players</div></td></tr></thead><tbody><tr><td>${body}</td></tr></tbody></table></section>`;
  return `<section class="page" aria-label="${esc(title)}">${audience === 'crew' ? '<div class="crewmark">Crew</div>' : ''}${body}</section>`;
}

/** Whether a sheet is ticked: on until unticked. */
export function sheetOn(o: PrintOptions, k: SheetKind): boolean {
  return o.sheets[k] !== false;
}

/** The sheets this pack prints, in order. */
export function packSheets(o: PrintOptions, files?: PrintableFile[]): SheetKind[] {
  return [...SHEETS[o.pack], ...fileSheets(files, o.pack)].map((s) => s.kind).filter((k) => sheetOn(o, k));
}

export function packHtml(p: PackInput, o: PrintOptions): string {
  const uploads = new Map(fileSheets(p.files, o.pack).map((s) => [s.kind, s.file]));
  const parts = packSheets(o, p.files).map((k) => {
    const file = uploads.get(k);
    if (file) return uploadedSheets(p, o, file);
    switch (k) {
      case 'join': return joinCards(p);
      case 'clues': return clueCards(p, o);
      case 'scorecards': return scorecards(p, o);
      case 'host': return hostScript(p);
      case 'checklist': return checklist(p);
      case 'labels': return labels(p);
    }
  });
  const accent = o.inkSaver ? '#000' : '#2F6B4F';
  const tint = o.inkSaver ? 'transparent' : '#F1F5F2';
  const base = o.largePrint ? 16 : 11;
  const packName = { player: 'Player pack', organiser: 'Organiser pack', crew: 'Crew pack' }[o.pack];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(p.hunt.title)}: ${packName}</title><style>
@page { size: ${o.paper === 'A4' ? 'A4' : 'letter'}; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: ${base}pt/1.4 Inter, system-ui, sans-serif; color: #111; background: #fff; }
.page { position: relative; break-after: page; padding: 2mm; }
.page:last-child { break-after: auto; }
h2 { font: 600 ${base + 7}pt/1.2 Fraunces, Georgia, serif; margin: 0 0 3mm; }
h3 { font-size: ${base + 2}pt; margin: 5mm 0 2mm; }
p { margin: 1.2mm 0; }
.muted { color: #555; } .small { font-size: ${base - 2}pt; }
.code { font: 600 ${base - 2}pt/1.3 ui-monospace, monospace; overflow-wrap: anywhere; }
.key { font-family: ui-monospace, monospace; letter-spacing: .06em; white-space: nowrap; }
.grid { display: grid; gap: 0; }
.g1 { grid-template-columns: 1fr; } .g2 { grid-template-columns: 1fr 1fr; } .g3 { grid-template-columns: 1fr 1fr 1fr; }
/* Cut lines sit outside the finished card, with a 5 mm margin inside them. */
.cut { border: 0.3mm dashed #999; padding: 5mm; break-inside: avoid; }
.card { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1mm; }
.qr svg { display: block; width: 100%; height: auto; }
.qr-l { width: 45mm; } .qr-m { width: 32mm; }
.join h2 { font-size: ${base + 5}pt; }
.join .steps { text-align: left; margin: 2mm 0 0; padding-left: 5mm; font-size: ${base - 1}pt; }
.team { background: ${tint}; padding: 1mm 3mm; border-radius: 2mm; }
.mark { display: inline-block; vertical-align: middle; line-height: 1; object-fit: contain; border-radius: 1mm; }
.mark-top { text-align: center; margin-bottom: 1mm; }
.clue { align-items: flex-start; text-align: left; min-height: ${o.largePrint ? '120mm' : '60mm'}; }
.clue .num { font: 700 ${base + 14}pt/1 Fraunces, Georgia, serif; color: ${accent}; }
.clue .label { font-weight: 600; text-transform: uppercase; letter-spacing: .08em; font-size: ${base - 2}pt; color: #555; }
.clue .riddle { font: ${base + 2}pt/1.45 Fraunces, Georgia, serif; }
.answer-line span, .line { display: inline-block; min-width: 40mm; border-bottom: 0.3mm solid #333; height: 4mm; }
.lbl { min-height: 22mm; justify-content: center; gap: .5mm; }
table { width: 100%; border-collapse: collapse; }
th, td { border-bottom: 0.2mm solid #ccc; padding: 1.5mm 2mm; text-align: left; vertical-align: top; }
th { font-size: ${base - 2}pt; color: #444; }
.kv th { width: 32mm; }
.score td, .score th { padding: 2.5mm 2mm; }
.team-line span { display: inline-block; min-width: 80mm; border-bottom: 0.3mm solid #333; font-weight: 600; }
.box { display: inline-block; width: 5mm; height: 5mm; border: 0.3mm solid #333; border-radius: 1mm; vertical-align: middle; }
.box.big { width: 12mm; height: 14mm; margin-right: 2mm; }
.stop { break-inside: avoid; border-top: 0.4mm solid ${accent}; margin-top: 4mm; }
.team-version { margin: 2.5mm 0 1mm; font-size: 1em; }
.secret { font-weight: 800; letter-spacing: .1em; font-size: ${base}pt; color: #000; border: 0.8mm solid #000; padding: 1mm 3mm; margin-bottom: 3mm; display: inline-block; }
.frame, .frame > thead > tr > td, .frame > tbody > tr > td { border: 0; padding: 0; }
.upload-grid { display: grid; gap: 0; justify-content: center; }
.upload-page { display: block; outline: 0.2mm dashed #999; outline-offset: 0; object-fit: fill; break-inside: avoid; }
.fit-note { margin: 0 0 2mm; }
.crewmark { font-weight: 600; font-size: ${base - 2}pt; color: #555; text-transform: uppercase; letter-spacing: .1em; margin-bottom: 2mm; }
@media screen {
  .page.sticker-page { width: 210mm; min-height: 0; height: 297mm; padding: 0; }
  .sticker { outline: 0.2mm dashed #ccc; border-radius: 1.5mm; }

  body { background: #E8E4DA; padding: 16px 0; }
  .page { width: ${o.paper === 'A4' ? '210mm' : '8.5in'}; min-height: ${o.paper === 'A4' ? '297mm' : '11in'}; margin: 0 auto 16px; background: #fff; padding: 10mm; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
}
</style><body>${parts.join('')}</body></html>`;
}

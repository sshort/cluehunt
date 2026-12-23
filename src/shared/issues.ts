// Everything in a draft for the organiser to sort out, in one list for Builder → Issues: switched-off
// features, missing photos, the goal, puzzles, and what stops publishing. Each says where it's fixed,
// and many can be fixed with one tap (`quickFix`); old Sight fingerprints are fixed by the page itself
// (`fingerprints`), since that needs the recognition model in the browser.
import { clueSetPublishProblem } from './clueSets';
import { normalizeCode, plannedGps } from './engine';
import { featuresForStopType, featuresOf, gameWarnings, type WarningFix } from './features';
import { goalIssues } from './goal';
import { puzzlePlaced, puzzleProblem, puzzlesAt } from './puzzles';
import { stalePuzzleRefs } from './sightPuzzle';
import { isKitFile, printablesForHunt } from './printableCatalog';
import { oldTags } from './tags';
import type { Hunt, SetupItem, Stop } from './types';

export type IssueFix = WarningFix | { stopId: string; tab: 'clue' | 'place' } | 'puzzles' | 'teams' | 'print' | 'tags';

export interface Issue {
  text: string;
  /** Where it's fixed: a checkpoint's tab, or a Builder page. */
  fix: IssueFix;
  /** Publishing is refused until it's fixed. */
  blocks?: boolean;
  /** One tap fixes it: changes the draft. */
  quickFix?: { label: string; apply: (h: Hunt) => void };
  /** Fixed by updating Sight reference photos' fingerprints. */
  fingerprints?: boolean;
  /** Fixed by making reference photos again from their puzzles' pictures now (sightPuzzle.ts). */
  puzzlePictures?: boolean;
  /** Fixed by keeping these puzzles in the Workshop and taking them out of the hunt. */
  toWorkshop?: string[];
}

const plural = (n: number, one: string, many: string) => `${n} checkpoint${n > 1 ? 's' : ''} ${n > 1 ? many : one}`;
const at = (stops: Stop[], tab: 'clue' | 'place' | 'arrival' | 'activity'): IssueFix => (stops[0] ? { stopId: stops[0].id, tab } as IssueFix : 'features');
/** The finale: the last checkpoint when it's the Lockbox (it has its own screens). */
const isFinale = (h: Hunt, s: Stop) => s === h.stops.at(-1) && s.type === 'Lockbox';

/** `made`: the game's setup items and link name, to find printed cards and tags whose code has changed since. */
export function huntIssues(h: Hunt, made?: { setup: SetupItem[]; slug: string }): Issue[] {
  const f = featuresOf(h);
  const out: Issue[] = [];
  const turnOn = (label: string, change: (f: ReturnType<typeof featuresOf>) => void) => ({ label, apply: (x: Hunt) => { const next = structuredClone(featuresOf(x)); change(next); x.features = next; } });

  for (const w of gameWarnings(h)) {
    const issue: Issue = { text: w.text, fix: w.fix };
    if (/type that’s switched off/.test(w.text)) issue.quickFix = { label: 'Switch on what they need', apply: (x) => { x.features = x.stops.reduce((ff, s) => featuresForStopType(ff, s.type), featuresOf(x)); } };
    else if (/switched-off mini-game/.test(w.text)) issue.quickFix = turnOn('Switch on those mini-games', (ff) => { for (const s of h.stops) if (s.challenge) ff.challenges[s.challenge.kind] = true; });
    else if (/an answer: |need Answers switched on/.test(w.text)) issue.quickFix = turnOn('Switch on Answers', (ff) => { ff.answers = true; });
    else if (/need Teams switched on/.test(w.text)) issue.quickFix = turnOn('Switch on Teams', (ff) => { ff.teams = true; });
    else if (/hot or cold: /.test(w.text)) issue.quickFix = turnOn('Switch on Hot or cold', (ff) => { ff.hotCold = true; });
    else if (/belong(s)? to a phase/.test(w.text)) issue.quickFix = turnOn('Switch on Phases', (ff) => { ff.phases = true; });
    else if (/final Lockbox has a link mini-game/.test(w.text)) issue.quickFix = { label: 'Set it to Clue only', apply: (x) => { delete x.stops[x.stops.length - 1].challenge; } };
    else if (/older fingerprints/.test(w.text)) issue.fingerprints = true;
    out.push(issue);
  }

  // Checkpoints players would arrive at with nothing to do.
  // (A Mini-game checkpoint with no game is in the warnings above.)
  // With Builder teams, every team's version needs something (its own, or the default's).
  const busy = (s: Stop, o?: { answer?: unknown; challenge?: unknown }) => !!(f.answers && (o?.answer ?? s.answer)) || !!(o?.challenge ?? s.challenge);
  const sets = h.clueSets ?? [];
  const idle = h.stops.filter((s) => !isFinale(h, s) && s.type === 'Clue'
    && (sets.length ? sets.some((c) => !busy(s, c.overrides[s.id])) : !busy(s)));
  if (idle.length) out.push({ text: `${plural(idle.length, 'has', 'have')} nothing for players to do: with no arrival check, ask a question or add a mini-game`, fix: at(idle, 'activity') });

  const noClue = h.stops.filter((s) => !s.clue?.trim());
  if (noClue.length) out.push({ text: `${plural(noClue.length, 'has', 'have')} no clue: players reach ${noClue.length > 1 ? 'them' : 'it'} with nothing to go on`, fix: at(noClue, 'clue') });

  // A code typed on the phone opens the first checkpoint with it: a second one could never be reached that way.
  const byCode = new Map<string, Stop[]>();
  for (const s of h.stops) if (s.code?.trim()) byCode.set(normalizeCode(s.code), [...(byCode.get(normalizeCode(s.code)) ?? []), s]);
  const twice = [...byCode.values()].filter((ss) => ss.length > 1);
  for (const ss of twice) out.push({ text: `${ss.length} checkpoints use the code ${ss[0].code.trim().toUpperCase()} (${ss.map((s) => s.name).join(', ')}): each needs its own`, fix: { stopId: ss[1].id, tab: 'arrival' } });

  const old = made ? oldTags(h, made.setup, made.slug) : [];
  if (old.length) out.push({ text: `${plural(old.length, 'has', 'have')} a printed QR card or NFC tag with an old code (${old.map((s) => s.name).join(', ')}): make ${old.length > 1 ? 'them' : 'it'} again, or scanning won’t work`, fix: 'tags' });

  if (f.hotCold) {
    const noGps = h.stops.filter((s) => s.hotCold.enabled && !plannedGps(s));
    if (noGps.length) out.push({ text: `${plural(noGps.length, 'uses', 'use')} hot or cold with no real GPS location: set one in Placement or on the route walk, or the meter has no target`, fix: at(noGps, 'place') });
  }

  // Reference photos made from a puzzle's picture, which has changed since (or the version plays another puzzle now).
  const stale = stalePuzzleRefs(h);
  if (stale.length) {
    const first = stale[0];
    const where = (r: typeof first) => {
      const stop = h.stops.find((s) => s.id === r.stopId)!;
      const team = r.teamId ? h.clueSets?.find((c) => c.id === r.teamId) : undefined;
      return `${stop.name}${team ? ` (${team.name})` : ''}`;
    };
    const places = [...new Set(stale.map(where))];
    out.push({
      text: `${places.length > 1 ? `${places.length} Sight checkpoint versions have` : `${places[0]} has`} a reference photo of an older puzzle picture${places.length > 1 ? ` (${places.join(', ')})` : ` (${first.puzzle.name}’s picture has changed)`}: the camera looks for the old picture`,
      fix: { stopId: first.stopId, tab: 'arrival', ...(first.teamId ? { teamId: first.teamId } : {}) },
      puzzlePictures: true,
    });
  }

  // A puzzle in the hunt but at no checkpoint isn't played: keep spare puzzles in the Workshop instead.
  const orphans = (h.puzzles ?? []).filter((p) => !puzzlePlaced(p, h));
  if (orphans.length) out.push({
    text: `${orphans.length > 1 ? `${orphans.length} puzzles aren’t` : `${orphans[0].name || 'A puzzle'} isn’t`} at a checkpoint${orphans.length > 1 ? ` (${orphans.map((p) => p.name || 'unnamed').join(', ')})` : ''}, so nobody plays ${orphans.length > 1 ? 'them' : 'it'}: place ${orphans.length > 1 ? 'them' : 'it'} at a checkpoint, or keep ${orphans.length > 1 ? 'them' : 'it'} in the Workshop`,
    fix: 'puzzles', toWorkshop: orphans.map((p) => p.id),
  });

  // A checkpoint still using the Christmas kit's bundled print files: they're only on Print → Puzzle files,
  // so the checkpoint doesn't show its physical puzzle. A made puzzle shows there (and replaces them).
  const kitAt = new Map<string, Set<string>>();
  for (const f of printablesForHunt(h)) {
    if (!isKitFile(f.path) || f.unused || f.hidden || !f.checkpointId || puzzlesAt(h, f.checkpointId).length) continue;
    kitAt.set(f.checkpointId, (kitAt.get(f.checkpointId) ?? new Set()).add(f.kind ?? ''));
  }
  for (const [stopId, kinds] of kitAt) {
    const stop = h.stops.find((s) => s.id === stopId)!;
    if (kinds.has('Folded present')) out.push({
      text: `${stop.name} uses the Christmas kit’s bundled parcel files, which only show on Print → Puzzle files: make it a Folded parcel puzzle, so the checkpoint shows it`,
      fix: { stopId, tab: 'activity' },
      quickFix: { label: 'Make it a Folded parcel', apply: (x) => {
        const s = x.stops.find((y) => y.id === stopId);
        const answer = (s?.answer?.value ?? '').toUpperCase().replace(/[^A-Z]/g, '');
        (x.puzzles ??= []).push({ id: `pz_parcel_${Math.random().toString(36).slice(2, 8)}`, kind: 'parcel', name: 'Parcel', stopId, answer, seed: Math.random().toString(36).slice(2, 10), decoys: 'STOCKING, SNOWBALL, REINDEER' });
      } },
    });
    if (kinds.has('Carol masks')) out.push({ text: `${stop.name} uses the Christmas kit’s bundled mask and grid files, which only show on Print → Puzzle files: make it a Letter grid & mask puzzle on Puzzles, so the checkpoint shows it`, fix: 'puzzles' });
  }

  for (const p of goalIssues(h)) out.push({ text: p.text, fix: 'goal', ...(p.quickFix ? { quickFix: p.quickFix } : {}) });

  for (const p of (h.puzzles ?? []).filter((x) => puzzlePlaced(x, h))) {
    const problem = puzzleProblem(p, h);
    if (problem) out.push({ text: problem, fix: 'puzzles', blocks: true });
  }

  // What publishing refuses (only its first): unless it's already listed above.
  const block = clueSetPublishProblem(h);
  if (block) {
    const known = out.find((i) => block.includes(i.text) || i.text.includes(block));
    if (known) known.blocks = true;
    else out.push({ text: block, fix: /join code/i.test(block) ? 'print' : /has no physical puzzle/.test(block) ? 'teams' : 'goal', blocks: true });
  }
  // Blocking first.
  return [...out.filter((i) => i.blocks), ...out.filter((i) => !i.blocks)];
}

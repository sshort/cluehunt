// The hunt's goal, worked out from what's set up (nothing stored): what teams open at the end
// (a real lock or the cryptex on the phone, or no lock), what opens it (digits or the mystery
// word), and which checkpoints give the pieces. The Builder, the checkpoint list and players'
// screens all describe the goal in these same words.
import { combination, finaleIndex, finaleOpensWithWord, hasDigit, hasLetter, digitSlots, mysteryTitle, physicalLock, SECOND_LOCK_CODE, secondLockCodeText } from './engine';
import { featuresOf, savedFeatures } from './features';
import { lockType, type LockKind, type LockType } from './locks';
import { mysteryWordProblem, unscrambleStops } from './mysteryWord';
import type { Hunt, PhysicalLock } from './types';

export interface GoalPiece {
  stopId: string;
  index: number; // the checkpoint's place in the hunt
  piece: string; // the digit or letter (blank in players' sealed copy)
}

export interface HuntGoal {
  /** 'lock': the finale is a cryptex or padlock; 'finish': no lock, the last checkpoint ends it. */
  kind: 'lock' | 'finish';
  finale: { index: number; name: string };
  lock: PhysicalLock | null; // a real lock; null: on the phone (or no lock)
  device: LockKind; // the real lock's kind, or 'cryptex' for the one on the phone
  /** What the app says about the lock (locks.ts): the real one's, or the phone's cryptex. */
  type: LockType;
  opensWith: 'digits' | 'word';
  code: string; // what opens it: blank in players' copy, or not set yet
  pieces: GoalPiece[]; // in combination order for digits, hunt order for letters
  /** A mystery word asked for at an ordinary checkpoint (not on the finale's wheels). */
  word: { title: string; index: number; name: string; pieces: GoalPiece[] } | null;
}

/** How the game ends, as the Goal tab offers it. */
export type Ending = 'finish' | 'digits' | 'word';

/** The ending the Goal tab shows as chosen. */
export function goalEnding(hunt: Hunt): Ending {
  if (!featuresOf(hunt).cryptex) return 'finish';
  return hunt.stops.at(-1)?.opensWith === 'word' ? 'word' : 'digits';
}

/**
 * Switch the hunt to another ending, in place. A lock ending makes the last checkpoint the lock
 * (a Lockbox), so the ending chosen and the goal worked out from it always agree. The word moves
 * onto the wheels, or off them to the last checkpoint that can ask for it.
 */
export function setEnding(h: Hunt, next: Ending): void {
  h.features = { ...savedFeatures(h), cryptex: next !== 'finish' };
  const end = h.stops.at(-1);
  if (!end) return;
  if (next !== 'finish') end.type = 'Lockbox';
  if (next === 'word') {
    end.opensWith = 'word';
    h.mysteryWord = { ...(h.mysteryWord ?? { word: '' }), stopId: end.id };
  } else if (end.opensWith === 'word') {
    delete end.opensWith;
    // The word was asked for on the wheels: ask for it at the last checkpoint that can instead.
    if (h.mysteryWord?.stopId === end.id) {
      // A word never filled in goes with the wheels; one in use moves to the last checkpoint that can ask for it.
      const ask = unscrambleStops(h).filter((s) => s.id !== end.id).at(-1);
      if (!h.mysteryWord.word.trim() && !h.stops.some((s) => s.letter)) delete h.mysteryWord;
      else if (ask) h.mysteryWord.stopId = ask.id;
      else delete h.mysteryWord;
    }
  }
}

const letterPieces = (hunt: Hunt): GoalPiece[] => hunt.stops.flatMap((s, index) => (hasLetter(s) ? [{ stopId: s.id, index, piece: s.letter ?? '' }] : []));

export function huntGoal(hunt: Hunt): HuntGoal {
  const fi = finaleIndex(hunt);
  const lockAtEnd = fi >= 0;
  const last = lockAtEnd ? fi : hunt.stops.length - 1;
  const lock = lockAtEnd ? physicalLock(hunt) : null;
  const word = lockAtEnd && finaleOpensWithWord(hunt);
  const m = hunt.mysteryWord;
  const askAt = m && !word ? hunt.stops.findIndex((s) => s.id === m.stopId) : -1;
  return {
    kind: lockAtEnd ? 'lock' : 'finish',
    finale: { index: last, name: hunt.stops[last]?.name ?? '' },
    lock,
    device: lock?.kind ?? 'cryptex',
    type: lockType(lock),
    opensWith: word ? 'word' : 'digits',
    code: lockAtEnd ? combination(hunt) : '',
    pieces: !lockAtEnd ? [] : word ? letterPieces(hunt)
      : digitSlots(hunt).map(({ s, i }) => ({ stopId: s.id, index: i, piece: s.digit !== undefined ? String(s.digit) : '' })),
    word: askAt >= 0 ? { title: mysteryTitle(hunt), index: askAt, name: hunt.stops[askAt].name, pieces: letterPieces(hunt) } : null,
  };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a real cryptex", "the cryptex on their phones", "a real combination padlock". */
function deviceName(g: HuntGoal, phones = 'their phones'): string {
  return g.lock ? g.type.real : `the cryptex on ${phones}`;
}

/** The goal in a sentence or three, for the organiser (with the code and where each piece comes from). */
export function goalSummary(hunt: Hunt): string[] {
  const g = huntGoal(hunt);
  const no = (i: number) => String(i + 1);
  const out: string[] = [];
  if (g.kind === 'finish') {
    out.push(`No lock at the end: teams finish by solving the last checkpoint, ${no(g.finale.index)}. ${g.finale.name}.`);
  } else {
    const wheels = g.lock?.wheels ? ` (${g.lock.wheels} ${g.opensWith === 'word' ? 'letter' : 'number'} wheels)` : '';
    const what = g.opensWith === 'word' ? (g.code ? `the word ${g.code}` : 'a word (not set yet)') : (g.code ? `the code ${g.code}` : 'a code (no digits yet)');
    out.push(`Teams open ${deviceName(g)}${wheels} at checkpoint ${no(g.finale.index)}, ${g.finale.name}, with ${what}.`);
    const from = g.pieces.map((p) => no(p.index));
    if (g.pieces.length) out.push(g.opensWith === 'word'
      ? `Its ${plural(g.pieces.length, 'letter')} come from checkpoint${from.length === 1 ? '' : 's'} ${list(from)}, in any order: players unscramble them.`
      : `Its ${plural(g.pieces.length, 'digit')} come from checkpoint${from.length === 1 ? '' : 's'} ${list(from)}, in that order.`);
    if (g.lock) out.push(g.lock.finish === 'code' ? 'A team’s finish is recorded when they enter the same code on the phone.'
      : g.lock.finish === 'word' ? 'A team’s finish is recorded when they type the word they find inside.'
      : 'The Games Master marks each team finished.');
    if (g.lock?.second) out.push(`A second lock on the box: a combination lock set to ${g.lock.second.code ? secondLockCodeText(g.lock.second.code) : '(no code yet)'}. The first team to reach checkpoint ${no(g.finale.index)} opens ${deviceName(g)}; every team after it gets its code on the phone once it enters ${g.opensWith === 'word' ? 'the word' : 'the code'}.`);
  }
  if (g.word) out.push(`Along the way, ${g.word.title}: ${plural(g.word.pieces.length, 'checkpoint')} give a letter and checkpoint ${no(g.word.index)}, ${g.word.name}, asks for the word.`);
  return out;
}

/** Something wrong with the goal, and, when one tap can put it right, how. */
export interface GoalProblem {
  text: string;
  quickFix?: { label: string; apply: (h: Hunt) => void };
}

const clearDigits = { label: 'Clear the digits', apply: (h: Hunt) => { for (const s of h.stops) delete s.digit; } };
const makeItTheLock = { label: 'Make it the lock', apply: (h: Hunt) => { const end = h.stops.at(-1); if (end) end.type = 'Lockbox'; } };

/**
 * What's wrong with the goal as set up, for the organiser, each with its one-tap fix if it has one.
 * Empty: it adds up. The Goal tab, the Checkpoints goal card and Issues all list these.
 */
export function goalIssues(hunt: Hunt): GoalProblem[] {
  const g = huntGoal(hunt);
  const f = featuresOf(hunt);
  const out: GoalProblem[] = [];
  const last = hunt.stops.at(-1);
  if (f.cryptex && last && last.type !== 'Lockbox') out.push({ text: `The lock at the end is on, but the last checkpoint, ${last.name}, isn’t a Lockbox, so there’s nothing to open at the end.`, quickFix: makeItTheLock });
  if (g.kind === 'lock') {
    if (g.opensWith === 'digits' && !g.pieces.length) out.push({ text: 'No checkpoint gives a digit yet, so there’s no code to open it with.' });
    if (g.opensWith === 'word' && !g.code) out.push({ text: 'The word isn’t set yet (Goal tab).' });
    if (g.lock?.wheels !== undefined && g.code && g.lock.wheels !== g.code.length) {
      out.push({ text: g.opensWith === 'word'
        ? `The ${g.type.name} has ${g.lock.wheels} letter wheels but ${g.code} has ${g.code.length} letters.`
        : `The ${g.type.name} has ${g.lock.wheels} wheels but ${plural(g.code.length, 'checkpoint gives', 'checkpoints give')} a digit.` });
    }
    const fin = hunt.stops[g.finale.index];
    if (g.lock?.finish === 'word' && !fin.answer?.value.trim()) out.push({ text: 'Teams finish by typing the word inside, but that word isn’t set.' });
    if (g.lock?.second && !SECOND_LOCK_CODE.test(g.lock.second.code)) out.push({ text: 'The second lock needs its code: 2 to 10 digits for a padlock, or 2 to 6 numbers (up to two digits each) for a safe-style dial, like 12-34-56.' });
  } else if (hunt.stops.some((s) => s.digit !== undefined)) {
    const n = hunt.stops.filter((s) => s.digit !== undefined).length;
    out.push({ text: `${plural(n, 'checkpoint gives', 'checkpoints give')} a digit, but there’s no lock at the end to use ${n === 1 ? 'it' : 'them'}: clear the digits, or have teams open a lock with digits.`, quickFix: clearDigits });
  }
  const m = mysteryWordProblem(hunt);
  // Letter wheels with digits still given: the digits are what to clear.
  if (m) out.push({ text: m, ...(g.opensWith === 'word' && hunt.stops.some((s) => s.digit !== undefined) ? { quickFix: clearDigits } : {}) });
  const seen = new Set<string>();
  return out.filter((p) => !seen.has(p.text) && !!seen.add(p.text));
}

/** The goal's problems as text. Empty: it adds up. */
export function goalProblems(hunt: Hunt): string[] {
  return goalIssues(hunt).map((p) => p.text);
}

/** What a player is told they're doing: "Collect 4 digits to open the cryptex at the end." Null: nothing to collect. */
export function missionLine(hunt: Hunt): string | null {
  const g = huntGoal(hunt);
  const where = g.finale.name ? ` at the end: ${g.finale.name}` : ' at the end';
  const alsoWord = g.word?.pieces.length ? ` Also collect the ${g.word.title} letters for checkpoint ${g.word.index + 1}.` : '';
  if (g.kind === 'lock' && g.pieces.length) {
    const lock = g.lock ? `the real ${g.type.name}` : 'the cryptex';
    return g.opensWith === 'word'
      ? `Your mission: collect ${plural(g.pieces.length, 'letter')}, then unscramble them to open ${lock}${where}.`
      : `Your mission: collect ${plural(g.pieces.length, 'digit')} to open ${lock}${where}.${alsoWord}`;
  }
  if (g.word?.pieces.length) return `Your mission: collect ${plural(g.word.pieces.length, 'letter')} of the ${g.word.title}, then unscramble them at checkpoint ${g.word.index + 1}.`;
  if (g.kind === 'lock') return `Your mission: reach ${g.lock ? `the real ${g.type.name}` : 'the cryptex'}${where}.`;
  return null;
}

/** What the progress row on players' screens is called: "Code for the cryptex", or the word's title. */
export function piecesTitle(hunt: Hunt): string {
  const g = huntGoal(hunt);
  return g.opensWith === 'word' ? `Letters for the ${g.type.name}` : `Code for the ${g.type.name}`;
}

/** Whether a checkpoint gives anything towards the goal, for its badge in the list. */
export function piecesAt(hunt: Hunt, index: number): { digit?: string; letter?: string } {
  const s = hunt.stops[index];
  return {
    ...(hasDigit(s) ? { digit: s.digit !== undefined ? String(s.digit) : '?' } : {}),
    ...(hasLetter(s) ? { letter: s.letter ?? '?' } : {}),
  };
}

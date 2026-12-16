// The mystery word: some checkpoints give one letter each, the rest give
// none, and a later checkpoint asks players to unscramble them. The word is that checkpoint's
// answer, so it's checked (and sealed on phones) like any other answer; each letter is sealed by
// its own checkpoint's answer, like a cryptex digit (seal.ts).
import { finaleIndex, finaleOpensWithWord, mysteryTitle } from './engine';
import { lockType } from './locks';
import { rotates } from './routes';
import type { Hunt, Stop } from './types';

export { mysteryTitle };

/** Letters only, upper case. */
export const mysteryLetters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');

export const MYSTERY_LIMITS = { min: 3, max: 12 };

const PROMPT = 'Unscramble your letters: what’s the word?';

/**
 * Where the word can be asked for: any checkpoint but the finale's combination lock. Not with
 * rotated routes: only the finale stays last for everyone there, and it's the combination lock.
 */
export function unscrambleStops(hunt: Hunt): Stop[] {
  // A finale with letter wheels opens with the word itself; it comes last on every route, rotated or not.
  const fin = finaleOpensWithWord(hunt) ? hunt.stops[finaleIndex(hunt)] : undefined;
  return rotates(hunt) ? (fin ? [fin] : []) : hunt.stops.filter((s) => s.type !== 'Lockbox' || s === fin);
}

/** Whether the word opens the finale's letter wheels (rather than being a checkpoint's answer). */
export function wordOpensFinale(hunt: Hunt): boolean {
  return finaleOpensWithWord(hunt) && hunt.mysteryWord?.stopId === hunt.stops[finaleIndex(hunt)]?.id;
}

/** The checkpoints that can give a letter: every one reached before the word is asked for. */
export function letterStops(hunt: Hunt): Stop[] {
  const at = hunt.stops.findIndex((s) => s.id === hunt.mysteryWord?.stopId);
  return at < 0 ? [] : hunt.stops.slice(0, at).filter((s) => s.type !== 'Lockbox');
}

/** How the letters given compare with the word: the ones still to give and the ones too many. */
export function letterTally(hunt: Hunt): { missing: string[]; extra: string[] } {
  const want = [...mysteryLetters(hunt.mysteryWord?.word ?? '')];
  const extra: string[] = [];
  for (const s of hunt.stops) {
    if (!s.letter) continue;
    const i = want.indexOf(s.letter);
    if (i >= 0) want.splice(i, 1);
    else extra.push(s.letter);
  }
  return { missing: want, extra };
}

/**
 * Deal the word's letters at random over `stopIds` (as many as the word has letters), taking them
 * off every other checkpoint. The letters are shuffled until no run of the checkpoints spells the word.
 */
export function dealLetters(h: Hunt, stopIds: string[], rand: () => number = Math.random): void {
  const word = mysteryLetters(h.mysteryWord?.word ?? '');
  const chosen = h.stops.filter((s) => stopIds.includes(s.id));
  if (chosen.length !== word.length) return;
  let letters = [...word];
  for (let tries = 0; tries < 20; tries++) {
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    if (letters.join('') !== word) break;
  }
  for (const s of h.stops) delete s.letter;
  chosen.forEach((s, i) => { s.letter = letters[i]; });
}

/** Pick `n` of the checkpoints that can give letters, spread through the hunt rather than bunched. */
export function spreadStops(hunt: Hunt, n: number, rand: () => number = Math.random): string[] {
  const pool = letterStops(hunt);
  if (n > pool.length) return [];
  // One from each of n even slices of the list, at a random place within its slice.
  return Array.from({ length: n }, (_, k) => {
    const lo = Math.floor((k * pool.length) / n);
    const hi = Math.floor(((k + 1) * pool.length) / n);
    return pool[lo + Math.floor(rand() * (hi - lo))].id;
  });
}

/** Keep the checkpoint that asks for the word answering it. Returns the hunt changed in place. */
export function syncMysteryWord(h: Hunt): Hunt {
  const m = h.mysteryWord;
  const stop = m && h.stops.find((s) => s.id === m.stopId);
  const word = mysteryLetters(m?.word ?? '');
  // Letter wheels (or any lock): the lock checks the word, and the checkpoint's own answer stays as it is.
  if (!stop || !word || stop.type === 'Lockbox' || stop.opensWith === 'word') return h;
  stop.answer = { prompt: stop.answer?.prompt || PROMPT, value: word.toLowerCase(), match: 'exact' };
  h.features = { ...h.features, answers: true };
  return h;
}

/** What stops the mystery word being published, if anything. */
export function mysteryWordProblem(hunt: Hunt): string | null {
  const m = hunt.mysteryWord;
  if (finaleOpensWithWord(hunt)) {
    const fin = hunt.stops[finaleIndex(hunt)];
    const t = lockType(fin.lock);
    if (!t.letters) return `The ${t.name} has number wheels, so it can’t open with a word: use a real letter cryptex, or open it with digits (Goal tab).`;
    if (!m || m.stopId !== fin.id) return `The ${t.name} has letter wheels, so it opens with the mystery word: set the word up on the Goal tab.`;
    const digits = hunt.stops.filter((s) => s.digit !== undefined).length;
    if (digits) return `The ${t.name} has letter wheels, so the checkpoints’ digits aren’t used: clear the ${digits} digit${digits === 1 ? '' : 's'} (At the checkpoint → Cryptex digit), or switch the wheels back to numbers.`;
  }
  if (!m) return hunt.stops.some((s) => s.letter) ? 'Some checkpoints give a letter but the hunt has no mystery word. Set one up on the Goal tab, or clear the letters.' : null;
  const name = mysteryTitle(hunt);
  const word = mysteryLetters(m.word);
  if (word.length < MYSTERY_LIMITS.min || word.length > MYSTERY_LIMITS.max) return `${name}: the word needs ${MYSTERY_LIMITS.min}–${MYSTERY_LIMITS.max} letters.`;
  const stop = hunt.stops.find((s) => s.id === m.stopId);
  const wheels = wordOpensFinale(hunt);
  if (rotates(hunt) && !wheels) return `${name}: with rotated routes (Settings → Routes), teams would reach the checkpoint that asks for the word before finding all the letters. Ask for it at the finale instead, with letter wheels on its cryptex.`;
  if (!stop || !unscrambleStops(hunt).some((s) => s.id === stop.id)) return `${name}: pick the checkpoint that asks for the word.`;
  if (stop.letter) return `${name}: ${stop.name} asks for the word, so it can’t give a letter too.`;
  const allowed = new Set(letterStops(hunt).map((s) => s.id));
  const late = hunt.stops.find((s) => s.letter && !allowed.has(s.id));
  if (late) return `${name}: ${late.name} gives a letter after the word is asked for at ${stop.name}.`;
  const { missing, extra } = letterTally(hunt);
  if (missing.length || extra.length) return `${name}: the letters given don’t make ${word}.${missing.length ? ` Still to give: ${missing.join(', ')}.` : ''}${extra.length ? ` Not in the word: ${extra.join(', ')}.` : ''}`;
  if (wheels) {
    const lock = stop.lock;
    if (lock?.wheels !== undefined && lock.wheels !== word.length) return `${name}: your ${lockType(lock).name} has ${lock.wheels} letter wheels but ${word} has ${word.length} letters.`;
    return null;
  }
  if (mysteryLetters(stop.answer?.value ?? '') !== word || stop.answer?.match !== 'exact') return `${name}: ${stop.name}’s answer must be ${word}.`;
  if (hunt.puzzles?.some((p) => p.stopId === stop.id)) return `${name}: ${stop.name} has a physical puzzle, which sets its answer. Ask for the word at another checkpoint.`;
  const team = hunt.clueSets?.find((c) => c.overrides[stop.id]?.answer);
  if (team) return `${name}: ${team.name} has its own answer at ${stop.name}. Clear it so every team answers ${word}.`;
  return null;
}

// The player's copy of a published hunt, with the secrets sealed (BUILD_PLAN
// Phase 4, decision 4: salted hashes, as HANDOFF "Answers offline" describes).
//
// - Answers: each accepted form, normalised, is replaced by a salted SHA-256, so
//   the phone still says right or wrong with no signal; the server re-checks
//   the typed answer when the event arrives.
// - Digits: sealed with a key derived from the answer (or, for a stop with no
//   answer, its code), so the phone learns a digit only once it has the answer.
//   A Games Master unlock carries the digit in its event.
// - The finale combination: a salted hash.
//
// Clues, hints and codes stay on the phone: offline play needs them, and codes
// are printed around the venue anyway. A short answer (a single digit) can be
// guessed from its hash; for a party game that is accepted (HANDOFF).
import { playerRef } from './sight';
import type { Hunt, Stop } from './types';

/* ---------- SHA-256 (synchronous, so the engine's checks stay synchronous) ---------- */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const len = bytes.length;
  const blocks = Math.ceil((len + 9) / 64);
  const msg = new Uint8Array(blocks * 64);
  msg.set(bytes);
  msg[len] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(msg.length - 8, Math.floor((len * 8) / 0x100000000));
  view.setUint32(msg.length - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(b * 64 + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = bb;
      bb = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + bb) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

/* ---------- answers ---------- */

/** Lower case, accents and punctuation dropped, single spaces (engine.normalize). */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type Answer = NonNullable<Stop['answer']>;

/** What every typed answer counts as when any text will do: no normalised answer can be this. */
const ANY = '*';

/** What a typed answer is compared as, for this answer's match rule. */
export function answerForm(match: Answer['match'], input: string): string {
  if (match === 'any') return input.trim() && ANY; // "!", an emoji and other alphabets count too
  const got = normalizeAnswer(input);
  return match === 'number' ? got.replace(/\D/g, '') : got;
}

/** Every accepted form of an answer, normalised (a list answer has several). */
export function answerForms(answer: Answer): string[] {
  if (answer.match === 'any') return [ANY];
  const forms = answer.match === 'list' ? answer.value.split(/[,|]/).map(normalizeAnswer) : [answerForm(answer.match, answer.value)];
  return [...new Set(forms.filter(Boolean))];
}

/** The accepted answer in words, for organisers. */
export const acceptedText = (answer: Answer) => (answer.match === 'any' ? 'any text' : answer.value);

const hashOf = (salt: string, purpose: string, value: string) => sha256Hex(`cluehunt:${purpose}:${salt}:${value}`);
/** 0–9 from the hash, to shift a digit by. */
const keyDigit = (salt: string, value: string) => parseInt(hashOf(salt, 'digit', value).slice(0, 8), 16) % 10;
/** 0–25 from the hash, to shift a letter by. */
const keyLetter = (salt: string, value: string) => parseInt(hashOf(salt, 'letter', value).slice(0, 8), 16) % 26;

/** Whether `input` matches a sealed answer. */
export function sealedAnswerMatches(answer: Answer, salt: string, input: string): boolean {
  const form = answerForm(answer.match, input);
  return !!form && !!answer.hashes?.includes(hashOf(salt, 'answer', form));
}

/** The combination, checked against the sealed hash. */
export function sealedComboMatches(hunt: Hunt, combo: string): boolean {
  return !!hunt.seal && hunt.seal.combo === hashOf(hunt.seal.salt, 'combo', combo);
}

/**
 * A sealed stop's digit, from what solved it: the typed answer (any accepted
 * form), or the stop's code for a stop without an answer. Null if it can't be
 * opened (a wrong input, or nothing typed).
 */
export function unsealDigit(stop: Stop, salt: string, input: string | undefined): number | null {
  return unseal(stop, stop.sealedDigit, salt, input, keyDigit, 10);
}

/** A sealed stop's mystery-word letter, opened the same way as its digit. */
export function unsealLetter(stop: Stop, salt: string, input: string | undefined): string | null {
  const n = unseal(stop, stop.sealedLetter, salt, input, keyLetter, 26);
  return n === null ? null : String.fromCharCode(65 + n);
}

function unseal(stop: Stop, seals: number[] | undefined, salt: string, input: string | undefined, key: (salt: string, value: string) => number, mod: number): number | null {
  if (!seals?.length) return null;
  if (!stop.answer) {
    const code = stop.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (seals[0] - key(salt, code) + mod) % mod;
  }
  if (typeof input !== 'string') return null;
  const form = answerForm(stop.answer.match, input);
  const i = stop.answer.hashes?.indexOf(hashOf(salt, 'answer', form)) ?? -1;
  return i < 0 ? null : (seals[i] - key(salt, form) + mod) % mod;
}

/** One digit key per place of the second lock's code, from the combination. */
const secondKeys = (salt: string, combo: string, n: number) => {
  const h = hashOf(salt, 'second-lock', combo);
  return Array.from({ length: n }, (_, i) => parseInt(h.slice(i * 6, i * 6 + 6), 16) % 10);
};

/** The second lock's code, from its sealed digits (-1: a dash between numbers) and the finale's combination (checked by the caller). */
export function unsealSecondCode(sealed: number[], salt: string, combo: string): string {
  const k = secondKeys(salt, combo, sealed.length);
  return sealed.map((d, i) => (d < 0 ? '-' : String((d - k[i] + 10) % 10))).join('');
}

/**
 * The hunt as a player's phone receives it. `salt` should differ per game (the
 * game id), so equal answers in two games don't hash alike.
 */
export function sealHunt(hunt: Hunt, salt: string, combination: string): Hunt {
  const stops = hunt.stops.map((s): Stop => {
    const out: Stop = { ...s };
    delete out.spotPhoto; // organisers' reference photo: players never need it
    out.map = { x: 50, y: 35 }; // where it is on the plan: players never see pins (and the plan may be theirs to open)
    if (s.sight) out.sight = { ...s.sight, refs: s.sight.refs.map(playerRef) }; // fingerprints only, not the photos
    let forms: string[] = [];
    if (s.answer) {
      forms = answerForms(s.answer);
      out.answer = { match: s.answer.match, prompt: s.answer.prompt, value: '', hashes: forms.map((f) => hashOf(salt, 'answer', f)) };
    }
    if (s.digit !== undefined) {
      delete out.digit;
      const keys = s.answer ? forms : [s.code.toUpperCase().replace(/[^A-Z0-9]/g, '')];
      out.sealedDigit = keys.map((k) => (s.digit! + keyDigit(salt, k)) % 10);
    }
    if (s.lock?.second) {
      const k = secondKeys(salt, combination, s.lock.second.code.length);
      out.lock = { ...s.lock, second: { code: '', sealed: [...s.lock.second.code].map((d, i) => (d === '-' ? -1 : (+d + k[i]) % 10)) } };
    }
    if (s.letter) {
      delete out.letter;
      const keys = s.answer ? forms : [s.code.toUpperCase().replace(/[^A-Z0-9]/g, '')];
      out.sealedLetter = keys.map((k) => (s.letter!.charCodeAt(0) - 65 + keyLetter(salt, k)) % 26);
    }
    return out;
  });
  // Players see the site plan only when the hunt offers it (pictures and room names, never pins); otherwise phones don't download it.
  const { sitePlan: plan, sitePlanName: _planName, planRooms: _rooms, moreFloors: _floors, printables: _printables, puzzles: _puzzles, clueSets: _clueSets, joinCodes: _joinCodes, ...rest } = hunt;
  const planForPlayers = hunt.playerPlan ? { ...(plan ? { sitePlan: plan } : {}), ...(hunt.sitePlanName ? { sitePlanName: hunt.sitePlanName } : {}), ...(hunt.planRooms ? { planRooms: hunt.planRooms } : {}), ...(hunt.moreFloors ? { moreFloors: hunt.moreFloors } : {}) } : {};
  // Phones show each team's symbol or logo (leaderboard, their own team), not its clues.
  const marks = Object.fromEntries((hunt.clueSets ?? []).filter((s) => s.symbol || s.logo).map((s) => [s.id, { ...(s.symbol ? { symbol: s.symbol } : {}), ...(s.logo ? { logo: s.logo } : {}) }]));
  // The mystery word's name and where it's asked for; the word itself is that checkpoint's (sealed) answer.
  if (hunt.mysteryWord) rest.mysteryWord = { ...hunt.mysteryWord, word: '' };
  return { ...rest, ...planForPlayers, stops, ...(Object.keys(marks).length ? { teamMarks: marks } : {}), seal: { salt, combo: hashOf(salt, 'combo', combination) } };
}

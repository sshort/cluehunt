// The kinds of lock a hunt can end with, and everything the app says or checks about each, in one
// place. A new kind of real lock is a new PhysicalLock kind (types.ts) and an entry here: the Builder's
// Goal tab, the goal summary and problems, players' finale screens, the Games Master and the print
// sheets all read it from here.
import type { PhysicalLock } from './types';

export type LockKind = PhysicalLock['kind'];

export interface LockType {
  /** What it's called in a sentence: "the padlock", "Open the real cryptex". */
  name: string;
  /** The Goal tab's option, and "Teams open a real cryptex…" in the goal summary. */
  real: string;
  icon: string;
  /** What teams open to find the word inside: "the word inside the box". */
  inside: string;
  /** Whether it can have letter wheels (and so open with the mystery word). */
  letters: boolean;
}

/** Every kind of real lock, in the order the Goal tab offers them. */
export const LOCK_TYPES: Record<LockKind, LockType> = {
  cryptex: { name: 'cryptex', real: 'a real cryptex', icon: '🔐', inside: 'cryptex', letters: true },
  padlock: { name: 'padlock', real: 'a real combination padlock', icon: '🔒', inside: 'box', letters: false },
};

/** The cryptex on players' phones, when there's no real lock. */
export const PHONE_LOCK: LockType = { name: 'cryptex', real: 'the cryptex on the phone', icon: '📱', inside: 'cryptex', letters: true };

export const LOCK_KINDS = Object.keys(LOCK_TYPES) as LockKind[];

export const isLockKind = (k: unknown): k is LockKind => LOCK_KINDS.includes(k as LockKind);

/** A real lock's type, or the phone's cryptex when there's no real lock. */
export function lockType(lock: Pick<PhysicalLock, 'kind'> | null | undefined): LockType {
  return lock ? LOCK_TYPES[lock.kind] : PHONE_LOCK;
}

/** How many wheels a real lock can have: number wheels up to 10, letter wheels up to the longest mystery word. */
export const WHEELS = { min: 2, digits: 10, letters: 12 };
export const maxWheels = (letters: boolean) => (letters ? WHEELS.letters : WHEELS.digits);

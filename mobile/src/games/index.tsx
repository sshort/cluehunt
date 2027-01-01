// Every mini-game, native. The puzzles and the checking are the website's (src/shared/challenges.ts, xmas.ts):
// a game here only collects the player's moves. A new kind doesn't compile until it has a screen.
import type { ComponentType } from 'react';
import type { Challenge } from '../shared';
import { Activity, HoldButton, Jigsaw, Marble, Sequence, Switches } from './classic';
import type { GameProps } from './kit';
import { CipherWheel, CompassLock, Cryptex, RhythmKnock, SafeDial, ScratchCard, ShakeCharge, SteadyHand } from './locks';
import { CarolChimes, CrackerSnap, FairyLights, SleighRoute, WrappingFold } from './xmas';

export const GAMES: Record<Challenge['kind'], ComponentType<GameProps>> = {
  button: HoldButton, switches: Switches, jigsaw: Jigsaw, sequence: Sequence, marble: Marble, activity: Activity,
  cipher: CipherWheel, dial: SafeDial, cryptex: Cryptex, rhythm: RhythmKnock, scratch: ScratchCard,
  compass: CompassLock, steady: SteadyHand, shake: ShakeCharge,
  cracker: CrackerSnap, lights: FairyLights, sleigh: SleighRoute, chimes: CarolChimes, wrapping: WrappingFold,
};

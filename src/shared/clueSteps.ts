// The steps a player takes at one checkpoint (find it, solve its puzzle, answer its
// question), so the screens can say which are done and which comes next.
import { linkChallenge } from './engine';
import type { Hunt, Stop } from './types';

export interface ClueStep {
  id: 'find' | 'challenge' | 'answer';
  todo: string; // what to do
  done: string; // what to say once it's done
  isDone: boolean;
}

function findWords(stop: Stop): [todo: string, done: string] {
  switch (stop.type) {
    case 'Sight': return ['Find it and scan it with the camera', 'Scanned'];
    case 'Photo': return ['Find the photo and scan it', 'Photo found'];
    case 'Live staff': return ['Get the password', 'Password accepted'];
    case 'Hidden cache': return ['Find the code', 'Code accepted'];
    default: return ['Find the spot', 'Found it'];
  }
}

/** The steps at `stop`, in order. Empty when there's only one, and for the finale (it has its own screens). */
export function clueSteps(hunt: Hunt, stop: Stop, at: { found: boolean; challengeDone: boolean }): ClueStep[] {
  const index = hunt.stops.findIndex((s) => s.id === stop.id);
  if (index < 0 || index === hunt.stops.length - 1) return [];
  const challenge = linkChallenge(hunt, index);
  const steps: ClueStep[] = [];
  // Mini-games open from the clue, and so does a plain Clue's question: nothing to find first.
  if (stop.type !== 'Mini-game' && !(stop.type === 'Clue' && stop.answer && !challenge)) {
    const [todo, done] = findWords(stop);
    steps.push({ id: 'find', todo, done, isDone: at.found });
  }
  if (challenge) {
    const game = stop.type === 'Mini-game';
    steps.push({ id: 'challenge', todo: game ? 'Play the mini-game' : 'Solve the puzzle', done: game ? 'Mini-game done' : 'Puzzle solved', isDone: at.challengeDone });
  }
  if (stop.answer) steps.push({ id: 'answer', todo: 'Answer the question', done: 'Answered', isDone: false });
  return steps.length > 1 ? steps : [];
}

// What differs between a hunt's copy of a Workshop puzzle and the Workshop's puzzle now, by setting,
// so "Update from the Workshop" can say what it would change (or that nothing would). A picture is
// compared by its contents: the hunt keeps its own copy of the file, at another address.
import { useEffect, useState } from 'react';
import type { MadePuzzle } from '../shared/puzzles';

/** Settings by what organisers call them; anything not here is shown by its own name. */
const NAMES: Record<string, string> = {
  name: 'name', picture: 'picture', rows: 'pieces', cols: 'pieces', widthMm: 'size', heightMm: 'size', sizeMm: 'size',
  answerOnPicture: 'answer across the picture', guideLines: 'piece lines', seed: 'layout', face: 'what’s on the square',
  materials: 'card or paper', clue: 'message card heading', decoys: 'decoy words', diameterMm: 'rod size', object: 'rod', stripMm: 'strip width',
  strips: 'strips', cardMm: 'card thickness', hideOrientation: 'hidden orientation', shareGrids: 'shared grids', kits: 'kits', riddles: 'riddles',
  answer: 'sample word', cutBy: 'how it’s cut',
};
/** Not the puzzle's design: where it's played, and its tie to the Workshop. */
const IGNORED = new Set(['id', 'stopId', 'libraryId', 'libraryAt', 'teamAnswers', 'playedBy']);
/** Changes that make anything already printed or cut out of date. */
const COSMETIC = new Set(['name', 'card or paper', 'sample word']);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The settings that differ, by name (the picture by address only: see usePuzzleDifferences). */
export function settingDifferences(here: MadePuzzle, there: MadePuzzle): string[] {
  const a = here as unknown as Record<string, unknown>;
  const b = there as unknown as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !IGNORED.has(k) && !same(a[k], b[k]));
  return [...new Set(keys.map((k) => NAMES[k] ?? k))];
}

/** Whether these differences mean printing (or cutting) again. */
export const needsReprint = (names: string[]) => names.some((n) => !COSMETIC.has(n));

const digests = new Map<string, Promise<string>>();
/** A picture's contents, as a digest (remembered for the session). */
function digest(url: string): Promise<string> {
  if (!digests.has(url)) {
    digests.set(url, fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => crypto.subtle.digest('SHA-256', buf))
      .then((h) => [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''))
      .catch((e) => { digests.delete(url); throw e; }));
  }
  return digests.get(url)!;
}

async function samePicture(a?: string, b?: string): Promise<boolean> {
  if (a === b) return true;
  if (!a || !b) return false;
  try {
    return (await digest(a)) === (await digest(b));
  } catch {
    return false; // can't read one: say it differs, so nothing is changed unseen
  }
}

/** What differs between a hunt's copy and the Workshop's puzzle: null while the pictures are compared. */
export function usePuzzleDifferences(here: MadePuzzle, there: MadePuzzle | undefined): string[] | null {
  const [result, setResult] = useState<string[] | null>(null);
  const key = there ? JSON.stringify([here, there]) : '';
  useEffect(() => {
    if (!there) { setResult([]); return; }
    let stop = false;
    setResult(null);
    const names = settingDifferences(here, there);
    if (!names.includes('picture')) { setResult(names); return; }
    const pic = (p: MadePuzzle) => ('picture' in p ? p.picture : undefined);
    void samePicture(pic(here), pic(there)).then((ok) => { if (!stop) setResult(ok ? names.filter((n) => n !== 'picture') : names); });
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result;
}

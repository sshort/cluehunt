// Example hunts the server offers organisers to start a game from: the hunt
// files in hunts/ (copied into the API image). Read once and kept; they're the
// same files the CLI's `import` takes.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { challengeName } from '../src/shared/challenges';
import { blankHunt } from '../src/shared/games';
import { parseHuntFile } from '../src/shared/io';

export interface Example {
  name: string; // the file name without .hunt.json
  title: string;
  venue: string;
  stops: number;
  puzzles: string[]; // the link mini-games it uses
}

const cache = new Map<string, Promise<Map<string, { info: Example; text: string }>>>();

function load(dir: string) {
  let p = cache.get(dir);
  if (!p) {
    p = (async () => {
      const out = new Map<string, { info: Example; text: string }>();
      let files: string[] = [];
      try {
        files = (await readdir(dir)).filter((f) => /^[a-z0-9-]+\.hunt\.json$/.test(f)).sort();
      } catch {
        return out; // no examples here
      }
      for (const f of files) {
        const text = await readFile(join(dir, f), 'utf8');
        const r = parseHuntFile(text, blankHunt(''));
        if (!r.ok) continue;
        const name = f.replace(/\.hunt\.json$/, '');
        const puzzles = [...new Set(r.hunt.stops.flatMap((s) => (s.challenge ? [challengeName(s.challenge.kind)] : [])))];
        out.set(name, { info: { name, title: r.hunt.title, venue: r.hunt.venue, stops: r.hunt.stops.length, puzzles }, text });
      }
      return out;
    })();
    cache.set(dir, p);
  }
  return p;
}

export async function listExamples(dir: string): Promise<Example[]> {
  return [...(await load(dir)).values()].map((e) => e.info);
}

/** The example's hunt file text, or null. */
export async function exampleFile(dir: string, name: string): Promise<string | null> {
  return (await load(dir)).get(name)?.text ?? null;
}

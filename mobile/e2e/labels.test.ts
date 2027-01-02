// The phone checks (*.yaml) find things by their words, and take half an hour to say one has changed. This says so at once:
// every word they look for must be somewhere in the app or its test hunts. Where things are on the screen, only they can tell.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = new URL('../..', import.meta.url).pathname;
const files = (p: string): string[] => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => files(join(p, f))) : [p]);
const source = ['mobile/app', 'mobile/src', 'mobile/e2e/server.mts', 'src/shared', 'server/demo.ts', 'test/fixtures/sedgeford.hunt.json']
  .flatMap((p) => files(join(root, p))).filter((f) => /\.(tsx?|mts|json)$/.test(f) && !/\.test\./.test(f))
  .map((f) => readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')).join('\n');
/** The phone's own words, and ones the app puts together (permissions.tsx, standings.ts, xmas.tsx). */
const OTHER = ['Allow', 'OK', 'Allow While Using App', ', tab', 'Camera ready', 'Location ready', '(you),', 'Bell G'];

const flows = readdirSync(join(root, 'mobile/e2e')).filter((f) => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(root, 'mobile/e2e', f), 'utf8').replace(/^\s*#.*$/gm, '');
/** What a flow looks for. */
function wanted(yaml: string): string[] {
  const found = yaml.matchAll(/\b(?:tapOn|longPressOn|assertVisible|assertNotVisible|visible|notVisible|element|text|id): *("(?:[^"\\]|\\.)*"|[^\s{"][^,}\n]*)/g);
  return [...new Set([...found].map(([, v]) => (v[0] === '"' ? JSON.parse(v) as string : v.trim())))];
}
/** The plain words in one of them, without numbers and what the pattern leaves open. */
const words = (pattern: string) => pattern.replace(/\\(.)|\$\{\w+\}|\[[^\]]*\][+*]?|\.\*?/g, (_, plain?: string) => plain ?? '\n').split(/\n|\d+|\bPat\b/).map((s) => s.trim().replace(/:$/, '')).filter((s) => /\p{L}{2}/u.test(s));

describe('the phone checks', () => {
  it.each(flows)('%s looks for words the app has', (f) => {
    const typed = [...read(f).matchAll(/inputText: *(.+)/g)].map((m) => m[1].trim());
    const known = (s: string) => source.includes(s) || typed.includes(s) || OTHER.includes(s);
    const has = (pattern: string) => pattern.split('|').some((p) => words(p).every(known));
    expect(wanted(read(f)).filter((p) => !has(p))).toEqual([]);
  });

  it('only use flows and scripts that exist', () => {
    const used = flows.flatMap((f) => [...read(f).matchAll(/(?:runFlow|runScript|file): *([\w-]+\.(?:yaml|js))/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((f) => !existsSync(join(root, 'mobile/e2e', f)))).toEqual([]);
  });

  it('would notice a word that has gone', () => {
    expect(wanted('- tapOn: "Hot / Cold.*"\n- extendedWaitUntil: { visible: Next clue, timeout: 5 }')).toEqual(['Hot / Cold.*', 'Next clue']);
    expect(words('Checkpoint ${N} of .*')).toEqual(['Checkpoint', 'of']);
    expect(source).not.toContain('Hot or Chilly');
  });
});

import { describe, expect, it } from 'vitest';
import { maskWords, offensiveName } from './wording';

const un = (s: string) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)));
const F = un('shpx');
const S = un('fuvg');

describe('offensive words', () => {
  it('are starred out of messages, and the rest is kept', () => {
    expect(maskWords(`Where is the ${F}ing barn?`)).toBe('Where is the ******* barn?');
    expect(maskWords(`${S.toUpperCase()}! We’re lost at KIT-01`)).toBe('****! We’re lost at KIT-01');
  });
  it('are seen through the usual disguises', () => {
    for (const x of [`${S[0]}h1t`, `${F[0]}uuuu${F.slice(2)}`, [...F].join(' '), [...F].join('.'), `5h!t`]) expect([x, offensiveName(x)]).toEqual([x, true]);
  });
  it('let real names and ordinary words through', () => {
    for (const x of ['Auntie Pat', 'Dick Short', 'Fanny Cockburn', 'Scunthorpe United', 'Mr Shittu', 'Essex', 'Cassandra', 'The A B C Team', 'Niger', 'Player 80085', 'José', 'Team 5', 'Анна']) expect([x, offensiveName(x)]).toEqual([x, false]);
    for (const x of ['We are by the rape field', 'Is it the shitake log?', 'The ship, the cockerel and the class']) expect(maskWords(x)).toBe(x);
  });
  it('allow in a message what a history clue might need, but not as a name', () => {
    const word = un('anmv');
    expect(maskWords(`Is the answer ${word}?`)).toBe(`Is the answer ${word}?`);
    expect(offensiveName(word)).toBe(true);
  });
});

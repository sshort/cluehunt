import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import licences from './licences.json';

describe('the Licences screen', () => {
  it('lists every library the app is made with: after adding one, run scripts/licences.mjs', () => {
    const listed = new Set(licences.list.map((l) => l.name));
    expect(Object.keys(pkg.dependencies).filter((d) => d !== 'react-dom' && !listed.has(d))).toEqual([]);
    expect(listed.has('MobileNet V3 and MediaPipe Image Embedder')).toBe(true);
  });
  it('has the whole licence for each, and none that would bind the app itself', () => {
    for (const l of licences.list) {
      expect([l.name, licences.texts[l.text].length > 300]).toEqual([l.name, true]);
      expect([l.name, /GPL|MPL|CC-BY-(SA|NC)/.test(l.licence.replace(/\(.* OR .*\)/, ''))]).toEqual([l.name, false]);
    }
  });
});

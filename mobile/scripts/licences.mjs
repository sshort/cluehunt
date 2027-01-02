// Makes src/licences.json: the open source software in the app, with each licence in full, for its Licences screen.
// Run again after adding or updating a library (a test says when one's missing): node scripts/licences.mjs, in mobile/.
// What's listed is what's really inside: the packages the two phones' bundles are made from, and the ones with phone code of their own.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const at = (...p) => join(root, 'node_modules', ...p);
const names = new Set(Object.keys(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies));
names.delete('react-dom'); // only so the packages agree: it isn't in the app

for (const d of readdirSync(at())) for (const n of d.startsWith('@') ? readdirSync(at(d)).map((x) => `${d}/${x}`) : [d]) {
  if (['ios', 'android'].some((p) => existsSync(at(n, p))) && /^(expo|@expo\/|react-native)/.test(n)) names.add(n);
}
const file = join(root, "src/licences.json");
if (!existsSync(file)) writeFileSync(file, JSON.stringify({ list: [], texts: [] })); // the screen needs one before it can be built
const out = mkdtempSync(join(tmpdir(), 'licences-'));
try {
  for (const platform of ['ios', 'android']) execFileSync('npx', ['expo', 'export', '--platform', platform, '--source-maps', '--output-dir', join(out, platform)], { cwd: root, stdio: 'ignore' });
  for (const f of readdirSync(out, { recursive: true }).filter((x) => x.endsWith('.map'))) {
    for (const s of JSON.parse(readFileSync(join(out, f), 'utf8')).sources) {
      const m = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(s);
      if (m) names.add(m[1]);
    }
  }
} finally { rmSync(out, { recursive: true }); }

const APACHE = readFileSync(at('typescript', 'LICENSE.txt'), 'utf8');
if (!/Apache License/.test(APACHE)) throw new Error('No copy of the Apache licence to use');
const MIT = (who) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const texts = [];
const textOf = (t) => { const s = t.replace(/\r/g, '').trim(); const i = texts.indexOf(s); return i >= 0 ? i : texts.push(s) - 1; };
const list = [];
const problems = [];
for (const name of [...names].sort()) {
  if (!existsSync(at(name, 'package.json'))) continue; // a path inside another package
  const p = JSON.parse(readFileSync(at(name, 'package.json'), 'utf8'));
  const licence = typeof p.license === 'string' ? p.license : p.license?.type ?? p.licenses?.[0]?.type;
  const own = readdirSync(at(name)).find((f) => /^licen[cs]e/i.test(f));
  const author = typeof p.author === 'string' ? p.author.replace(/\s*[<(].*/, '') : p.author?.name;
  const text = own ? readFileSync(at(name, own), 'utf8') : licence === 'MIT' ? MIT(author || (/^(@?expo)/.test(name) ? '2015-present 650 Industries, Inc. (aka Expo)' : `${name} contributors`)) : licence === 'Apache-2.0' ? APACHE : null;
  if (!licence || !text) { problems.push(`${name}: ${licence}`); continue; }
  list.push({ name, version: p.version, licence, text: textOf(text) });
}
if (problems.length) throw new Error(`Look these up by hand: ${problems.join(', ')}`);
// Phone libraries those packages bring in when the app is compiled, and the recognition model.
const apache = textOf(APACHE);
for (const [name, note] of [
  ['MobileNet V3 and MediaPipe Image Embedder', 'Google: recognises photos and places'], ['TensorFlow Lite and LiteRT', 'The TensorFlow Authors: runs the recognition model'],
  ['AndroidX, CameraX and Media3', 'The Android Open Source Project (Android)'], ['Kotlin and kotlinx.coroutines', 'JetBrains (Android)'],
  ['OkHttp and Okio', 'Square (Android)'], ['ZXingObjC', 'ZXing authors (iPhone)'],
]) list.push({ name, note, licence: 'Apache-2.0', text: apache });
for (const [name, note] of [['Hermes', 'Meta Platforms, Inc. and affiliates'], ['Yoga', 'Meta Platforms, Inc. and affiliates'], ['Fresco', 'Meta Platforms, Inc. and affiliates (Android)']]) list.push({ name, note, licence: 'MIT', text: textOf(MIT('Meta Platforms, Inc. and affiliates')) });
list.sort((a, b) => a.name.replace(/^@/, '').localeCompare(b.name.replace(/^@/, '')));
writeFileSync(file, `${JSON.stringify({ list, texts }, null, 1)}\n`);
console.log(`${list.length} listed, ${texts.length} licence texts: ${[...new Set(list.map((l) => l.licence))].join(', ')}`);

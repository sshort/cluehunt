// Keeps offensive words out of what other people are shown: names players pick, and messages they send.
// A short list on purpose. Real names and ordinary words that happen to contain one (Scunthorpe, Dick) must get through,
// so most only count as a whole word, and the Games Master can remove anyone this misses.
// Kept in rot13, so nobody reading the code has them in their face.
const unrot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).split(' ');
/** Also caught at the start of a longer word. */
const STARTS = unrot('shpx zbgureshpx phag avttre avttn snttbg jnaxre pbpxfhpx nefrubyr nffubyr qvpxurnq genaal oryyraq');
const WHOLE = new Set(unrot('fuvg fuvgf fuvggl fuvgr ohyyfuvg jnax gjng gjngf ovgpu ovgpurf fyhg fyhgf juber juberf cnxv cnxvf xvxr xvxrf fcnfgvp fcnm ergneq ergneqf ergneqrq onfgneq onfgneqf cevpx cevpxf encvfg cnrqb cnrqbf crqb crqbf cnrqbcuvyr crqbcuvyr pbba pbbaf tbbx tbbxf obyybpxf'));
/** Fine in a message (it may be the answer to a clue), but not as somebody's name. */
const NOT_A_NAME = new Set(unrot('uvgyre anmv anmvf cravf intvan cbea cbeab frk frkl encr nahf qvyqb gvgf obbof nefr nff'));

const LOOKS_LIKE: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

function bad(word: string, name: boolean): boolean {
  if (!/\p{L}/u.test(word)) return false; // only digits
  const plain = word.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[013457@$!]/g, (c) => LOOKS_LIKE[c]);
  // A letter held down ("shiiiit") is no disguise.
  return [plain, plain.replace(/(.)\1{2,}/g, '$1$1'), plain.replace(/(.)\1{2,}/g, '$1')]
    .some((t) => WHOLE.has(t) || STARTS.some((s) => t.startsWith(s)) || (name && NOT_A_NAME.has(t)));
}

const WORD = /[\p{L}\p{N}@$]+(?:!+[\p{L}\p{N}@$]+)*/gu;
/** Letters set apart: "f u c k", "f.u.c.k". */
const SPACED = /(?<![\p{L}\p{N}])\p{L}(?:[\s.\-_*]+\p{L}(?![\p{L}\p{N}])){2,}/gu;
const stars = (s: string) => '*'.repeat([...s].length);

/** The text with offensive words starred out. Everything else, and its length, stays. */
export function maskWords(text: string, name = false): string {
  return text.replace(SPACED, (s) => (bad(s.replace(/[^\p{L}]/gu, ''), name) ? stars(s) : s)).replace(WORD, (s) => (bad(s, name) ? stars(s) : s));
}

/** Not a name to show other players. */
export const offensiveName = (name: string): boolean => maskWords(name, true) !== name;

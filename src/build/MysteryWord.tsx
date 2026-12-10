// Builder → Mystery word: a word whose letters some checkpoints give, one each,
// the rest none; a later checkpoint asks for the word they make, which becomes its answer.
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { dealLetters, letterStops, letterTally, MYSTERY_LIMITS, mysteryLetters, mysteryTitle, mysteryWordProblem, spreadStops, syncMysteryWord, unscrambleStops, wordOpensFinale } from '../shared/mysteryWord';
import { rotates } from '../shared/routes';
import { saveDraft, useDB } from '../shared/store';
import type { Hunt } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

function useDraftMystery() {
  const hunt = useDB().draft;
  const set = (fn: (h: Hunt) => void) => {
    const next = structuredClone(hunt);
    fn(next);
    saveDraft(syncMysteryWord(next));
  };
  return { hunt, set };
}

export function MysteryWordCard() {
  const { hunt, set } = useDraftMystery();
  const O = useOrgLinks();
  const m = hunt.mysteryWord;
  if (!m) {
    const asks = unscrambleStops(hunt);
    return (
      <div className="card r12 row wrap" style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' }}>
        <button className="ghost" disabled={!asks.length} title={asks.some((s) => !s.answer) ? undefined : 'The checkpoint that asks for the word gets it as its answer, replacing its question: pick which on the card'} onClick={() => set((h) => { h.mysteryWord = { word: '', stopId: ([...asks].reverse().find((s) => !s.answer) ?? asks.at(-1)!).id }; })}>+ Mystery word</button>
        <span className="small muted" style={{ flex: '1 1 400px', lineHeight: 1.45 }}>
          {rotates(hunt) ? 'Not with rotated routes (Settings → Routes): teams would reach the checkpoint that asks for the word before finding every letter.'
            : <>Some checkpoints give a letter each (the rest give none), in no useful order; a later checkpoint, or the finale’s letter cryptex, asks players to unscramble them. Works alongside cryptex digits.</>}
        </span>
      </div>
    );
  }
  const word = mysteryLetters(m.word);
  const pool = letterStops(hunt);
  const given = hunt.stops.filter((s) => s.letter);
  const { missing, extra } = letterTally(hunt);
  const problem = mysteryWordProblem(hunt);
  const index = (id: string) => hunt.stops.findIndex((s) => s.id === id);
  const deal = (ids: string[]) => set((h) => dealLetters(h, ids));
  return (
    <section className="card r16 col" style={{ gap: 14, padding: 20 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <b style={{ fontSize: 16 }}>{mysteryTitle(hunt)}</b>
        <span className="small muted">{m.title?.trim() ? 'Mystery word · ' : ''}{word.length ? `${word.length} letters` : 'no word yet'} · {given.length} checkpoint{given.length === 1 ? '' : 's'} give{given.length === 1 ? 's' : ''} a letter</span>
        <span className="grow" />
        <button className="mini" style={{ color: 'var(--error)' }} onClick={() => confirm('Remove the mystery word? Every checkpoint’s letter is cleared; the checkpoint that asked for it keeps its answer.') && set((h) => { delete h.mysteryWord; for (const s of h.stops) delete s.letter; })}>Remove</button>
      </div>
      <div className="row wrap" style={{ gap: '12px 20px' }}>
        <label className="lbl" style={{ flex: '1 1 220px' }}>What players see it called
          <input className="fld sm" value={m.title ?? ''} placeholder="Mystery Word (e.g. Letters from Santa)" onChange={(e) => set((h) => { h.mysteryWord!.title = e.target.value || undefined; })} />
        </label>
        <label className="lbl" style={{ flex: '1 1 200px' }}>The word
          <input className="fld sm" value={m.word} placeholder="e.g. REINDEER" maxLength={MYSTERY_LIMITS.max + 4} style={{ textTransform: 'uppercase', letterSpacing: '.08em' }} onChange={(e) => set((h) => { h.mysteryWord!.word = e.target.value; })} />
        </label>
        <label className="lbl" style={{ flex: '1 1 260px' }}>Asked for at
          <select className="fld sm" value={m.stopId} onChange={(e) => {
            const to = hunt.stops.find((s) => s.id === e.target.value);
            if (to?.answer?.value && !(word && mysteryLetters(to.answer.value) === word) && !confirm(`${to.name} already asks “${to.answer.prompt}” (answer: ${to.answer.value}). Replace that with the mystery word?`)) return;
            set((h) => {
            // The checkpoint that asked before stops asking (it keeps any other answer).
            const was = h.stops.find((s) => s.id === h.mysteryWord!.stopId);
            if (word && was?.answer && mysteryLetters(was.answer.value) === word) delete was.answer;
            h.mysteryWord!.stopId = e.target.value;
          });
          }}>
            {unscrambleStops(hunt).map((s) => <option key={s.id} value={s.id}>{E.stopLabel(hunt, index(s.id))}. {s.name}</option>)}
          </select>
        </label>
      </div>
      {wordOpensFinale(hunt) && <span className="small">The finale’s {hunt.stops.find((s) => s.id === m.stopId)?.lock?.kind ?? 'cryptex'} has letter wheels: players set it to this word. Set the wheels on the finale’s At the checkpoint tab.</span>}
      <span className="small muted">Letters only ({MYSTERY_LIMITS.min}–{MYSTERY_LIMITS.max}). Players collect a letter at each checkpoint that gives one, see them on their clue screen in the order found, and {wordOpensFinale(hunt) ? 'set the cryptex to the word' : 'type the word at the checkpoint that asks for it: it becomes that checkpoint’s answer'}. Repeated letters (the two Es in REINDEER) need a checkpoint each.</span>

      {word.length >= MYSTERY_LIMITS.min && <>
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <button className="mini" disabled={pool.length < word.length} onClick={() => deal(spreadStops(hunt, word.length))}>Deal across {word.length} random checkpoints</button>
          {given.length === word.length && <button className="mini" onClick={() => deal(given.map((s) => s.id))}>Shuffle the letters between them</button>}
          {given.length > 0 && <button className="mini" onClick={() => set((h) => { for (const s of h.stops) delete s.letter; })}>Clear the letters</button>}
          {pool.length < word.length && <span className="small" style={{ color: 'var(--brass-text)' }}>Only {pool.length} checkpoint{pool.length === 1 ? ' comes' : 's come'} before it: ask for the word later, or use a shorter word.</span>}
        </div>
        <div className="scroll-x"><table>
          <thead><tr><th>#</th><th>Checkpoint</th><th>Letter it gives (blank: none)</th></tr></thead>
          <tbody>{pool.map((s) => (
            <tr key={s.id}>
              <td>{E.stopLabel(hunt, index(s.id))}</td>
              <td><Link to={O.build()} style={{ textDecoration: 'none' }}>{s.name}</Link></td>
              <td><input className="fld sm" aria-label={`Letter at ${s.name}`} value={s.letter ?? ''} maxLength={1} placeholder="—" style={{ width: 56, textTransform: 'uppercase', textAlign: 'center' }}
                onChange={(e) => set((h) => { const x = h.stops.find((y) => y.id === s.id)!; const v = mysteryLetters(e.target.value).slice(-1); if (v) x.letter = v; else delete x.letter; })} /></td>
            </tr>
          ))}</tbody>
        </table></div>
        <span className="small" style={{ color: missing.length || extra.length ? 'var(--brass-text)' : 'var(--green-hover)' }}>
          {!missing.length && !extra.length ? `✓ The ${word.length} letters make ${word}.` : <>{missing.length ? `Still to give: ${missing.join(', ')}. ` : ''}{extra.length ? `Not in the word: ${extra.join(', ')}.` : ''}</>}
        </span>
      </>}
      {problem && word.length >= MYSTERY_LIMITS.min && <div className="note small" role="status"><span><b>Not ready:</b> {problem.replace(/^[^:]+: /, '')}</span></div>}
    </section>
  );
}

/** The Builder's Mystery word tab. Nothing to print: it all happens on players' phones. */
export function MysteryWordSection() {
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto', gap: 16 }}>
      <h1 className="display">Mystery word</h1>
      <p className="muted" style={{ lineHeight: 1.5 }}>A word players collect one letter at a time: some checkpoints give a letter, and a later checkpoint (or a finale cryptex with letter wheels) asks for the word. There’s nothing to print or cut; the letters appear on players’ phones.</p>
      <MysteryWordCard />
    </div>
  );
}

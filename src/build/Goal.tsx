// Builder → Goal: how the game ends, in one place. Teams finish at the last checkpoint, or open a
// lock there (on the phone, or a real cryptex or padlock) with digits or a word collected along the
// way; and, optionally, a mystery word asked for at an ordinary checkpoint.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { goalProblems, goalSummary, huntGoal } from '../shared/goal';
import { mysteryTitle, syncMysteryWord, unscrambleStops } from '../shared/mysteryWord';
import { saveDraft, useDB } from '../shared/store';
import type { Hunt, Stop } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { MysteryWordCard } from './MysteryWord';

type Ending = 'finish' | 'digits' | 'word';

function useGoalDraft() {
  const hunt = useDB().draft;
  const set = (fn: (h: Hunt) => void) => {
    const next = structuredClone(hunt);
    fn(next);
    saveDraft(syncMysteryWord(next));
  };
  return { hunt, set };
}

const wordName = (hunt: Hunt) => (hunt.mysteryWord?.title?.trim() ? `the ${mysteryTitle(hunt)} word` : 'the mystery word');

const radio = (name: string, checked: boolean, onChange: () => void, label: ReactNode, about?: string) => (
  <label className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
    <input type="radio" name={name} checked={checked} onChange={onChange} style={{ marginTop: 3 }} />
    <span className="col" style={{ gap: 1 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>{about && <span className="small muted">{about}</span>}</span>
  </label>
);

/** The Builder's Goal tab. */
export function GoalSection() {
  const { hunt, set } = useGoalDraft();
  const f = featuresOf(hunt);
  const g = huntGoal(hunt);
  const last = hunt.stops.at(-1);
  const fin = g.kind === 'lock' ? hunt.stops[g.finale.index] : undefined;
  const ending: Ending = !f.cryptex ? 'finish' : last?.opensWith === 'word' ? 'word' : 'digits';
  const problems = goalProblems(hunt);

  const choose = (next: Ending) => {
    if (next === ending) return;
    const m = hunt.mysteryWord;
    const elsewhere = next === 'word' && m && last && m.stopId !== last.id ? hunt.stops.find((s) => s.id === m.stopId) : undefined;
    if (elsewhere && !confirm(`${mysteryTitle(hunt)} is asked for at ${elsewhere.name}. Ask for it on the lock’s letter wheels at the end instead? ${elsewhere.name} keeps its current answer; change it on its At the checkpoint tab.`)) return;
    set((h) => {
      h.features = { ...featuresOf(h), cryptex: next !== 'finish' };
      const end = h.stops.at(-1);
      if (!end) return;
      if (next === 'word') {
        end.opensWith = 'word';
        h.mysteryWord = { ...(h.mysteryWord ?? { word: '' }), stopId: end.id };
      } else if (end.opensWith === 'word') {
        delete end.opensWith;
        // The word was asked for on the wheels: ask for it at the last checkpoint that can instead.
        if (h.mysteryWord?.stopId === end.id) {
          // A word never filled in goes with the wheels; one in use moves to the last checkpoint that can ask for it.
          const ask = unscrambleStops(h).filter((s) => s.id !== end.id).at(-1);
          if (!h.mysteryWord.word.trim() && !h.stops.some((s) => s.letter)) delete h.mysteryWord;
          else if (ask) h.mysteryWord.stopId = ask.id;
          else delete h.mysteryWord;
        }
      }
    });
  };

  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto', gap: 16 }}>
      <h1 className="display">Goal</h1>
      <p className="muted" style={{ lineHeight: 1.5, margin: 0 }}>How the game ends: what teams do at the end, and what they collect on the way to get there.</p>

      <section className="card r16 col" aria-label="The goal at a glance" style={{ gap: 6, padding: '14px 18px' }}>
        <div className="small" style={{ lineHeight: 1.5 }}>{goalSummary(hunt).join(' ')}</div>
        {problems.length
          ? <ul className="small err" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.45 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          : <span className="small" style={{ color: 'var(--green-hover)', fontWeight: 600 }}>✓ Adds up</span>}
      </section>

      <section className="card r16 col" aria-label="How the game ends" style={{ gap: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>How the game ends</h2>
        <div className="col" role="radiogroup" aria-label="How the game ends" style={{ gap: 10 }}>
          {radio('ending', ending === 'finish', () => choose('finish'), 'Teams finish at the last checkpoint', `No lock: a team has finished when they complete ${last ? `${last.name}` : 'the last checkpoint'}.`)}
          {radio('ending', ending === 'digits', () => choose('digits'), 'Teams open a lock with digits', 'Checkpoints give a digit each; the lock at the end opens with them in checkpoint order.')}
          {radio('ending', ending === 'word', () => choose('word'), 'Teams open a lock with a word', `Checkpoints give a letter each; teams unscramble them into ${wordName(hunt)} and set the lock’s letter wheels to it.`)}
        </div>
        {ending !== 'digits' && hunt.stops.some((s) => s.digit !== undefined) && (
          <div className="note small" role="status" style={{ alignItems: 'center' }}>
            <span className="grow">{hunt.stops.filter((s) => s.digit !== undefined).length} checkpoints still give a digit, which {ending === 'word' ? 'letter wheels don’t use' : 'nothing uses without a lock'}.</span>
            <button className="mini" onClick={() => set((h) => { for (const s of h.stops) delete s.digit; })}>Clear the digits</button>
          </div>
        )}
        {f.cryptex && last && last.type !== 'Lockbox' && (
          <div className="note small" role="status" style={{ alignItems: 'center' }}>
            <span className="grow">The last checkpoint, {last.name}, isn’t the lock yet, so there’s nothing to open at the end.</span>
            <button className="mini" onClick={() => set((h) => { h.stops[h.stops.length - 1].type = 'Lockbox'; })}>Make it the lock</button>
          </div>
        )}
      </section>

      {fin && <LockCard hunt={hunt} fin={fin} set={set} />}
      {ending === 'digits' && <DigitsCard hunt={hunt} set={set} />}
      {ending === 'word' && <h2 style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>The word</h2>}
      {ending !== 'word' && <div className="col" style={{ gap: 2, marginTop: 4 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>A word along the way <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></h2>
        <span className="small muted">A mystery word asked for at one of the checkpoints, as well as {ending === 'finish' ? 'finishing at the end' : 'the digits'}.</span>
      </div>}
      <MysteryWordCard />
    </div>
  );
}

/** The lock at the end: on the phone, or a real cryptex or padlock (and how a team's finish is recorded). */
function LockCard({ hunt, fin, set }: { hunt: Hunt; fin: Stop; set: (fn: (h: Hunt) => void) => void }) {
  const O = useOrgLinks();
  const edit = (fn: (s: Stop) => void) => set((h) => fn(h.stops.find((s) => s.id === fin.id)!));
  const lock = fin.lock;
  const combo = E.combination(hunt);
  const letters = fin.opensWith === 'word';
  const name = lock?.kind === 'padlock' ? 'padlock' : 'cryptex';
  const setFinish = (finish: 'code' | 'word' | 'host') => edit((s) => {
    s.lock = { ...(s.lock ?? { kind: 'cryptex' }), finish };
    if (finish === 'word') s.answer = s.answer ?? { value: '', match: 'list', prompt: 'The word inside' };
    else s.answer = undefined; // only a word finish uses an answer at the finale
  });
  const small = (n: string, checked: boolean, onChange: () => void, label: string) => (
    <label className="row small" style={{ gap: 6 }}><input type="radio" name={n} checked={checked} onChange={onChange} />{label}</label>
  );
  return (
    <section className="card r16 col" aria-label="The lock" style={{ gap: 10, padding: 20 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>The lock</h2>
        <span className="small muted">at checkpoint {hunt.stops.indexOf(fin) + 1}, <Link to={O.build()}>{fin.name}</Link></span>
      </div>
      <div className="row wrap" role="radiogroup" aria-label="The lock" style={{ gap: '6px 16px' }}>
        {small('lock', !lock, () => edit((s) => { s.lock = undefined; s.answer = undefined; }), 'On the phone')}
        {small('lock', lock?.kind === 'cryptex', () => edit((s) => { s.lock = { finish: 'code', ...s.lock, kind: 'cryptex' }; }), 'A real cryptex')}
        {small('lock', lock?.kind === 'padlock', () => edit((s) => { s.lock = { finish: 'code', ...s.lock, kind: 'padlock' }; }), 'A real combination padlock')}
      </div>
      {letters && lock?.kind === 'padlock' && <span className="err small">A combination padlock has number wheels: use a letter cryptex for a word, or open it with digits.</span>}
      {!lock && combo && <span className="small">The cryptex on the phone opens with <b style={{ letterSpacing: '.08em' }}>{combo}</b>.</span>}
      {lock && <>
        <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
          <span style={{ background: 'var(--sand)', borderRadius: 10, padding: '6px 12px', fontSize: 14 }}>Set your {name} to <b style={{ letterSpacing: '.08em' }}>{combo || (letters ? '(no word yet)' : '(no digits yet)')}</b></span>
          <label className="row small" style={{ gap: 6, textTransform: 'none' }}>{letters ? 'Letter' : 'Number'} wheels on it
            <input className="fld sm" type="number" min={2} max={10} style={{ width: 70 }} value={lock.wheels ?? ''} placeholder="4"
              onChange={(e) => { const n = parseInt(e.target.value, 10); edit((s) => { if (s.lock) { if (n >= 2 && n <= 10) s.lock.wheels = n; else delete s.lock.wheels; } }); }} />
          </label>
        </div>
        <span className="small" style={{ fontWeight: 600 }}>How a team’s finish is recorded</span>
        <div className="col" role="radiogroup" aria-label="How a team’s finish is recorded" style={{ gap: 6 }}>
          {small('finish', lock.finish === 'code', () => setFinish('code'), 'They enter the same code on the phone')}
          {small('finish', lock.finish === 'word', () => setFinish('word'), `They type a word they find inside the ${name === 'padlock' ? 'box' : 'cryptex'}`)}
          {small('finish', lock.finish === 'host', () => setFinish('host'), 'The host marks them finished (Games Master → Finished)')}
        </div>
        <label className="row small" style={{ gap: 6, fontWeight: 600 }}>
          <input type="checkbox" checked={!!lock.second} onChange={(e) => edit((s) => { if (!s.lock) return; if (e.target.checked) s.lock.second = { code: '' }; else delete s.lock.second; })} />
          A second lock on the box, for the teams that arrive later
        </label>
        {lock.second && (
          <label className="lbl">Combination lock code
            <input className="fld sm" style={{ width: 160, letterSpacing: '.12em' }} value={lock.second.code} placeholder="e.g. 12-34-56"
              onChange={(e) => { const v = E.cleanSecondLockCode(e.target.value); edit((s) => { if (s.lock?.second) s.lock.second.code = v; }); }} />
            <span className="small muted">The first team to reach {fin.name} gets the {name}. Every team after it gets this code on the phone once it enters {letters ? 'the word' : 'the code'}, for a combination lock on the same box. A safe-style dial: its numbers with dashes between, like 12-34-56. A padlock: just its digits, like 347. The Games Master can swap a team’s lock.</span>
          </label>
        )}
        {lock.finish === 'word' && (
          <label className="lbl">The word inside
            <input className="fld sm" value={fin.answer?.value ?? ''} placeholder="e.g. TREASURE" onChange={(e) => edit((s) => { s.answer = { value: e.target.value, match: 'list', prompt: 'The word inside' }; })} />
            <span className="small muted">Write it on a card inside. Spelling variants: separate them with commas. Case doesn’t matter.</span>
          </label>
        )}
      </>}
    </section>
  );
}

/** Which checkpoints give a digit, and the combination they make. */
function DigitsCard({ hunt, set }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void }) {
  const O = useOrgLinks();
  const fi = E.finaleIndex(hunt);
  const pool = hunt.stops.map((s, i) => ({ s, i })).filter(({ i }) => i !== fi);
  const combo = E.combination(hunt);
  const rotated = !!hunt.order;
  return (
    <section className="card r16 col" aria-label="The digits" style={{ gap: 10, padding: 20 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>The digits</h2>
        <span className="small muted">{combo ? <>The code is <b style={{ letterSpacing: '.08em' }}>{combo}</b></> : 'No digits yet'}{rotated ? ' (in the hunt’s list order, whichever order a team finds them in)' : ', in checkpoint order'}.</span>
        <span className="grow" />
        {pool.some(({ s }) => s.digit !== undefined) && <button className="mini" onClick={() => set((h) => { for (const s of h.stops) delete s.digit; })}>Clear the digits</button>}
      </div>
      <div className="scroll-x"><table>
        <thead><tr><th>#</th><th>Checkpoint</th><th>Digit it gives (blank: none)</th></tr></thead>
        <tbody>{pool.map(({ s, i }) => (
          <tr key={s.id}>
            <td>{E.stopLabel(hunt, i)}</td>
            <td><Link to={O.build()} style={{ textDecoration: 'none' }}>{s.name}</Link></td>
            <td><input className="fld sm" aria-label={`Digit at ${s.name}`} inputMode="numeric" value={s.digit ?? ''} maxLength={1} placeholder="—" style={{ width: 56, textAlign: 'center' }}
              onChange={(e) => set((h) => { const x = h.stops.find((y) => y.id === s.id)!; const v = e.target.value.replace(/\D/g, '').slice(-1); if (v) x.digit = +v; else delete x.digit; })} /></td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

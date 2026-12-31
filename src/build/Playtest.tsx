// Preview (once called Playtest): runs the real engine against the draft, in memory only.
import { acceptedText } from '../shared/seal';
import { OrgNav } from '../components/OrgNav';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconAR, IconNfc, IconPerson, IconScan } from '../components/Icons';
import { challengeName, solve as solveProof } from '../shared/challenges';
import * as E from '../shared/engine';
import { saveDraft, useDB } from '../shared/store';
import type { HuntEvent, Team } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

const TEAM: Team = { id: 'playtest', name: 'Preview', code: 'PLAY', wave: 1, session: 'test' };
const NOTE_CHIPS = ['Clue unclear', 'Two possible answers', 'Too easy', 'Too hard', 'Hint gives too much', 'Handoff confusing'];

export function Playtest() {
  const O = useOrgLinks();
  const db = useDB();
  const hunt = db.draft;
  const [start, setStart] = useState(() => Date.now());
  const [events, setEvents] = useState<HuntEvent[]>([]);
  const [answer, setAnswer] = useState('');
  const [log, setLog] = useState<{ ok: boolean; text: string } | null>(null);
  const [chips, setChips] = useState<string[]>([]);
  const [noteText, setNoteText] = useState('');
  const [view, setView] = useState<number | null>(null); // viewing a stop other than current

  const session = useMemo(() => E.sessionState([{ id: 'w', t: start, kind: 'wave', session: 'test', data: { n: 1 } }, ...events], 'test'), [events, start]);
  const st = E.deriveTeam(hunt, TEAM, events, session);
  const cursor = view ?? Math.min(st.index, hunt.stops.length - 1);
  const cur = hunt.stops[cursor];
  const isCurrent = cursor === st.index;
  const isFinale = cursor === E.finaleIndex(hunt);

  const push = (evs: E.NewEvent[]) => {
    let t = Date.now();
    setEvents((prev) => [...prev, ...evs.map((e) => ({ ...e, id: `pt${t}${Math.random()}`, t: t++, session: 'test' as const }))]);
  };
  const restart = () => {
    setEvents([]);
    setStart(Date.now());
    setLog(null);
    setView(null);
  };

  const trigger = (how: string) => {
    const r = E.submitCode(hunt, st, session, cur.code, 'pt', null);
    push(r.events);
    setLog({ ok: r.kind === 'found' || r.kind === 'solved' || r.kind === 'challenge', text: `${how}: ${r.kind === 'solved' ? 'checkpoint solved, next clue unlocked.' : r.kind === 'found' ? `found. Player now sees “${cur.answer?.prompt ?? 'Open the cryptex'}”.` : r.kind === 'challenge' ? `the link opens “${cur.challenge!.title}” (${challengeName(cur.challenge!.kind)}). Simulate solving it.` : r.kind}` });
  };
  const challenge = () => {
    const r = E.submitChallenge(hunt, st, session, solveProof(cur.challenge!, cur.code), 'pt', null);
    push(r.events);
    setLog({ ok: r.kind === 'solved' || r.kind === 'cleared', text: `Challenge: ${r.kind === 'solved' ? 'solved, checkpoint done, next clue unlocked.' : r.kind === 'cleared' ? `solved. Player now sees “${cur.answer?.prompt ?? 'Open the cryptex'}”.` : r.kind === 'not-found' ? 'simulate a trigger first.' : r.kind}` });
  };
  const check = () => {
    if (isFinale) {
      const r = E.tryFinale(hunt, st, session, answer.replace(/\D/g, ''), 'pt', null);
      push(r.events);
      setLog({ ok: r.ok, text: r.ok ? 'Cryptex opens. Hunt complete.' : `“${answer}”: ${r.reason}` });
    } else {
      const r = E.submitAnswer(hunt, st, session, answer, 'pt', null);
      push(r.events);
      setLog({ ok: r.kind === 'solved', text: r.kind === 'not-found' ? (cur.answer ? 'Find it first (simulate a trigger).' : 'This checkpoint has no answer; a scan solves it.') : `“${answer}” → ${r.kind}` });
    }
    setAnswer('');
  };
  const useHint = () => {
    const r = E.revealHint(hunt, st, session, 'pt', null);
    push(r.events);
    setLog(r.ok ? { ok: true, text: `Hint ${st.hintsShown + 1}: “${cur.hints[st.hintsShown]}”` } : { ok: false, text: r.reason ?? '' });
  };
  const next = () => {
    if (st.finished) return;
    push([{ kind: st.index === E.finaleIndex(hunt) ? 'finale_open' : 'solved', teamId: TEAM.id, stopId: hunt.stops[st.index].id }]);
    setLog(null);
    setView(null);
  };
  const addNote = () => {
    const text = [...chips, noteText.trim()].filter(Boolean).join(' · ');
    if (!text) return;
    const h = structuredClone(hunt);
    h.stops[cursor].notes.push(text);
    saveDraft(h);
    setChips([]);
    setNoteText('');
  };

  const total = hunt.stops.reduce((a, s) => a + s.estMin, 0);
  const day = E.eventDay(hunt, db.events);
  const [ws, we] = [day.windowStart, day.windowEnd].map((x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; });
  // With no window set, the hunt length (if any) is the budget; else there's nothing to fit.
  const windowMin = day.windowStart && day.windowEnd ? (we - ws + 1440) % 1440 : day.timeLimitMin;
  const fits = !windowMin || total <= windowMin;

  return (
    <div className="desk">
      <OrgNav />
      <header className="desk-header">
        <Link to={O.build()} className="desk-title" title="Back to the Builder">{hunt.title || 'Untitled hunt'}</Link>
        <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.06em', background: 'var(--warn-bg)', color: 'var(--brass-text)', padding: '5px 10px', borderRadius: 999 }}>PREVIEW · NOTHING IS SAVED TO THE LIVE HUNT</span>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <button className="ghost" onClick={restart}>Restart</button>
          <Link to={O.build()} className="primary-sm" style={{ background: 'var(--ink)' }}>Back to editor</Link>
        </div>
      </header>

      <div className="row wrap" style={{ gap: 20, padding: '20px 24px', maxWidth: 1440, margin: '0 auto', alignItems: 'flex-start' }}>
        <section aria-label="Script" className="col" style={{ flex: '1 1 260px', maxWidth: 320 }}>
          <h2 className="display" style={{ fontSize: 22, marginBottom: 4 }}>Script</h2>
          {hunt.stops.map((s, k) => {
            const done = k < st.index;
            const sel = k === cursor;
            return (
              <button key={s.id} onClick={() => setView(k === st.index ? null : k)} className="listbtn" style={{ background: sel ? 'var(--tint)' : '#fff', border: `1.5px solid ${sel ? 'var(--green)' : 'var(--border)'}`, gap: 10 }}>
                <span className={`dot ${done ? 'on' : ''}`}>{done ? '✓' : E.stopLabel(hunt, k)}</span>
                <span className="grow col" style={{ gap: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{s.name}</span>
                  <span className="small muted">{s.type} · est. {s.estMin} min</span>
                </span>
                {s.notes.length > 0 && <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--error)', background: 'var(--error-bg)', borderRadius: 6, padding: '3px 6px' }}>{s.notes.length} note{s.notes.length > 1 ? 's' : ''}</span>}
              </button>
            );
          })}
        </section>

        <main className="col" style={{ flex: '999 1 520px', minWidth: 0, gap: 16 }}>
          <div className="card">
            <div className="spread wrap" style={{ alignItems: 'baseline' }}>
              <h2 style={{ fontSize: 20, fontWeight: 600 }}>{E.stopLabel(hunt, cursor)} · {cur.name}</h2>
              <span className="muted" style={{ fontSize: 13 }}>{cur.location}</span>
            </div>
            <p style={{ fontSize: 15, lineHeight: 1.55, background: 'var(--paper)', borderRadius: 10, padding: 12, whiteSpace: 'pre-line', fontStyle: 'italic' }}>{cur.clue}</p>
            {!isCurrent && <div className="note">{cursor < st.index ? 'Already solved in this run.' : 'Not reached yet in this run.'} <button className="mini" onClick={() => setView(null)}>Back to current checkpoint</button></div>}
            {isCurrent && !st.finished && (
              <>
                <div className="col">
                  <span className="small" style={{ fontWeight: 600, color: 'var(--body)' }}>Pretend the player has… {st.found && <span className="ok"> · found ✓</span>}</span>
                  <div className="row wrap">
                    {(cur.type.includes('QR') || cur.type === 'Hidden cache' || cur.type === 'Lockbox') && <button className="ghost" onClick={() => trigger('Scanned the QR')}><IconScan size={18} />Scanned the QR</button>}
                    {cur.type.includes('NFC') && <button className="ghost" onClick={() => trigger('Tapped the NFC tag')}><IconNfc size={18} />Tapped the NFC tag</button>}
                    {cur.type === 'Photo' && <button className="ghost" onClick={() => trigger('Scanned the photo')}><IconScan size={18} />Scanned the photo</button>}
                    <button className="ghost" onClick={() => trigger('Typed the code')}>Typed {cur.code}</button>
                    {cur.challenge && <button className="ghost" disabled={(!st.found && cur.type !== 'Mini-game') || st.challengeDone} onClick={challenge}>Solved the {challengeName(cur.challenge.kind).toLowerCase()}</button>}
                    {cur.type === 'Live staff' && <button className="ghost" onClick={() => trigger('Been given the password by staff')}><IconPerson size={18} />Been given the password by staff</button>}
                    <button className="ghost" onClick={() => setLog({ ok: false, text: 'AR scenes open on the external WebAR platform (still to be chosen).' })}><IconAR size={18} />Opened the AR scene</button>
                  </div>
                </div>
                <div className="row wrap" style={{ alignItems: 'flex-end' }}>
                  <label className="lbl small" style={{ flex: '1 1 200px' }}>{isFinale ? `Try a combination (correct: ${E.combination(hunt)})` : `Try an answer${cur.answer ? ` (correct: ${acceptedText(cur.answer)})` : ''}`}
                    <input className="fld sm" placeholder="Type what a guest might enter" value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && check()} />
                  </label>
                  <button className="ghost" style={{ height: 42 }} onClick={check}>Check</button>
                  <button className="ghost" style={{ height: 42 }} onClick={useHint} disabled={st.hintsShown >= 3}>Use hint {Math.min(3, st.hintsShown + 1)}</button>
                </div>
                {log && <div className={log.ok ? 'ok' : 'err'} role="status">{log.text}</div>}
              </>
            )}
            {st.finished && <div className="ok">Run complete: {st.score} pts. Restart to go again.</div>}
            <div className="spread wrap" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <span className="muted" style={{ fontSize: 13 }}>Unlocks <b style={{ color: 'var(--brass-text)' }}>{cur.type === 'Lockbox' ? 'the prize' : cur.digit !== undefined ? `digit ${cur.digit}` : 'the next clue'}</b> and hands off to the next checkpoint</span>
              <button className="primary-sm" onClick={next} disabled={st.finished || !isCurrent}>Mark solved, next checkpoint</button>
            </div>
          </div>

          <div className="card">
            <div className="spread" style={{ alignItems: 'baseline' }}><h3 style={{ fontSize: 15, fontWeight: 600 }}>Notes on this checkpoint</h3><span className="small muted">Shown on the checkpoint in the editor</span></div>
            <div className="row wrap" style={{ gap: 6 }}>
              {NOTE_CHIPS.map((c) => <button key={c} className={`chip ${chips.includes(c) ? 'on' : ''}`} aria-pressed={chips.includes(c)} onClick={() => setChips(chips.includes(c) ? chips.filter((x) => x !== c) : [...chips, c])}>{c}</button>)}
            </div>
            <textarea className="fld" rows={2} placeholder="What went wrong, and what should change?" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
            <div className="spread">
              <span className="small muted">{cur.notes.length ? `Saved: ${cur.notes.join(' / ')}` : 'No notes yet'}</span>
              <button className="primary-sm" onClick={addNote} disabled={!chips.length && !noteText.trim()}>Save note</button>
            </div>
          </div>
        </main>

        <aside className="col" style={{ flex: '1 1 280px', maxWidth: 340, gap: 16 }}>
          <section className="card">
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Timing</h3>
            <div className="spread" style={{ fontSize: 14 }}><span>Estimated hunt length</span><b>{total} min</b></div>
            <div className="spread" style={{ fontSize: 14 }}><span>{day.windowStart && day.windowEnd ? 'Hunt window' : 'Hunt length'}</span><b>{day.windowStart && day.windowEnd ? `${day.windowStart}–${day.windowEnd} · ${windowMin} min` : windowMin ? `${windowMin} min` : 'Not set'}</b></div>
            {windowMin ? <>
              <div className="bar" style={{ height: 10 }}><div style={{ width: `${Math.min(100, (total / windowMin) * 100)}%`, background: fits ? 'var(--green)' : 'var(--error)' }} /></div>
              <div className="small" style={{ fontWeight: 600, color: fits ? 'var(--green-hover)' : 'var(--error)' }}>{fits ? `Fits, with ${windowMin - total} min spare for queues` : `${total - windowMin} min over: cut a checkpoint or start earlier`}</div>
            </> : <span className="small muted">The Games Master sets the hunt window and length (Games Master → Event day).</span>}
          </section>
          <section className="card">
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Score so far</h3>
            <div className="col" style={{ gap: 6, fontSize: 13 }}>
              {st.breakdown.length === 0 && <span className="muted">Nothing yet</span>}
              {st.breakdown.slice(-8).map((b, i) => (
                <div key={i} className="spread"><span>{b.label}</span><b style={{ color: b.pts < 0 ? 'var(--error)' : undefined }}>{b.pts > 0 ? '+' : ''}{b.pts}</b></div>
              ))}
            </div>
            <div className="spread" style={{ borderTop: '1px solid var(--line)', paddingTop: 8, fontWeight: 600 }}><span>Total</span><span>{st.score} pts</span></div>
          </section>
          <section className="card" style={{ gap: 8 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Phone preview</h3>
            <div className="col" style={{ border: '6px solid var(--ink)', borderRadius: 22, padding: 14, background: 'var(--bg)', gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--green-hover)' }}>CHECKPOINT {E.stopLabel(hunt, cursor)}</span>
              <b className="display" style={{ fontSize: 17 }}>{isCurrent && st.found ? cur.name : `Clue ${cursor + 1}`}</b>
              <span className="small muted" style={{ whiteSpace: 'pre-line', fontStyle: 'italic' }}>{cur.clue.split('\n').slice(0, 2).join('\n')}…</span>
              <span style={{ height: 30, borderRadius: 7, background: 'var(--green)', color: '#fff', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{isCurrent && st.found && cur.answer ? 'Check' : 'Scan or tap'}</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

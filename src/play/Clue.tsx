import { prepareSight, useSightReadiness } from '../components/sightReady';
import type { Hunt } from '../shared/types';
import { TeamBadge } from '../components/TeamBadge';
import { teamMark } from '../shared/clueSets';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IconBulb, IconScan } from '../components/Icons';
import { missionLine, piecesTitle } from '../shared/goal';
import * as E from '../shared/engine';
import { featuresOf, findItText } from '../shared/features';
import { playerHelpChoices } from '../shared/messages';
import { useSiteMessages } from '../shared/siteMessages';
import { describe, PhaseClosed } from './Scan';
import { fx } from '../shared/feedback';
import { answer, askForHelp, clock, hint, scanCode, teamState, useDB, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { RejoinCode } from './Join';
import { PlayShell } from './PlayShell';
import { clueSteps } from '../shared/clueSteps';
import { Steps } from './Steps';

/** Keep clue text readable while making HTTPS research pages easy to open. */
function ClueText({ text }: { text: string }) {
  return <>{text.split(/(https:\/\/[^\s]+)/g).map((part, i) => part.startsWith('https://')
    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
    : part)}</>;
}

/** The digits found so far, each in its own place in the combination (missing ones blank). */
export function DigitsRow({ have, total, title = 'Lockbox digits' }: { have: (number | undefined)[]; total: number; title?: string }) {
  return (
    <div className="row" aria-label={`${title}: ${have.filter((d) => d !== undefined).length} of ${total}`}>
      <span className="small muted" style={{ marginRight: 4 }}>{title}</span>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`digit ${have[i] !== undefined ? 'got' : 'empty'}`}>{have[i] ?? '?'}</span>
      ))}
    </div>
  );
}

/** The mystery word's letters found so far, in the order found, then a ? for each still to find. */
export function LettersRow({ title, have, total }: { title: string; have: string[]; total: number }) {
  return (
    <div className="row wrap" style={{ gap: 4 }} aria-label={`${title}: ${have.length} of ${total} letters${have.length ? `: ${have.join(' ')}` : ''}`}>
      <span className="small muted" style={{ marginRight: 4 }}>{title}</span>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`digit ${have[i] ? 'got' : 'empty'}`}>{have[i] ?? '?'}</span>
      ))}
    </div>
  );
}

export function Clue() {
  return (
    <PlayShell>
      <ClueBody />
    </PlayShell>
  );
}

function ClueBody() {
  const site = useSiteMessages();
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const now = useNow(1000);
  const { hunt, session, st } = teamState(db, me.team);
  const [input, setInput] = useState('');
  const [code, setCode] = useState('');
  const nav = useNavigate();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpText, setHelpText] = useState('');

  const f = featuresOf(hunt);
  const total = hunt.stops.length;
  const slots = E.digitSlots(hunt);
  const digitTotal = slots.length;
  const letterTotal = hunt.mysteryWord ? hunt.stops.filter(E.hasLetter).length : 0;
  const stop = st.stop;
  const isFinale = st.index === E.finaleIndex(hunt);
  const steps = stop ? clueSteps(hunt, stop, st) : [];
  // Part-way through: the next step leads, and the clue folds away underneath.
  const midway = !st.awaiting && steps.some((s) => s.isDone);
  const mission = missionLine(hunt);
  const phase = st.started && !st.finished ? E.phaseBlock(hunt, stop, clock(me.team) === null ? null : now) : null;
  const blocked = E.blockReason(st, session) ?? phase?.message ?? null;

  // Waiting for the Games Master's check: once they approve, show what the checkpoint gave.
  const wasWaiting = useRef<string | null>(null);
  useEffect(() => {
    if (st.awaiting) wasWaiting.current = st.awaiting.stopId;
    else if (wasWaiting.current) {
      const approved = st.solved.at(-1)?.stopId === wasWaiting.current;
      wasWaiting.current = null;
      if (approved) {
        fx.success();
        nav(L.play('done'));
      }
    }
  }, [st.awaiting, st.solved.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const enterCode = () => {
    const r = scanCode(me, code);
    const d = describe(r);
    if (!d.ok) {
      fx.fail();
      // The riddle's answer typed into the password box: keep it, it goes in next.
      const isAnswer = r.kind === 'unknown' && !!stop?.answer && stop.answer.match !== 'any' && E.checkAnswer(stop.answer, code, hunt.seal?.salt);
      const who = stop?.type === 'Live staff' ? 'the password the staff member whispers' : 'the code from inside';
      setMsg({ ok: false, text: isAnswer ? `That’s the answer, so hold on to it! This box comes first: type ${who}, then the answer box opens.` : r.kind === 'unknown' ? (stop?.type === 'Live staff' ? 'That isn’t the password. Ask the staff member for it, or message the Games Master.' : 'That isn’t it. Check the code inside the cache.') : d.text });
      return;
    }
    setCode('');
    if (r.kind === 'challenge') {
      fx.step();
      nav(L.play('challenge'));
    } else if (r.kind === 'solved') {
      fx.success();
      nav(L.play('done'));
    } else {
      fx.step();
      setMsg(null); // the steps show it's done and what's next
    }
  };

  const check = () => {
    const r = answer(me, input);
    if (r.kind === 'solved') {
      setInput('');
      nav(L.play('done'));
    } else if (r.kind === 'wrong') setMsg({ ok: false, text: hunt.scoring.wrongPenalty ? `Not quite (−${hunt.scoring.wrongPenalty} pts). Try again.` : 'Not quite. Try again.' });
    else setMsg({ ok: false, text: r.reason ?? 'Find the spot first: scan its code or tap its tag.' });
  };

  const costLabel = (i: number) => (hunt.scoring.hintCosts[i] ? `−${hunt.scoring.hintCosts[i]} pts` : 'Free');

  return (
    <div className="phone-body" style={{ gap: 12 }}>
      <div className="spread">
        <div className="col" style={{ gap: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {st.finished ? 'Finished' : `Checkpoint ${E.stopLabel(hunt, st.index)} of ${total}`} · <TeamBadge mark={teamMark(hunt, me.team)} size={16} /> {me.team.name}
          </div>
          <div className="bar" style={{ width: 150, height: 6 }}><div style={{ width: `${(st.index / total) * 100}%` }} /></div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 999, padding: '6px 12px', whiteSpace: 'nowrap' }}>
          {E.fmtDuration(E.elapsedMs(st, now))} · {st.score} pts
        </div>
      </div>
      {f.sight && !st.finished && <SightReady hunt={hunt} />}

      {mission && !st.finished && <div className="small" style={{ fontWeight: 600, lineHeight: 1.4, color: 'var(--brass-text)' }}>{mission}</div>}
      {letterTotal > 0 && <LettersRow title={E.finaleOpensWithWord(hunt) ? piecesTitle(hunt) : E.mysteryTitle(hunt)} have={st.letters.map((l) => l.letter)} total={letterTotal} />}
      {f.cryptex && digitTotal > 0 && <DigitsRow title={piecesTitle(hunt)} have={slots.map(({ s }) => st.digits.find((d) => d.stop.id === s.id)?.digit)} total={digitTotal} />}

      {!st.started ? (
        <section className="card r16">
          <h1 className="display" style={{ fontSize: 24 }}>Almost time</h1>
          <p style={{ lineHeight: 1.5 }}>{E.eventDay(hunt, db.events).waves ? `You’re in wave ${me.team.wave}. The Games Master will start it soon` : 'The Games Master will start the hunt soon'}; your first clue appears here automatically.</p>
        </section>
      ) : st.finished ? (
        <section className="card r16" style={{ background: 'var(--ink)', color: 'var(--bg)', border: 0 }}>
          <div className="eyebrow" style={{ color: 'var(--brass)' }}>{f.cryptex ? 'CRYPTEX OPEN' : 'HUNT COMPLETE'}</div>
          <h1 className="display" style={{ fontSize: 26 }}>You did it!</h1>
          <p style={{ lineHeight: 1.5 }}>{hunt.prize}</p>
          <p className="small" style={{ color: '#C9D0CB' }}>Finished in {E.fmtDuration(E.elapsedMs(st, now))} with {st.score} pts and {st.hintsUsed} hints.</p>
          {f.leaderboard && <Link to={L.play('ranks')} className="btn" style={{ background: 'var(--brass)', color: '#2A1E06' }}>See the leaderboard</Link>}
        </section>
      ) : stop ? (
        <section className="card r16" style={{ gap: 10 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="tag green">{stop.type === 'Sight' ? 'Camera' : stop.type}</span>
            {st.found && <span className="tag">{stop.location}</span>}
            {stop.hotCold.enabled && <span className="tag">Outdoors</span>}
          </div>
          <h1 className="display" style={{ fontSize: 24 }}>{st.found ? stop.name : isFinale ? 'The final clue' : `Clue ${st.index + 1}`}</h1>
          {!st.awaiting && <Steps steps={steps} />}
          {midway ? (
            <details key={stop.id} className="small">
              <summary>Read the clue again</summary>
              <p style={{ fontSize: 15, lineHeight: 1.55, whiteSpace: 'pre-line', fontStyle: 'italic', marginTop: 8 }}><ClueText text={stop.clue} /></p>
            </details>
          ) : (
            <p style={{ fontSize: 15, lineHeight: 1.55, whiteSpace: 'pre-line', fontStyle: 'italic' }}><ClueText text={stop.clue} /></p>
          )}

          {st.sentBack && !st.awaiting && <div className="err" role="status"><b>Sent back by the Games Master.</b> {st.sentBack.reason || 'Finish this checkpoint, then solve it again.'}</div>}
          {st.awaiting ? (
            <div className="col" style={{ gap: 8, background: 'var(--warn-bg)', borderRadius: 12, padding: '12px 14px' }} role="status">
              <b style={{ color: 'var(--brass-text)' }}>Solved! Now show the Games Master</b>
              <span style={{ fontSize: 14, lineHeight: 1.5 }}>The Games Master checks this one before you move on: show them your finished work. Your next clue appears here as soon as they approve it.</span>
              {stop.instruction && <span style={{ fontSize: 14, lineHeight: 1.5 }}>{stop.instruction}</span>}
              <span className="small muted">Waiting since {E.fmtClock(st.awaiting.t)}</span>
            </div>
          ) : stop.type === 'Mini-game' && !st.challengeDone && stop.challenge ? (
            <>
              <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />Solve this mini-game to unlock the checkpoint and continue.</div>
              <Link to={L.play('challenge')} className="btn" style={{ background: 'var(--brass)', color: '#2A1E06' }}>Play: {stop.challenge.title}</Link>
            </>
          ) : st.found && !st.challengeDone && stop.challenge ? (
            <>
              <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />Found it! Solve this puzzle to carry on.</div>
              <Link to={L.play('challenge')} className="btn" style={{ background: 'var(--brass)', color: '#2A1E06' }}>Solve: {stop.challenge.title}</Link>
            </>
          ) : isFinale && stop.challenge && !st.found ? (
            <Link to={L.play('scan')} className="btn outline" style={{ height: 48 }}><IconScan size={20} /> {findItText(f, st.stop)}</Link>
          ) : isFinale ? (
            <>
              <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />{stop.instruction}</div>
              <Link to={L.play('finale')} className="btn" style={{ background: 'var(--brass)', color: '#2A1E06' }}>{E.physicalLock(hunt) ? `Your ${E.finaleOpensWithWord(hunt) ? 'letters' : 'digits'} for the ${E.lockName(hunt)}` : 'Open the cryptex'}</Link>
            </>
          ) : (st.found || stop.type === 'Clue') && stop.answer ? (
            <>
              {stop.instruction && <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />{stop.instruction}</div>}
              <label className="lbl" style={{ color: 'var(--ink)', ...(midway && { fontSize: 17, lineHeight: 1.4 }) }}>{stop.answer.prompt}
                <div className="row">
                  <input className="fld grow" placeholder={stop.answer.match === 'any' ? 'Your answer' : 'Digit or word'} maxLength={stop.answer.match === 'any' ? 500 : undefined} value={input} inputMode={stop.answer.match === 'number' ? 'numeric' : 'text'} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && check()} style={{ fontWeight: 400 }} />
                  <button className="btn" onClick={check} disabled={!input.trim() || !!blocked}>{stop.answer.match === 'any' ? 'Send' : 'Check'}</button>
                </div>
              </label>
            </>
          ) : stop.type === 'Live staff' || stop.type === 'Hidden cache' ? (
            // Found by a word or code, not a card to scan: type it right here.
            <>
              {stop.instruction && <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />{stop.instruction}</div>}
              <label className="lbl" style={{ color: 'var(--ink)' }}>{stop.type === 'Live staff' ? 'Password from the staff member' : 'Code from inside'}
                <div className="row">
                  <input className="fld grow" placeholder={stop.type === 'Live staff' ? 'The word they whisper' : 'e.g. the code on the card'} value={code} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && enterCode()} style={{ letterSpacing: '.06em' }} />
                  <button className="btn" onClick={enterCode} disabled={!code.trim() || !!blocked}>Go</button>
                </div>
              </label>
              {stop.type === 'Hidden cache' && f.qr && <Link to={L.play('scan')} className="mini" style={{ alignSelf: 'center' }}>Or scan its QR code</Link>}
            </>
          ) : (
            <Link to={L.play('scan')} className="btn outline" style={{ height: 48 }}><IconScan size={20} /> {findItText(f, st.stop)}</Link>
          )}
          {msg && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
          {phase ? <PhaseClosed block={phase} now={now} compact /> : blocked && !st.awaiting && <div className="err">{blocked}</div>}
        </section>
      ) : null}

      {f.hints && stop && st.started && !st.finished && (
        <section className="col">
          <div className="spread" style={{ alignItems: 'baseline' }}>
            <h2 style={{ fontSize: 15, fontWeight: 600 }}>Hints</h2>
            <span className="small muted">{3 - st.hintsShown} left · team shared</span>
          </div>
          {stop.hints.map((h, i) => {
            const revealed = i < st.hintsShown;
            const nextUp = i === st.hintsShown;
            return (
              <div key={i} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, minHeight: 50 }}>
                <span className="small muted" style={{ fontWeight: 600, width: 46, flex: 'none' }}>Hint {i + 1}</span>
                {revealed ? (
                  <span style={{ fontSize: 14, flex: 1, lineHeight: 1.4 }}>{h}</span>
                ) : (
                  <>
                    <span style={{ fontSize: 13, flex: 1 }} className="muted">{costLabel(i)}</span>
                    <button className="mini" disabled={!nextUp || !!blocked} onClick={() => hint(me)} style={{ height: 34, border: '1px solid var(--ink)', background: 'transparent' }}>Reveal</button>
                  </>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Players can message the Games Master any time before they finish, waiting to start included. */}
      {!st.finished && (
        helpOpen ? (
          <div className="card" style={{ gap: 8 }}>
            <div className="row wrap" role="group" aria-label="Common reasons for help" style={{ gap: 6 }}>
              {playerHelpChoices(st.started, stop?.type, site.help).map((choice) => <button key={choice} type="button" className="chip" onClick={() => setHelpText(choice)}>{choice}</button>)}
            </div>
            <label className="lbl">Message the Games Master
              <textarea className="fld" rows={2} value={helpText} placeholder="Pick a reason above or describe what happened" onChange={(e) => setHelpText(e.target.value)} />
            </label>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="mini" onClick={() => setHelpOpen(false)}>Cancel</button>
              <button className="primary-sm" disabled={!helpText.trim()} onClick={() => { askForHelp(me, st.started ? stop?.id : undefined, helpText.trim()); setHelpOpen(false); setHelpText(''); setMsg({ ok: true, text: 'Sent. The Games Master will reply here.' }); }}>Send</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setHelpOpen(true)} style={{ border: 0, background: 'none', color: 'var(--green)', textDecoration: 'underline', fontSize: 13, fontWeight: 500 }}>
            {st.helpAt ? 'Help requested · send another message' : !st.started ? 'Question before you start? Message the Games Master' : stop?.type === 'Live staff' ? 'Can’t find the staff member? Message the Games Master' : 'Stuck or something missing? Message the Games Master'}
          </button>
        )
      )}
      {me.team.code && <div style={{ textAlign: 'center' }}><RejoinCode code={me.team.code} /></div>}
    </div>
  );
}

/** Getting the camera ready for Sight checkpoints while there's signal (nothing shown once it's ready). */
function SightReady({ hunt }: { hunt: Hunt }) {
  const state = useSightReadiness(hunt);
  if (state === 'preparing') return <div className="note small" role="status"><IconBulb size={16} style={{ flex: 'none', marginTop: 1 }} />Getting the camera ready for the picture checkpoints (about 8 MB, once), so they work without signal…</div>;
  if (state === 'failed') return (
    <div className="note small" role="alert" style={{ alignItems: 'center' }}>
      <span style={{ flex: 1 }}>The camera for the picture checkpoints isn’t ready to work without signal yet. Try again while you have signal or Wi-Fi.</span>
      <button className="mini" onClick={() => prepareSight(hunt, true)}>Try again</button>
    </div>
  );
  return null;
}

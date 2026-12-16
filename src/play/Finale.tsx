import { lockType } from '../shared/locks';
import { useEffect, useState } from 'react';
import { fx } from '../shared/feedback';
import { CryptexDevice } from '../components/CryptexDevice';
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { answer, clock, finale, finaleRace, secondLockCode, syncNow, teamState, useDB, useFeatures, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { PhaseClosed } from './Scan';
import { FeatureGate, PlayShell } from './PlayShell';

export function Finale() {
  return (
    <FeatureGate on={useFeatures().cryptex}>
      <PlayShell dark tabs={false}>
        <FinaleBody />
      </PlayShell>
    </FeatureGate>
  );
}

function FinaleBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const { hunt, st } = teamState(db, me.team);
  const f = featuresOf(hunt);
  const digitStops = E.digitSlots(hunt);
  // Letter wheels open with the mystery word, one wheel per letter found on the way.
  const letters = E.finaleOpensWithWord(hunt);
  const letterTotal = hunt.stops.filter(E.hasLetter).length;
  const symbols = letters ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789';
  const [wheels, setWheels] = useState<number[]>(() => Array.from({ length: letters ? letterTotal : digitStops.length }, () => 0));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const atFinale = st.index === E.finaleIndex(hunt);
  const open = st.finished;
  const now = useNow(5000);
  const phase = E.phaseBlock(hunt, st.stop, clock(me.team) === null ? null : now);

  const [shake, setShake] = useState(0);
  const spin = (i: number, d: number) => {
    fx.tick();
    setWheels((w) => w.map((v, k) => (k === i ? (((v + d) % symbols.length) + symbols.length) % symbols.length : v)));
    setResult(null);
  };

  const tryIt = () => {
    const r = finale(me, wheels.map((v) => symbols[v]).join(''));
    if (r.ok) fx.grandFanfare();
    else {
      fx.fail();
      setShake((n) => n + 1);
    }
    setResult({ ok: r.ok, text: r.ok ? '' : r.reason ?? 'Not quite.' });
  };
  // A real lock at the finale (null: the cryptex on this screen).
  const lock = E.physicalLock(hunt);
  const name = E.lockName(hunt);
  // A second lock on the box: the first team here opens the lock above, the rest a combination lock.
  const race = lock?.second && (atFinale || open) ? finaleRace(db, me.team) : null;
  const deciding = !!race && !open && (race.checking || !race.lock);
  const second = race?.lock === 'second';
  useEffect(() => { if (deciding) syncNow(); }, [deciding]);
  const [entry, setEntry] = useState('');
  const [padlock, setPadlock] = useState<{ code: string; combo: string } | null>(null);
  const tryEntry = () => {
    const code = secondLockCode(me, entry);
    if (code) {
      fx.success();
      setPadlock({ code, combo: entry });
    } else {
      fx.fail();
      setResult({ ok: false, text: letters ? 'Not quite. Try your letters in another order.' : 'Not quite. Check the order of your digits.' });
    }
  };
  const dial = (!lock || lock.finish === 'code') && !deciding && !second; // the wheels on screen record the finish
  const [word, setWord] = useState('');
  const tryWord = () => {
    const r = answer(me, word);
    if (r.kind === 'solved') fx.grandFanfare();
    else {
      fx.fail();
      setResult({ ok: false, text: r.kind === 'wrong' ? 'That’s not the word inside. Check the spelling.' : r.reason ?? 'Not yet.' });
    }
  };
  const what = letters ? `your ${letterTotal} letters, unscrambled into a word` : `your ${digitStops.length} digits, in the order listed below`;
  const then = !lock ? '' : lock.finish === 'code'
    ? 'Once it’s open, enter the same code here to record your finish.'
    : lock.finish === 'word' ? 'Once it’s open, type the word you find inside.' : 'Once it’s open, show the host: they’ll mark you finished.';
  const lead = !lock ? `Set the wheels to ${what}.`
    : deciding ? 'Checking which lock is yours…'
    : second ? (padlock ? `${padlock.code.includes('-') ? 'Dial the combination lock on the box to' : 'Set the combination lock on the box to'} ${E.secondLockCodeText(padlock.code)}. ${lock.finish === 'code' ? 'Once it’s open, record your finish below.' : then}`
      : `${race?.first ?? 'Another team'} ${race?.chosen ? 'has' : 'got here first and has'} the ${name}, but there’s another way in. ${letters ? 'Unscramble your letters and enter the word' : `Enter your ${digitStops.length} digits, in the order listed below,`} here to get the code for the combination lock.`)
    : `${race ? (race.chosen ? `The ${name} is yours! ` : `You’re first: the ${name} is yours! `) : ''}Set the real ${name} to ${what}. ${then}`;

  return (
    <div className="phone-body" style={{ color: 'var(--bg)', padding: '28px 22px 22px', gap: 16 }}>
      <div className="col" style={{ gap: 6 }}>
        <div className="eyebrow" style={{ color: 'var(--brass)' }}>GRAND FINALE</div>
        <h1 className="display" style={{ fontSize: 30, lineHeight: 1.1 }}>{lock && open ? (race ? 'The box is open' : `The ${name} is open`) : second ? 'Open the combination lock' : lock ? `Open the real ${name}` : 'Open the Venue Cryptex'}</h1>
        {!(lock && open) && <div style={{ fontSize: 14, color: '#C9D0CB', lineHeight: 1.45 }}>{lead}</div>}
      </div>

      {second && !open && atFinale && !padlock && (
        <form className="col" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (entry.trim()) tryEntry(); }}>
          <label className="lbl" style={{ color: '#C9D0CB' }}>{letters ? 'Your word' : 'Your digits, in order'}
            <input className="fld" value={entry} onChange={(e) => { setEntry(e.target.value); setResult(null); }} autoComplete="off" autoCapitalize="characters" inputMode={letters ? 'text' : 'numeric'} disabled={!!phase} />
          </label>
          <button type="submit" disabled={!entry.trim() || !!phase} style={{ height: 54, borderRadius: 14, border: 0, background: 'var(--brass)', color: '#2A1E06', fontWeight: 600, fontSize: 16 }}>Get the combination</button>
        </form>
      )}
      {second && !open && padlock && (
        <div className="card r16" role="status" style={{ background: '#34413A', border: 0, color: 'var(--bg)', textAlign: 'center', gap: 6 }}>
          <span style={{ color: '#C9D0CB', fontSize: 14 }}>The combination</span>
          <b className="display" style={{ fontSize: 40, letterSpacing: padlock.code.includes('-') ? '.05em' : '.25em', color: 'var(--brass)' }}>{E.secondLockCodeText(padlock.code)}</b>
        </div>
      )}
      {second && !open && atFinale && padlock && lock?.finish === 'code' && (
        <button onClick={() => { const r = finale(me, padlock.combo); if (r.ok) fx.grandFanfare(); else setResult({ ok: false, text: r.reason ?? 'Not yet.' }); }} disabled={!!phase} style={{ height: 54, borderRadius: 14, border: 0, background: 'var(--brass)', color: '#2A1E06', fontWeight: 600, fontSize: 16 }}>Record our finish</button>
      )}
      {!dial && open && (
        <div className="card r16" style={{ background: '#34413A', border: 0, color: 'var(--bg)', textAlign: 'center', gap: 6 }}>
          <b className="display" style={{ fontSize: 22, color: 'var(--brass)' }}>You’ve finished!</b>
          <span>{hunt.prize}</span>
        </div>
      )}
      {!dial && !open && atFinale && !deciding && (!second || padlock) && lock?.finish === 'word' && (
        <form className="col" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (word.trim()) tryWord(); }}>
          <label className="lbl" style={{ color: '#C9D0CB' }}>The word inside the {race ? 'box' : lockType(lock).inside}
            <input className="fld" value={word} onChange={(e) => { setWord(e.target.value); setResult(null); }} autoComplete="off" autoCapitalize="characters" disabled={!!phase} />
          </label>
          <button type="submit" disabled={!word.trim() || !!phase} style={{ height: 54, borderRadius: 14, border: 0, background: 'var(--brass)', color: '#2A1E06', fontWeight: 600, fontSize: 16 }}>Check the word</button>
        </form>
      )}
      {!dial && !open && atFinale && !deciding && (!second || padlock) && lock?.finish === 'host' && (
        <div className="note" style={{ background: '#34413A', color: 'var(--bg)', border: 0 }}>Show the host your open {second ? 'lock' : name}. They’ll mark your team finished, and this screen will update.</div>
      )}

      {dial && <CryptexDevice
        symbols={symbols}
        values={wheels}
        ringLabel={letters ? 'Letter ring' : 'Digit ring'}
        open={open}
        shake={shake}
        onTurn={spin}
        reveal={<><b className="display" style={{ fontStyle: 'normal', fontSize: 19 }}>It’s open!</b><br />{hunt.prize}</>}
      />}
      {dial && !open && <span style={{ fontSize: 13, color: '#C9D0CB', textAlign: 'center', marginTop: -6 }}>Drag a ring up or down, or tap the {letters ? 'letter' : 'number'} above or below the line.</span>}

      {letters && <section className="col" style={{ gap: 6 }}>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#C9D0CB' }}>Your letters · {E.mysteryTitle(hunt)}</h2>
        <div className="row wrap" style={{ gap: 6 }}>
          {Array.from({ length: letterTotal }, (_, i) => <span key={i} className={`digit ${st.letters[i] ? 'got' : 'empty'}`}>{st.letters[i]?.letter ?? '?'}</span>)}
        </div>
        {st.letters.length < letterTotal && <span style={{ fontSize: 13, color: '#C9D0CB' }}>{letterTotal - st.letters.length} still to find: ask the Games Master if you’ve missed one.</span>}
      </section>}
      {!letters && <section className="col" style={{ gap: 0 }}>
        <h2 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600, color: '#C9D0CB' }}>Your digits</h2>
        {digitStops.map(({ s, i }, k) => {
          const got = st.digits.find((d) => d.stop.id === s.id);
          return (
            <div key={s.id} className="spread" style={{ fontSize: 14, padding: '8px 0', borderBottom: k < digitStops.length - 1 ? '1px solid #34413A' : 0 }}>
              <span>#{k + 1} · {got ? s.name : `Checkpoint ${i + 1} (not found yet)`}</span>
              <b style={{ color: 'var(--brass)' }}>{got ? got.digit : '?'}</b>
            </div>
          );
        })}
      </section>}

      {atFinale && !open && phase && <PhaseClosed block={phase} now={now} compact />}
      {!atFinale && !open && <div style={{ fontSize: 14, color: '#F4C7B8' }}>Finish the other checkpoints first. You’re on checkpoint {st.index + 1}.</div>}
      {result && !result.ok && <div style={{ fontSize: 14, color: '#F4C7B8' }} role="alert">{result.text}</div>}

      <div className="col" style={{ marginTop: 'auto', gap: 10 }}>
        {dial && !open && <button onClick={tryIt} disabled={!atFinale || !!phase} style={{ height: 54, borderRadius: 14, border: 0, background: 'var(--brass)', color: '#2A1E06', fontWeight: 600, fontSize: 16 }}>{lock ? 'Record our finish' : 'Try combination'}</button>}
        {open && f.ar && <a href="#" onClick={(e) => { e.preventDefault(); alert('The AR toast filter opens on the chosen WebAR platform (still to be picked).'); }} style={{ height: 48, borderRadius: 14, border: '1px solid #56645B', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', fontWeight: 600, fontSize: 15, color: '#F1E2BE' }}>Open the toast photo filter</a>}
        <Link to={L.play(open && f.leaderboard ? 'ranks' : 'clue')} style={{ textAlign: 'center', color: '#F1E2BE', fontSize: 14 }}>{open && f.leaderboard ? 'See the leaderboard' : open ? 'Back to the hunt' : 'Back to the clue'}</Link>
      </div>
    </div>
  );
}

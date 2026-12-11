import { useEffect, useRef, useState } from 'react';
import { fx } from '../shared/feedback';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { IconCheck, IconNfc } from '../components/Icons';
import { photoCandidates, PhotoScanner } from '../components/PhotoScanner';
import { SightScanner } from '../components/SightScanner';
import { Scanner } from '../components/Scanner';
import * as E from '../shared/engine';
import { askForHelp, liveHunt, photoDecoy, scanAnswer, scanCode, teamState, useDB, useFeatures, useMe, useNow } from '../shared/store';
import { StopChallenge } from './Challenge';
import { useGameLinks } from './GameRoutes';
import { usePlayerTheme } from './theme';
import { pendingTagKey } from './Join';
import { Phone, PlayShell } from './PlayShell';

type Me = NonNullable<ReturnType<typeof useMe>>;

export function describe(r: E.CodeResult): { ok: boolean; title: string; text: string } {
  switch (r.kind) {
    case 'solved':
      return { ok: true, title: `Found: ${r.stop.name}`, text: 'Checkpoint solved!' };
    case 'found':
      return { ok: true, title: `Found: ${r.stop.name}`, text: r.stop.type === 'Lockbox' ? 'Now open the cryptex.' : 'One more step: answer on the clue screen.' };
    case 'challenge':
      return { ok: true, title: `Found: ${r.stop.name}`, text: `One more step: solve the puzzle (${r.stop.challenge!.title}) to carry on.` };
    case 'closed':
      return { ok: false, title: r.block.title, text: r.block.message };
    case 'already':
      return { ok: false, title: 'Already found', text: `You’ve already solved ${r.stop.name}. Follow your current clue.` };
    case 'later':
      return { ok: false, title: 'Not yet', text: 'That one’s for a later checkpoint. Keep following your current clue.' };
    case 'blocked':
      return { ok: false, title: 'Hold on', text: r.reason };
    default:
      return { ok: false, title: 'Unknown code', text: 'We don’t recognise that code. Check the letters printed beside it.' };
  }
}

export function Scan() {
  return (
    <PlayShell>
      <ScanBody />
    </PlayShell>
  );
}

function ScanBody() {
  const db = useDB();
  const me = useMe()!;
  const nav = useNavigate();
  const L = useGameLinks();
  const { st } = teamState(db, me.team);
  const f = useFeatures();
  const [code, setCode] = useState('');
  const [result, setResult] = useState<ReturnType<typeof describe> | null>(null);
  const timer = useRef<number>(undefined);
  // A Photo stop with its photo set: scan the photo (QR stays available as a fallback).
  const photoStop = f.photo && st.stop?.type === 'Photo' && st.stop.photo?.target && !st.found ? st.stop : null;
  // A Sight stop with its reference views: the camera recognises the thing itself.
  const sightStop = f.sight && st.stop?.type === 'Sight' && st.stop.sight?.refs.length && !st.found ? st.stop : null;
  const [helpAsked, setHelpAsked] = useState(false);
  const [mode, setMode] = useState<'photo' | 'qr'>('photo');
  const usePhoto = !!photoStop && (mode === 'photo' || !f.qr);
  const decoysSeen = useRef(new Set<string>()); // each decoy counts once while this screen is open
  const onPhoto = (id: string) => {
    if (!photoStop) return;
    if (id === 't') return submit(photoStop.code);
    if (id.startsWith('r')) {
      // Another team's version of this checkpoint: no wrong guess, just not theirs.
      setResult({ ok: false, title: 'That’s another team’s', text: 'That picture belongs to another team. Find your own team’s.' });
      return;
    }
    if (decoysSeen.current.has(id)) return;
    decoysSeen.current.add(id);
    const r = photoDecoy(me, +id.slice(1));
    if (r.kind === 'wrong') {
      const pen = liveHunt(db).scoring.wrongPenalty;
      fx.fail();
      setResult({ ok: false, title: 'Not that one', text: `That isn’t the photo the clue means${pen ? ` (−${pen} pts)` : ''}. Keep looking.` });
    }
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const submit = (raw: string) => {
    // A QR tangram's code is the checkpoint's answer, not a checkpoint code.
    const solved = scanAnswer(me, raw);
    if (solved) {
      setResult({ ok: true, title: `Solved: ${solved.stop.name}`, text: 'That code is the answer. Checkpoint solved!' });
      fx.success();
      timer.current = window.setTimeout(() => nav(L.play('done')), 1400);
      return;
    }
    const r = scanCode(me, raw);
    const d = describe(r);
    setResult(d);
    if (d.ok) (r.kind === 'challenge' ? fx.step() : fx.success());
    else fx.fail();
    if (d.ok) timer.current = window.setTimeout(() => nav(L.play(r.kind === 'challenge' ? 'challenge' : r.kind === 'solved' ? 'done' : r.kind === 'found' && r.stop.type === 'Lockbox' ? 'finale' : 'clue')), r.kind === 'challenge' ? 900 : 1400);
  };

  return (
    <div className="phone-body">
      <h1 className="display" style={{ fontSize: 26 }}>{sightStop ? 'Point your camera at it' : photoStop ? 'Scan the photo' : f.qr && f.nfc ? 'Scan or tap' : f.qr ? 'Scan' : f.nfc ? 'Tap a tag' : 'Enter a code'}</h1>
      {photoStop && f.qr && (
        <div className="segmented" role="group" aria-label="Scan mode">
          <button aria-pressed={mode === 'photo'} onClick={() => setMode('photo')}>Photo</button>
          <button aria-pressed={mode === 'qr'} onClick={() => setMode('qr')}>QR code</button>
        </div>
      )}
      {sightStop ? (
        <>
          <SightScanner key={sightStop.id} hunt={liveHunt(db)} stop={sightStop} onMatch={() => submit(sightStop.code)}
            onHelp={helpAsked ? undefined : () => { askForHelp(me, sightStop.id, `Can’t get the camera to recognise ${sightStop.name}`); setHelpAsked(true); }} />
          {helpAsked && <span className="small ok" role="status" style={{ textAlign: 'center' }}>Help is on its way: the Games Master has your message.</span>}
        </>
      ) : usePhoto && photoStop
        ? <PhotoScanner key={photoStop.id} candidates={photoCandidates(photoStop.photo!)} aspect={photoStop.photo!.target!.aspect} strictness={photoStop.photo!.strictness} hint={photoStop.photo!.ghost && photoStop.photo!.showGhost !== false ? 'Line the outline up inside the frame and hold still' : 'Fit the photo inside the frame and hold still'} ghost={photoStop.photo!.showGhost !== false ? photoStop.photo!.ghost : undefined} onMatch={(m) => onPhoto(m.id)} paused={!!result?.ok} />
        : f.qr && <>
          <Scanner hint="Point at a QR card, plaque or label" onResult={submit} paused={!!result?.ok} />
          <span className="small muted" style={{ textAlign: 'center' }}>Not reading? Your phone’s own camera app scans the card too: tap the link it shows.</span>
        </>}

      {result && (
        <div className="card" role="status" style={{ gap: 4, borderColor: result.ok ? 'var(--green)' : '#E3B3A6', background: result.ok ? 'var(--tint)' : 'var(--error-bg)' }}>
          <b style={{ color: result.ok ? 'var(--green-hover)' : 'var(--error)' }}>{result.title}</b>
          <span style={{ fontSize: 14 }}>{result.text}</span>
        </div>
      )}

      {f.nfc && !photoStop && !sightStop && (
      <section className="card r16" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
        <div style={{ width: 48, height: 48, borderRadius: 24, background: 'var(--tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', color: 'var(--green)' }}><IconNfc size={24} /></div>
        <div className="col" style={{ gap: 3 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Found a tap tag?</div>
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>Hold it to the top of an iPhone, or the middle of the back on most Androids. Your next clue opens here.</div>
        </div>
      </section>
      )}

      {st.lastFound && (
        <div className="note" style={{ alignItems: 'center' }}>
          <IconCheck size={18} style={{ color: 'var(--green)' }} />
          <span>Last found: <b style={{ fontWeight: 600 }}>{st.lastFound.stop.name}</b> · {E.fmtClock(st.lastFound.t)}</span>
        </div>
      )}

      <label className="lbl" style={{ color: 'var(--ink)' }}>{sightStop ? 'Camera won’t recognise it? Type the backup code, if the Games Master gives you one' : photoStop ? 'Photo won’t scan? Type the code on the back of the frame' : f.qr ? 'Code won’t scan? Type the one printed beside it' : 'Type the code printed at the spot'}
        <div className="row">
          <input className="fld grow" placeholder="e.g. KIT-01" value={code} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && code && submit(code)} style={{ letterSpacing: '.06em', fontWeight: 400 }} />
          <button className="btn" disabled={!code.trim()} onClick={() => submit(code)}>Go</button>
        </div>
      </label>
    </div>
  );
}

/** NFC tags and printed QR codes open https://<domain>/g/<slug>/t/<CODE>. */
export function TagLanding() {
  const { code = '' } = useParams();
  const L = useGameLinks();
  const me = useMe();
  const db = useDB();
  const now = useNow(5000);
  const [res, setRes] = useState<ReturnType<typeof describe> | null>(null);
  const [challenge, setChallenge] = useState<E.CodeResult | null>(null);
  const done = useRef(false);
  // Phase check first, so a closed link explains itself even to guests who haven't joined.
  const hunt = liveHunt(db);
  const stop = hunt.stops.find((s) => E.normalizeCode(s.code) === E.normalizeCode(code));
  const theme = usePlayerTheme(hunt);
  const block = me?.team.session === 'test' ? null : E.phaseBlock(hunt, stop, now);
  useEffect(() => {
    if (!me || block || done.current) return; // once the phase opens, this runs and the scan goes through
    done.current = true;
    const r = scanCode(me as Me, code);
    if (r.kind === 'challenge' || r.kind === 'solved') setChallenge(r);
    else setRes(describe(r));
  }, [me, code, block]);

  if (block) {
    return (
      <Phone theme={theme}>
        <div className="phone-body" style={{ justifyContent: 'center' }}>
          <div className="eyebrow">TAG {code.toUpperCase()}</div>
          <PhaseClosed block={block} now={now} />
          <span className="small muted" style={{ textAlign: 'center' }}>Leave this page open and it carries on by itself when it opens, or scan the tag again then.</span>
          {me && <Link to={L.play('clue')} className="btn outline big">Go to my clue</Link>}
        </div>
      </Phone>
    );
  }
  if (!me) {
    sessionStorage.setItem(pendingTagKey(L.slug), code);
    return <Navigate to={L.join} replace />;
  }
  if (challenge?.kind === 'solved') return <Navigate to={L.play('done')} replace />;
  // The link opens the stop's challenge right here.
  if (challenge?.kind === 'challenge') {
    return (
      <Phone theme={theme}>
        <div className="phone-body keep-light">
          <div className="eyebrow">TAG {code.toUpperCase()} · {challenge.stop.name.toUpperCase()}</div>
          <StopChallenge stop={challenge.stop} />
        </div>
      </Phone>
    );
  }
  return (
    <Phone theme={theme}>
      <div className="phone-body" style={{ justifyContent: 'center' }}>
        <div className="eyebrow">TAG {code.toUpperCase()}</div>
        {res && (
          <>
            <h1 className="display" style={{ fontSize: 28, color: res.ok ? 'var(--ink)' : 'var(--error)' }}>{res.title}</h1>
            <p style={{ fontSize: 15, lineHeight: 1.5 }}>{res.text}</p>
          </>
        )}
        <Link to={L.play('clue')} className="btn big">Go to my clue</Link>
      </div>
    </Phone>
  );
}

/** Calm "not open" card for a phase outside its schedule, with a countdown. */
export function PhaseClosed({ block, now, compact }: { block: E.PhaseBlock; now: number; compact?: boolean }) {
  const left = block.opensAt !== null ? block.opensAt - now : null;
  const countdown = left === null ? null : left < 60_000 ? 'Opening any moment' : left < 3_600_000 ? `Opens in ${Math.ceil(left / 60_000)} min` : `Opens in ${Math.floor(left / 3_600_000)} h ${Math.round((left % 3_600_000) / 60_000)} min`;
  return (
    <section className="card r16" role="status" style={{ gap: 8, background: 'var(--warn-bg)', borderColor: '#C9A867', color: 'var(--brass-text)' }}>
      <div className="row" style={{ gap: 8 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        <b className={compact ? undefined : 'display'} style={{ fontSize: compact ? 15 : 22 }}>{block.title}</b>
      </div>
      <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--ink)' }}>{block.message}</p>
      {countdown && <span style={{ fontSize: 13, fontWeight: 600 }}>{countdown}</span>}
    </section>
  );
}

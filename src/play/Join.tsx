import { AgreeTerms, PrivacyLink } from '../Info';
import { TeamBadge } from '../components/TeamBadge';
import { teamMark } from '../shared/clueSets';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { IconQr } from '../components/Icons';
import { InstallButton } from '../components/InstallButton';
import { permOk, PermissionsCheck, usePermissions } from '../components/PermissionsCheck';
import { Scanner } from '../components/Scanner';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { fx } from '../shared/feedback';
import { readJoinScan } from '../shared/joinScan';
import { useOffersInstall } from '../shared/install';
import { isSoloCode, joinHunt, leave, liveHunt, openGame, signedOutFrom, useDB, useMe, type JoinMode } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { usePlayerTheme } from './theme';
import { Phone } from './PlayShell';

/** The tag a guest tapped before joining, opened once they have joined. */
export const pendingTagKey = (slug: string) => `cluehunt.pendingTag.${slug}`;

export function Join() {
  const offerInstall = useOffersInstall('play');
  const db = useDB();
  const hunt = liveHunt(db);
  const theme = usePlayerTheme(hunt);
  const f = featuresOf(hunt);
  const me = useMe();
  const nav = useNavigate();
  const L = useGameLinks();
  // "Which hunt?" sends a typed team code or starter key on to here.
  const [params] = useSearchParams();
  const [key, setKey] = useState(() => [0, 1, 2, 3].map((i) => (params.get('key') ?? '').toUpperCase()[i] ?? ''));
  // Signed out by the server (carried on elsewhere, removed, a new run): say so, and fill in Carry on.
  const [signedOut, setSignedOut] = useState(() => (params.get('team') ? null : signedOutFrom(L.slug, hunt.liveRun)));
  const [name, setName] = useState(() => signedOut?.name ?? '');
  const [mode, setMode] = useState<JoinMode>(() => (isSoloCode(params.get('team') ?? '') ? 'rejoin' : signedOut && isSoloCode(signedOut.code) ? 'solo' : signedOut ? 'rejoin' : f.teams ? 'team' : 'solo'));
  const [switching, setSwitching] = useState(false); // already playing here, but joining as someone else
  const [teamCode, setTeamCode] = useState(() => (params.get('team') ?? (signedOut && !isSoloCode(signedOut.code) ? signedOut.code : '')).toUpperCase());
  const [error, setError] = useState('');
  // The hunt's preview can arrive after this screen opens: a sign-out from an earlier run (before
  // Start a new run) is no use, so join afresh instead of offering Carry on.
  useEffect(() => {
    if (!signedOut || signedOutFrom(L.slug, hunt.liveRun)) return;
    setSignedOut(null);
    setTeamCode('');
    setMode(f.teams ? 'team' : 'solo');
  }, [hunt.liveRun]); // eslint-disable-line react-hooks/exhaustive-deps
  // Teams switched off in a newer version while this screen was open: there's no team to join.
  useEffect(() => {
    if (!f.teams) setMode((m) => (m === 'team' ? 'solo' : m));
  }, [f.teams]);
  const [sameName, setSameName] = useState(''); // the name someone already plays solo under
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // Camera and location are required before joining, where the hunt uses them.
  const perms = usePermissions(E.deviceNeeds(hunt));

  const target = hunt.starterKey.toUpperCase();
  const keyOk = !f.starterKey || mode === 'rejoin' || (openGame().server ? key.every(Boolean) : key.join('') === target);
  const keyFull = key.every(Boolean);

  const setLetter = (i: number, v: string) => {
    const ch = v.slice(-1).toUpperCase().replace(/[^A-Z0-9]/, '');
    const k = [...key];
    k[i] = ch;
    setKey(k);
    if (ch && i < 3) boxes.current[i + 1]?.focus();
  };

  // Whatever card the camera sees, say what it was: silence looks like a broken scanner.
  const [scanNote, setScanNote] = useState('');
  const onStarterScan = (text: string) => {
    const r = readJoinScan(text, L.slug);
    switch (r.kind) {
      case 'key':
        setKey(r.key.split(''));
        setScanning(false);
        setScanNote('');
        setError('');
        fx.step();
        return;
      case 'team':
        setTeamCode(r.code);
        setMode(isSoloCode(r.code) ? 'rejoin' : f.teams ? 'team' : mode);
        setScanning(false);
        setScanNote(isSoloCode(r.code) ? 'Your SOLO code is filled in: add your name and carry on.' : 'Team code filled in. Now the starter key and your name.');
        fx.step();
        return;
      case 'join':
        return setScanNote('That’s the join QR, and you’re already here. Now scan the starter card, or type the 4-letter starter key.');
      case 'tag':
        sessionStorage.setItem(pendingTagKey(L.slug), r.code);
        return setScanNote(`That’s the card for a checkpoint (${r.code}). Join first and it opens straight after.`);
      case 'other-hunt':
        return setScanNote('That QR is for a different hunt.');
      case 'unknown':
        return setScanNote('That QR isn’t a starter card. Scan the one with the starter key, or type the 4 letters.');
    }
  };

  const begin = async (newPlayer = false, carryOn = false) => {
    setError('');
    setSameName('');
    if (!perms.ok) return setError(`Allow ${[!permOk(perms.camera) && 'the camera', !permOk(perms.location) && 'your location'].filter(Boolean).join(' and ')} first (above): the hunt needs ${!permOk(perms.camera) && !permOk(perms.location) ? 'them' : 'it'}.`);
    if (mode === 'rejoin' && !teamCode.trim()) return setError('Type your team code from your table card. Playing solo? Tap “New here, or playing solo? Join with the starter key”: your name and the starter key carry you on.');
    if (mode === 'rejoin' && /^[A-Z0-9]{4}$/.test(teamCode.trim()) && !isSoloCode(teamCode)) return setError('That looks like the starter key. Tap “New here, or playing solo? Join with the starter key” and type it there with your name.');
    if (!keyOk) return setError(keyFull ? 'That starter key isn’t right. Check it with the Games Master.' : 'Enter the 4-letter starter key, or scan the Join QR or starter card. No key? Ask the Games Master.');
    setBusy(true);
    const r = await joinHunt({ name, mode, teamCode, starterKey: key.join(''), newPlayer, carryOn });
    setBusy(false);
    if (!r.ok && r.sameName) return setSameName(name.trim());
    if (!r.ok) return setError(r.error);
    const pending = sessionStorage.getItem(pendingTagKey(L.slug));
    sessionStorage.removeItem(pendingTagKey(L.slug));
    nav(pending ? L.tag(pending) : L.play('clue'));
  };

  const onLeave = async () => {
    setError('');
    setBusy(true);
    const err = await leave();
    setBusy(false);
    if (err) setError(err);
  };

  // Already playing on this phone: carry on. Joining again would make a new
  // player, so it's tucked behind "Join as someone else".
  if (me && !switching) {
    return (
      <Phone theme={theme}>
        <div className="phone-body" style={{ padding: '28px 24px 20px' }}>
          <div className="col" style={{ gap: 6 }}>
            <div className="eyebrow">WELCOME BACK</div>
            <h1 className="display" style={{ fontSize: 32, lineHeight: 1.05 }}>{hunt.title}</h1>
          </div>
          <section className="card r16" style={{ gap: 10 }}>
            <span style={{ fontSize: 15 }}>You’re playing as <b>{me.player.name}</b>{me.team.name !== me.player.name && <> on <TeamBadge mark={teamMark(hunt, me.team)} size={18} /> <b>{me.team.name}</b></>}. Your progress is saved.</span>
            <Link to={L.play('clue')} className="btn big">Continue the hunt</Link>
            {me.team.code && <RejoinCode code={me.team.code} />}
          </section>
          {error && <div className="err" role="alert">{error}</div>}
          <div className="row" style={{ justifyContent: 'center', gap: 16, marginTop: 'auto' }}>
            <button className="mini" disabled={busy} onClick={() => { setSwitching(true); setError(''); }}>Join as someone else</button>
            <button className="mini" disabled={busy} onClick={onLeave}>Leave this hunt</button>
          </div>
        </div>
      </Phone>
    );
  }

  return (
    <Phone theme={theme}>
      <div className="phone-body" style={{ padding: '28px 24px 20px' }}>
        <div className="col" style={{ gap: 6 }}>
          <div className="eyebrow">WELCOME, GUESTS</div>
          <h1 className="display" style={{ fontSize: 32, lineHeight: 1.05 }}>{hunt.title}</h1>
          <div className="muted" style={{ fontSize: 14 }}>{E.dayLine(E.eventDay(hunt, db.events), hunt.venue)}</div>
        </div>

        {me && (
          <div className="note" style={{ alignItems: 'center' }}>
            <span className="grow">This phone is playing as <b>{me.player.name}</b>. Joining makes a new player here.</span>
            <button className="mini" onClick={() => setSwitching(false)}>Cancel</button>
          </div>
        )}

        {signedOut && !me && (
          <div className="note" role="status" style={{ lineHeight: 1.45 }}>
            <span>This phone was signed out of the hunt{signedOut.name ? <> as <b>{signedOut.name}</b></> : null}, maybe because you carried on in another browser or the installed app. {isSoloCode(signedOut.code) ? <>Enter the starter key with the same name and you’ll carry on where you left off.</> : <>Your team code is filled in below: tap Carry on.</>}</span>
          </div>
        )}

        {mode === 'rejoin' && (
          <section className="card r16">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Carry on where you left off</h2>
            <span className="small muted" style={{ lineHeight: 1.45 }}>For a new phone or browser. Your team’s progress is kept. Use your team code from your table card. Playing solo? You don’t need a code: tap “New here, or playing solo?” below and use your name and the starter key.</span>
            <label className="lbl" style={{ color: 'var(--ink)' }}>Your code
              <input className="fld" placeholder="e.g. SOLO-3F9A1C" value={teamCode} autoCapitalize="characters" onChange={(e) => setTeamCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.08em', fontWeight: 400 }} />
            </label>
          </section>
        )}

        {f.starterKey && mode !== 'rejoin' && (
          <section className="card r16">
            <div className="spread" style={{ alignItems: 'baseline' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Your starter key</h2>
              <span className="small muted">4 letters · ask the Games Master</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 10 }}>
              {key.map((ch, i) => (
                <input
                  key={i}
                  ref={(el) => { boxes.current[i] = el; }}
                  aria-label={`Letter ${i + 1}`}
                  value={ch}
                  inputMode="text"
                  autoCapitalize="characters"
                  onChange={(e) => setLetter(i, e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Backspace' && !ch && i > 0) boxes.current[i - 1]?.focus(); }}
                  style={{ height: 56, minWidth: 0, borderRadius: 12, textAlign: 'center', fontSize: 24, fontWeight: 600, textTransform: 'uppercase', border: `1.5px solid ${ch ? (keyFull && !keyOk ? 'var(--error)' : 'var(--green)') : 'var(--field)'}`, background: ch ? 'var(--tint)' : 'var(--card)', color: 'var(--ink)' }}
                />
              ))}
            </div>
            {keyOk && !openGame().server && <div className="ok">Starter key accepted</div>}
            <div className="row muted small"><span style={{ flex: 1, height: 1, background: 'var(--border)' }} />or<span style={{ flex: 1, height: 1, background: 'var(--border)' }} /></div>
            {scanning ? (
              <>
                <Scanner height={240} hint="Point at the starter QR on your card or invitation" onResult={onStarterScan} />
                <span className="small muted" style={{ textAlign: 'center' }}>Not reading? Your phone’s own camera app scans the card too: tap the link it shows.</span>
                <button className="mini" style={{ alignSelf: 'center' }} onClick={() => setScanning(false)}>Cancel</button>
              </>
            ) : (
              <button className="btn outline" style={{ height: 48, borderRadius: 12 }} onClick={() => setScanning(true)}>
                <IconQr size={20} /> Scan your starter QR
              </button>
            )}
            {scanNote && <span className="small" role="status" style={{ textAlign: 'center' }}>{scanNote}</span>}
          </section>
        )}

        <section className="card r16">
          <label className="lbl" style={{ color: 'var(--ink)' }}>{hunt.young ? 'Your nickname' : 'Your name'}
            <input className="fld" placeholder={hunt.young ? 'e.g. Captain Fox' : 'e.g. Auntie Pat'} value={name} onChange={(e) => setName(e.target.value)} style={{ fontWeight: 400 }} />
          </label>
          {hunt.young && <div className="small muted" style={{ lineHeight: 1.45 }}>Make one up. Don’t use your full name: other teams can see it.</div>}
          {f.teams && mode !== 'rejoin' && (!hunt.young || hunt.assignsTeams) && <div role="group" aria-label="Play mode" className="segmented">
            <button aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>{hunt.assignsTeams ? 'No team code' : 'Play solo'}</button>
            <button aria-pressed={mode === 'team'} onClick={() => setMode('team')}>Join a team</button>
          </div>}
          {f.teams && mode === 'solo' && hunt.assignsTeams && <div className="small muted">{f.starterKey ? 'Join with your name and the starter key.' : 'Join with your name.'} The Games Master will put you in a team before you start.</div>}
          {f.teams && mode === 'team' && (
            <>
              <label className="lbl" style={{ color: 'var(--ink)' }}>Team code
                <input className="fld" placeholder="e.g. ABCD-1234" value={teamCode} onChange={(e) => setTeamCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.08em', fontWeight: 400 }} />
              </label>
              <div className="small muted" style={{ marginTop: -4 }}>Teammates share progress and digits. Your code is on your table card.</div>
            </>
          )}
        </section>

        <PermissionsCheck {...perms} />

        {(mode === 'rejoin' || f.teams) && <button className="mini" style={{ alignSelf: 'center' }} onClick={() => { setMode(mode === 'rejoin' ? (hunt.young && !hunt.assignsTeams ? 'team' : 'solo') : 'rejoin'); setError(''); }}>
          {mode === 'rejoin' ? hunt.young ? 'New here? Join your team' : 'New here, or playing solo? Join with the starter key' : 'Changed phone? Carry on with your team code'}
        </button>}
        {error && <div className="err" role="alert">{error}</div>}
        {sameName && (
          <section className="card r16" role="alert">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Are you the {sameName} already playing?</h2>
            <span className="small muted" style={{ lineHeight: 1.45 }}>Someone called {sameName} is already playing solo, maybe you on another phone or browser, or in the installed app. If it’s you, carry on here with your progress (your other phone or browser stops playing).</span>
            <button className="btn" disabled={busy} onClick={() => void begin(false, true)}>Yes, that’s me: carry on</button>
            <button className="btn outline" disabled={busy} onClick={() => void begin(true)}>No, I’m a different {sameName}</button>
          </section>
        )}
        {hunt.trackTeams && <div className="note small" role="note" style={{ lineHeight: 1.45 }}>📍 <span>For safety, this hunt shares where each team is with the Games Master while you play (about once a minute, only while the hunt is open on your phone, never with other teams). Your phone will ask to share its location.</span></div>}
        <span className="small muted" style={{ marginTop: 'auto', lineHeight: 1.45, textAlign: 'center' }}>Join while you have signal or the venue Wi-Fi. The hunt is then saved on this phone, so tags and puzzles still open in spots with no signal. Use this same browser for the whole hunt.</span>
        <AgreeTerms />
        <button className="btn big" disabled={busy} onClick={() => void begin()}>{busy ? 'Joining…' : mode === 'rejoin' ? 'Carry on' : 'Begin the hunt'}</button>
        <PrivacyLink />
        {offerInstall ? (
          <div className="col" style={{ alignItems: 'center', gap: 6 }}>
            <InstallButton className="ghost" label="Install the hunt app" />
            <div className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>Optional. Install first, then join in the app: it opens full screen from your home screen. Or just play in this browser.</div>
          </div>
        ) : (
          <div className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>You’re in the installed hunt app. Scan checkpoint codes from its Scan tab.</div>
        )}
      </div>
    </Phone>
  );
}

/** The code that lets a player carry on from another phone or browser. */
export function RejoinCode({ code }: { code: string }) {
  return (
    <span className="small muted" style={{ lineHeight: 1.45 }}>
      {isSoloCode(code)
        ? <>Changing phone or browser? Join again with the same name and the starter key, and you carry on where you left off.</>
        : <>Changing phone or browser? Carry on with your team code <b style={{ color: 'var(--ink)', letterSpacing: '.06em', userSelect: 'all' }}>{code}</b>.</>}
    </span>
  );
}

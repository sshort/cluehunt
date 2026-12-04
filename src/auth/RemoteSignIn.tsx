import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Qr } from '../components/Qr';
import { api, type Organiser } from '../shared/api';

type Pair = Awaited<ReturnType<typeof api.startRemoteSignIn>>;

/** The TV keeps the verifier locally. Only its QR link and display code are shown. */
export function RemoteSignInTv({ onSignedIn }: { onSignedIn: () => void }) {
  const [pair, setPair] = useState<Pair | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    setPair(null);
    setMessage('');
    try { setPair(await api.startRemoteSignIn()); }
    catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!pair) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!active) return;
      if (Date.now() >= new Date(pair.expiresAt).getTime()) {
        setPair(null);
        setMessage('The code expired. Start again.');
        return;
      }
      try {
        const result = await api.claimRemoteSignIn(pair.id, pair.verifier);
        if (!active) return;
        if (result.status === 'approved') { onSignedIn(); return; }
        if (result.status === 'expired') {
          setPair(null);
          setMessage('The code expired. Start again.');
          return;
        }
      } catch { /* Brief connection interruptions can recover before expiry. */ }
      if (active) timer = setTimeout(() => void poll(), 2500);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [pair, onSignedIn]);
  const url = pair ? `${location.origin}/account/remote/${encodeURIComponent(pair.id)}` : '';
  return <div className="col" style={{ gap: 12, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
    <h2 style={{ fontSize: 18 }}>Sign in with your phone</h2>
    {!pair ? <button className="btn" type="button" onClick={() => void start()} disabled={busy}>{busy ? 'Preparing…' : 'Show phone sign-in QR'}</button> : <>
      <p className="small muted">Scan this QR on your phone, sign in there, and check that the code matches before approving.</p>
      <Qr text={url} size={220} label="QR link to approve sign-in on this TV" />
      <strong style={{ fontSize: 32, letterSpacing: 4 }}>{pair.displayCode}</strong>
      <span className="small muted">Expires in 5 minutes. Keep this screen open.</span>
      <button className="mini" type="button" onClick={() => void start()}>New code</button>
    </>}
    {message && <p className="err small" role="alert">{message}</p>}
  </div>;
}

export function RemoteSignInPhone() {
  const { id = '' } = useParams();
  const [info, setInfo] = useState<{ displayCode: string; approved: boolean } | null>(null);
  const [who, setWho] = useState<Organiser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api.remoteSignInInfo(id).then(setInfo, (err) => setMessage(err.message));
    void api.me().then((r) => setWho(r.organiser), () => setWho(null));
  }, [id]);
  const login = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try { setWho((await api.login(email.trim(), password)).organiser); setPassword(''); }
    catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  const approve = async () => {
    setBusy(true); setMessage('');
    try { await api.approveRemoteSignIn(id); setInfo((old) => old && { ...old, approved: true }); }
    catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <main className="desk-main" style={{ maxWidth: 520, margin: '0 auto', padding: '40px 20px' }}>
    <section className="card r16 col" style={{ gap: 14 }}>
      <Link to="/">← Home</Link>
      <h1 className="display" style={{ fontSize: 28 }}>Sign in on your TV</h1>
      {info && <>
        <p>Check that this code matches the one on your TV:</p>
        <strong style={{ fontSize: 32, letterSpacing: 4 }}>{info.displayCode}</strong>
      </>}
      {info?.approved ? <p className="note" role="status">Approved. Your TV will sign in shortly. You can close this page.</p>
        : info && !who ? <form className="col" style={{ gap: 10 }} onSubmit={(event) => void login(event)}>
          <p className="small muted">Sign in to your organiser account on this phone to approve the TV.</p>
          <label className="lbl">Email<input className="fld" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="lbl">Password<input className="fld" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="btn" disabled={busy}>Sign in</button>
        </form> : info && who && <>
          <p className="small muted">Approve as {who.name || who.email}. The TV will get its own organiser session.</p>
          <button className="btn" disabled={busy} onClick={() => void approve()}>Approve this TV</button>
        </>}
      {message && <p className="err" role="alert">{message}</p>}
    </section>
  </main>;
}

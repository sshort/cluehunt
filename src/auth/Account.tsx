import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type Organiser, type PasswordPolicy } from '../shared/api';

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return <main className="desk-main" style={{ maxWidth: 600, margin: '0 auto', padding: '40px 20px' }}>
    <div className="col" style={{ gap: 16 }}>
      <Link to="/build/games" className="small">← Back to games</Link>
      <h1 className="display" style={{ fontSize: 32 }}>{title}</h1>
      {children}
    </div>
  </main>;
}

function usePolicy() {
  const [policy, setPolicy] = useState<PasswordPolicy | null>(null);
  useEffect(() => { void api.passwordPolicy().then(setPolicy).catch(() => {}); }, []);
  return policy;
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.forgotPassword(email);
      setMessage(result.message);
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <Frame title="Forgot your password?">
    <section className="card r16">
      <p className="muted">Enter your organiser email. If it has an account, we’ll send a link to set a new password.</p>
      <form className="col" onSubmit={(event) => void submit(event)}>
        <label className="lbl">Email<input className="fld" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      {message && <div className="note" role="status">{message}</div>}
    </section>
  </Frame>;
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  useEffect(() => { if (token) window.history.replaceState(window.history.state, '', '/account/reset'); }, [token]);
  const policy = usePolicy();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) return setMessage('The passwords do not match.');
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setSaved(true);
      setMessage('Password saved. You can sign in now.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <Frame title="Set a new password">
    <section className="card r16">
      {!token ? <p className="err">This reset link is incomplete. Request a new one.</p> : saved ? <Link to="/build/games" className="btn">Sign in</Link> : <form className="col" onSubmit={(event) => void submit(event)}>
        <p className="muted">The link expires 30 minutes after it was requested and works once.</p>
        <label className="lbl">New password<input className="fld" type="password" autoComplete="new-password" required minLength={policy?.minLength} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label className="lbl">Confirm new password<input className="fld" type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        {policy && <span className="small muted">Use at least {policy.minLength} characters.</span>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>}
      {message && <div className={saved ? 'note' : 'err'} role="status">{message}</div>}
      {!saved && <Link to="/account/forgot" className="small">Request a new link</Link>}
    </section>
  </Frame>;
}

export function AccountSecurity() {
  const [who, setWho] = useState<Organiser | null>(null);
  const policy = usePolicy();
  const [minimum, setMinimum] = useState<number | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.me().then((r) => setWho(r.organiser), () => setWho(null)); }, []);
  useEffect(() => { if (policy) setMinimum(policy.minLength); }, [policy]);
  const change = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) return setMessage('The new passwords do not match.');
    setBusy(true); setMessage('');
    try {
      await api.changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      setMessage('Password changed. Other organiser sessions were signed out.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  const savePolicy = async (event: FormEvent) => {
    event.preventDefault();
    if (minimum === null) return;
    setBusy(true); setMessage('');
    try {
      await api.savePasswordPolicy(minimum);
      setMessage('Password rule saved. It applies when someone next sets a password.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <Frame title="Account security">
    {!who ? <section className="card r16">Sign in under <Link to="/build/games">Builder → Games</Link> to manage your account.</section> : <>
      <section className="card r16">
        <h2>Change your password</h2>
        <span className="small muted">Signed in as {who.email}. Changing your password signs out your other devices.</span>
        <form className="col" onSubmit={(event) => void change(event)}>
          <label className="lbl">Current password<input className="fld" type="password" autoComplete="current-password" required value={current} onChange={(event) => setCurrent(event.target.value)} /></label>
          <label className="lbl">New password<input className="fld" type="password" autoComplete="new-password" required minLength={policy?.minLength} value={next} onChange={(event) => setNext(event.target.value)} /></label>
          <label className="lbl">Confirm new password<input className="fld" type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
          {policy && <span className="small muted">Use at least {policy.minLength} characters.</span>}
          <button className="btn" disabled={busy}>Change password</button>
        </form>
      </section>
      {who.siteAdmin && <section className="card r16">
        <h2>Password rule</h2>
        <p className="small muted">Applies to new and reset passwords. Existing passwords continue to work. The usual minimum is 15 characters; you can lower it for testing.</p>
        <form className="col" onSubmit={(event) => void savePolicy(event)}>
          <label className="lbl">Minimum length<input className="fld" type="number" min={4} max={128} step={1} required value={minimum ?? ''} onChange={(event) => setMinimum(Number(event.target.value))} /></label>
          <button className="btn" disabled={busy || minimum === null}>Save rule</button>
        </form>
      </section>}
      {message && <div className="note" role="status">{message}</div>}
    </>}
  </Frame>;
}

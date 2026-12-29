// Site administrators' second sign-in step (server/secondStep.ts): passkeys and recovery codes on
// Your account, and the "Confirm it's you" card in front of Site settings and support visits.
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type SecondStepInfo } from '../shared/api';
import { describeDevice } from '../shared/deviceLabel';

/** What went wrong, in words: browsers' own passkey errors are for developers. */
function problem(e: unknown): string {
  const err = e as Error & { code?: string };
  if (err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || err.name === 'InvalidStateError') return 'This device already has a passkey here.';
  if (err.name === 'NotAllowedError' || err.name === 'AbortError') return 'The passkey prompt was closed, or timed out. Try again.';
  if (err.name === 'NotSupportedError' || /not supported/i.test(err.message)) return 'This browser can’t use passkeys here. Try another browser or device.';
  return err.message;
}

function useTry() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(problem(e)); } finally { setBusy(false); }
  };
  return { busy, error, attempt };
}

/** Confirm with a passkey, or a recovery code. */
export function ConfirmStep({ onDone }: { onDone: () => void | Promise<void> }) {
  const { busy, error, attempt } = useTry();
  const [byCode, setByCode] = useState(false);
  const [code, setCode] = useState('');
  const passkey = () => attempt(async () => { await api.confirmPasskey(await startAuthentication({ optionsJSON: (await api.confirmOptions()) as never })); await onDone(); });
  const submit = (e: FormEvent) => { e.preventDefault(); void attempt(async () => { await api.confirmCode(code.trim()); await onDone(); }); };
  return <section className="card r16 col" aria-label="Confirm it’s you" style={{ gap: 10 }}>
    <h2>Confirm it’s you</h2>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Administrator settings need your passkey as well as your password. It lasts 12 hours on this device.</span>
    {byCode ? <form className="col" onSubmit={submit}>
      <label className="lbl">Recovery code<input className="fld" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
      <button className="btn" disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Use this code'}</button>
    </form> : <button type="button" className="btn" disabled={busy} onClick={() => void passkey()}>{busy ? 'Waiting for your passkey…' : 'Use your passkey'}</button>}
    <button type="button" className="mini" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => setByCode(!byCode)}>{byCode ? 'Use your passkey instead' : 'Use a recovery code instead'}</button>
    {error && <div className="err" role="alert">{error}</div>}
  </section>;
}

/** Your account → Passkeys, for site administrators. */
export function SecondStep() {
  const [info, setInfo] = useState<SecondStepInfo | null>(null);
  const [password, setPassword] = useState('');
  const [name, setName] = useState(() => describeDevice(navigator.userAgent, navigator.maxTouchPoints));
  const [codes, setCodes] = useState<string[] | null>(null);
  const { busy, error, attempt } = useTry();
  const load = async () => setInfo(await api.secondStep());
  useEffect(() => { void attempt(load); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return error ? <div className="err" role="alert">{error}</div> : null;
  if (info.state === 'needed') return <ConfirmStep onDone={load} />;
  const first = info.passkeys.length === 0;
  const add = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const response = await startRegistration({ optionsJSON: (await api.passkeyOptions(first ? password : undefined)) as never });
      const r = await api.addPasskey(response, name);
      setPassword('');
      if (r.codes) setCodes(r.codes);
      await load();
    });
  };
  const remove = (id: string, label: string) => {
    if (!window.confirm(info.passkeys.length > 1 ? `Remove the passkey “${label}”?` : `Remove “${label}”? It’s your only passkey: administrator settings will open with just your password, support visits will stop, and your recovery codes will be deleted.`)) return;
    void attempt(async () => { await api.removePasskey(id); if (info.passkeys.length === 1) setCodes(null); await load(); });
  };
  const fresh = () => {
    if (window.confirm('Make ten new recovery codes? The old ones stop working.')) void attempt(async () => { setCodes((await api.newRecoveryCodes()).codes); await load(); });
  };
  return <section className="card r16 col" aria-label="Passkeys" style={{ gap: 10 }}>
    <h2>Passkeys</h2>
    <span className="small muted" style={{ lineHeight: 1.5 }}>{first
      ? 'Optional: protect your administrator settings with your fingerprint, face or device PIN. Site settings will then ask for it as well as your password. Only support visits need one.'
      : 'Site settings and support visits ask for one of these as well as your password. Add one on each device you use, so losing one doesn’t lock you out.'}</span>
    {codes && <div className="note col" role="status" style={{ gap: 8, alignItems: 'stretch' }}>
      <b>Your recovery codes: save them now, they won’t be shown again.</b>
      <span className="small">If you lose your passkeys, each code works once instead. Keep them somewhere other than this device.</span>
      <code style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '4px 16px', userSelect: 'all', background: '#fff', padding: '8px 10px', borderRadius: 6 }}>{codes.map((c) => <span key={c}>{c}</span>)}</code>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="mini" onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}>Copy</button>
        <button type="button" className="mini" onClick={() => setCodes(null)}>I’ve saved them</button>
      </div>
    </div>}
    {info.passkeys.map((k) => <div key={k.id} className="row wrap" style={{ gap: 10, alignItems: 'center', fontSize: 14 }}>
      <b className="grow" style={{ minWidth: 140, overflowWrap: 'anywhere' }}>{k.name}</b>
      <span className="small muted">added {new Date(k.createdAt).toLocaleDateString()}{k.lastUsedAt && ` · last used ${new Date(k.lastUsedAt).toLocaleDateString()}`}</span>
      <button type="button" className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Remove ${k.name}`} onClick={() => remove(k.id, k.name)}>Remove</button>
    </div>)}
    {!first && <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
      <span className="small grow" style={{ minWidth: 140, color: info.codesLeft < 3 ? 'var(--brass-text)' : undefined }}>{info.codesLeft} recovery code{info.codesLeft === 1 ? '' : 's'} left</span>
      <button type="button" className="mini" disabled={busy} onClick={fresh}>Make new codes</button>
    </div>}
    <form className="col" onSubmit={add}>
      <label className="lbl">Name for this passkey<input className="fld" maxLength={60} required value={name} onChange={(e) => setName(e.target.value)} /></label>
      {first && <label className="lbl">Your password<input className="fld" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
      <button className={first ? 'btn' : 'btn outline'} disabled={busy}>{busy ? 'Working…' : first ? 'Add a passkey' : 'Add another passkey'}</button>
    </form>
    {error && <div className="err" role="alert">{error}</div>}
  </section>;
}

const HIDE = 'cluehunt.passkeyReminder.hidden';
const hidden = () => { try { return localStorage.getItem(HIDE) === '1'; } catch { return false; } };

/** Site settings' reminder for an administrator with no passkey. Passkeys are optional: "Don't show again" lasts on this device. */
export function PasskeyReminder() {
  const [gone, setGone] = useState(hidden);
  if (gone) return null;
  const hide = () => { setGone(true); try { localStorage.setItem(HIDE, '1'); } catch { /* no storage: until the page reloads */ } };
  return <div className="note spread wrap" role="status" style={{ gap: 10 }}>
    <span className="grow" style={{ minWidth: 200 }}>Your password alone opens these settings. You can <Link to="/account/security">add a passkey</Link> to protect them.</span>
    <button type="button" className="mini" onClick={hide}>Don’t show again</button>
  </div>;
}

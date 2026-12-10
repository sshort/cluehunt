import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type Account, type ApiKeyInfo, type Organiser, type PasswordPolicy } from '../shared/api';
import { passwordProblem, ruleChecks } from '../shared/password';

/** The password rule as a checklist that ticks off while someone types a new password. */
function RuleChecklist({ policy, password }: { policy: PasswordPolicy; password: string }) {
  return <ul className="small" aria-label="Password rule" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 2 }}>
    {ruleChecks(password, policy).map((c) => (
      <li key={c.label} style={{ color: c.ok ? 'var(--green)' : 'var(--muted, #6b6b6b)' }}>{c.ok ? '✓' : '○'} {c.label}</li>
    ))}
  </ul>;
}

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
    const weak = policy && passwordProblem(password, policy);
    if (weak) return setMessage(weak);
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
        {policy && <RuleChecklist policy={policy} password={password} />}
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
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.me().then((r) => setWho(r.organiser), () => setWho(null)); }, []);
  const change = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) return setMessage('The new passwords do not match.');
    const weak = policy && passwordProblem(next, policy);
    if (weak) return setMessage(weak);
    setBusy(true); setMessage('');
    try {
      await api.changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      setMessage('Password changed. Other organiser sessions were signed out.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <Frame title="Your account">
    {!who ? <section className="card r16">Sign in under <Link to="/build/games">Builder → Games</Link> to manage your account.</section> : <>
      <section className="card r16">
        <h2>Change your password</h2>
        <span className="small muted">Signed in as {who.email}. Changing your password signs out your other devices.</span>
        <form className="col" onSubmit={(event) => void change(event)}>
          <label className="lbl">Current password<input className="fld" type="password" autoComplete="current-password" required value={current} onChange={(event) => setCurrent(event.target.value)} /></label>
          <label className="lbl">New password<input className="fld" type="password" autoComplete="new-password" required minLength={policy?.minLength} value={next} onChange={(event) => setNext(event.target.value)} /></label>
          <label className="lbl">Confirm new password<input className="fld" type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
          {policy && <RuleChecklist policy={policy} password={next} />}
          <button className="btn" disabled={busy}>Change password</button>
        </form>
      </section>
      <ApiKeys />
      <section className="card r16">
        <h2>Sign out</h2>
        <span className="small muted">Sign out of the Builder and Games Master on this device. Your other devices stay signed in.</span>
        <button className="btn outline" onClick={() => void api.logout().catch(() => {}).then(() => { setWho(null); setMessage(''); })}>Sign out</button>
      </section>
      {who.siteAdmin && <section className="card r16">
        <h2>Administration</h2>
        <span className="small muted">You’re an administrator: add accounts, set roles and the password rule.</span>
        <Link to="/account/admin" className="btn outline" style={{ textAlign: 'center' }}>Open Administration</Link>
      </section>}
      {message && <div className="note" role="status">{message}</div>}
    </>}
  </Frame>;
}

/**
 * API keys for scripts: read-only (list your games, export them as hunt files), or, when made to,
 * also saving hunts (new games, drafts). Each key is shown once, when it's made; revoke one you no
 * longer use.
 */
function ApiKeys() {
  const [keys, setKeys] = useState<ApiKeyInfo[] | null>(null);
  const [name, setName] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const [fresh, setFresh] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api.apiKeys().then((r) => setKeys(r.keys), (err: Error) => setMessage(err.message));
  useEffect(() => { void load(); }, []);
  const make = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    try {
      const r = await api.createApiKey(name || 'API key', canEdit);
      setFresh(r.key); setName(''); setCanEdit(false);
      await load();
    } catch (err) { setMessage((err as Error).message); }
  };
  const revoke = async (k: ApiKeyInfo) => {
    if (!window.confirm(`Revoke “${k.name}”? Scripts using it stop working.`)) return;
    try { await api.revokeApiKey(k.id); await load(); } catch (err) { setMessage((err as Error).message); }
  };
  const when = (t: string | null) => (t ? new Date(t).toLocaleString() : 'never');
  return <section className="card r16" aria-label="API keys">
    <h2>API keys</h2>
    <span className="small muted" style={{ lineHeight: 1.45 }}>For scripts, such as <code>npm run pull-hunts</code>, which saves your hunts into the code repository. A key reads: it can list and export the games you can open. A key that can also <b>save hunts</b> (for <code>npm run push-hunt</code>) can make games and save drafts of games you can edit, never publish, delete or change who can open them, or touch a live game. Treat a key like a password.</span>
    {fresh && <div className="note col" role="status" style={{ gap: 6, alignItems: 'stretch' }}>
      <b>Your new key: copy it now, it won’t be shown again.</b>
      <code style={{ wordBreak: 'break-all', userSelect: 'all', background: '#fff', padding: '6px 8px', borderRadius: 6 }}>{fresh}</code>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="mini" onClick={() => void navigator.clipboard?.writeText(fresh)}>Copy</button>
        <button type="button" className="mini" onClick={() => setFresh('')}>Done</button>
      </div>
    </div>}
    {keys && keys.length > 0 && <div className="col" style={{ gap: 6 }}>
      {keys.map((k) => <div key={k.id} className="row wrap" style={{ gap: 10, alignItems: 'center', fontSize: 14 }}>
        <b style={{ flex: '1 1 140px' }}>{k.name}</b>
        <code className="small">{k.prefix}…</code>
        <span className="small" style={{ fontWeight: 600, color: k.canEdit ? 'var(--brass-dark)' : 'var(--muted)' }}>{k.canEdit ? 'Reads and saves hunts' : 'Read-only'}</span>
        <span className="small muted">made {when(k.createdAt)} · last used {when(k.lastUsedAt)}</span>
        <button type="button" className="mini" style={{ color: 'var(--error)' }} onClick={() => void revoke(k)}>Revoke</button>
      </div>)}
    </div>}
    <form className="row wrap" style={{ gap: 8 }} onSubmit={(event) => void make(event)}>
      <input className="fld" style={{ flex: '1 1 200px' }} placeholder="What it’s for, e.g. Laptop hunt export" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
      <label className="row small" style={{ gap: 6, alignItems: 'center' }}><input type="checkbox" checked={canEdit} onChange={(event) => setCanEdit(event.target.checked)} /> Can also save hunts</label>
      <button className="btn outline">Make a key</button>
    </form>
    {message && <span className="small err" role="alert">{message}</span>}
  </section>;
}

/** Site administrators: accounts, roles and the password rule. */
export function AccountAdmin() {
  const [who, setWho] = useState<Organiser | null | undefined>(undefined);
  const policy = usePolicy();
  const [rule, setRule] = useState<PasswordPolicy | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.me().then((r) => setWho(r.organiser), () => setWho(null)); }, []);
  useEffect(() => { if (policy) setRule(policy); }, [policy]);
  const savePolicy = async (event: FormEvent) => {
    event.preventDefault();
    if (!rule) return;
    setBusy(true); setMessage('');
    try {
      const { maxLength: _max, ...wanted } = rule;
      setRule(await api.savePasswordPolicy(wanted));
      setMessage('Password rule saved. It applies when someone next sets a password.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <Frame title="Administration">
    {who === undefined ? null : !who?.siteAdmin ? <section className="card r16">Only administrators can manage accounts. <Link to="/account/security">Your account</Link></section> : <>
      <Accounts me={who} />
      <section className="card r16">
        <h2>Password rule</h2>
        <p className="small muted">Applies to new and reset passwords. Existing passwords continue to work. A long password matters more than odd characters: the usual minimum is 15 characters, which you can lower for testing.</p>
        <form className="col" onSubmit={(event) => void savePolicy(event)}>
          <label className="lbl">Minimum length<input className="fld" type="number" min={4} max={128} step={1} required value={rule?.minLength ?? ''} onChange={(event) => rule && setRule({ ...rule, minLength: Number(event.target.value) })} /></label>
          <fieldset className="col" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="lbl" style={{ marginBottom: 6 }}>Must also contain</legend>
            {([
              ['requireLower', 'A lowercase letter (a–z)'],
              ['requireUpper', 'An uppercase letter (A–Z)'],
              ['requireNumber', 'A number (0–9)'],
              ['requireSymbol', 'A symbol or space (such as ! ? # -)'],
            ] as const).map(([k, label]) => (
              <label key={k} className="row" style={{ gap: 8, fontSize: 14 }}>
                <input type="checkbox" checked={!!rule?.[k]} disabled={!rule} onChange={(event) => rule && setRule({ ...rule, [k]: event.target.checked })} />{label}
              </label>
            ))}
          </fieldset>
          <button className="btn" disabled={busy || !rule}>Save rule</button>
        </form>
      </section>
      {message && <div className="note" role="status">{message}</div>}
    </>}
  </Frame>;
}

const ROLE_LABEL = { admin: 'Administrator', organiser: 'Organiser' } as const;
type SiteRole = keyof typeof ROLE_LABEL;
const ROLE_ABOUT = 'Administrators add accounts and set roles and the password rule. Organisers make and run their own games.';

/** Site administrators: every account, its role, and adding new ones. */
function Accounts({ me }: { me: Organiser }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<SiteRole>('organiser');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const load = () => api.accounts().then((r) => setAccounts(r.accounts), (err) => setMessage({ ok: false, text: (err as Error).message }));
  useEffect(() => { void load(); }, []);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setMessage(null);
    try {
      const r = await api.addAccount(email.trim(), name.trim(), role === 'admin');
      setMessage(r.emailed
        ? { ok: true, text: `Added ${r.organiser.email} as ${ROLE_LABEL[role].toLowerCase()}. They’ve been emailed a link to set their password (it lasts 30 minutes; after that they can use “Forgot your password?”).` }
        : { ok: true, text: `Added ${r.organiser.email}, but the email couldn’t be sent. Give them this one-use link to set their password within 30 minutes:`, link: r.setupLink });
      setEmail(''); setName(''); setRole('organiser');
      await load();
    } catch (err) { setMessage({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  };
  const changeRole = async (a: Account, next: SiteRole) => {
    if (a.id === me.id && next !== 'admin' && !confirm('Stop being an administrator? You won’t be able to manage accounts any more.')) return;
    setBusy(true); setMessage(null);
    try {
      const r = await api.setAccountRole(a.id, next === 'admin');
      if (a.id === me.id && next !== 'admin') return window.location.reload();
      setAccounts(r.accounts);
    } catch (err) { setMessage({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  };

  return <>
    <section className="card r16" aria-label="Accounts">
      <h2>Accounts</h2>
      <p className="small muted">{ROLE_ABOUT}</p>
      {!accounts ? <span className="small muted">Loading…</span> : <div className="col" style={{ gap: 0 }}>
        {accounts.map((a) => (
          <div key={a.id} className="row" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <span className="col grow" style={{ gap: 1, minWidth: 180 }}>
              <b style={{ fontWeight: 600 }}>{a.name || a.email}{a.id === me.id && <span className="small muted"> (you)</span>}</b>
              <span className="small muted">{a.name ? `${a.email} · ` : ''}{a.games} game{a.games === 1 ? '' : 's'} · added {new Date(a.createdAt).toLocaleDateString()}</span>
            </span>
            <select className="fld sm" aria-label={`Role for ${a.email}`} value={a.siteAdmin ? 'admin' : 'organiser'} disabled={busy} onChange={(e) => void changeRole(a, e.target.value as SiteRole)} style={{ width: 'auto' }}>
              {(Object.keys(ROLE_LABEL) as SiteRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </div>
        ))}
      </div>}
    </section>
    <section className="card r16" aria-label="Add an account">
      <h2>Add an account</h2>
      <p className="small muted">They get an email with a link to set their own password. Then they sign in under Builder → Games.</p>
      <form className="col" onSubmit={(event) => void add(event)}>
        <label className="lbl">Email<input className="fld" type="email" autoComplete="off" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="lbl">Name (optional)<input className="fld" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="lbl">Role
          <select className="fld" value={role} onChange={(event) => setRole(event.target.value as SiteRole)}>
            {(Object.keys(ROLE_LABEL) as SiteRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        <button className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add account'}</button>
      </form>
      {message && <div className={message.ok ? 'note' : 'err'} role="status" style={{ display: 'block' }}>
        <div>{message.text}</div>
        {message.link && <div className="col" style={{ gap: 8, marginTop: 8 }}>
          <input className="fld sm" style={{ width: '100%' }} readOnly value={message.link} onFocus={(e) => e.target.select()} aria-label="Password setup link" />
          <button type="button" className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => void navigator.clipboard?.writeText(message.link!)}>Copy</button>
        </div>}
      </div>}
    </section>
  </>;
}

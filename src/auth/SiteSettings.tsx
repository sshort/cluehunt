// Site settings, for site administrators: what applies to every game on this server. Accounts and
// their roles, the password rule, and the messages every game shares (the Games Master's standard
// messages and players' help choices). One page with a tab each: /account/admin[/organisations|/games|/password|/messages|/privacy|/reports|/activity].
import { SideTabs } from '../components/SideTabs';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { useUnsaved } from '../components/Unsaved';
import { Reports } from '../components/Reports';
import { api, type Account, type Organiser, type PasswordPolicy } from '../shared/api';
import { HELP_KINDS, SITE_MESSAGE_LIMITS, type HelpChoices, type SiteMessages } from '../shared/messages';
import { setSiteMessages } from '../shared/siteMessages';
import { cleanPrivacy, PRIVACY_LIMITS, privacyProblem, type PrivacySettings } from '../shared/privacy';
import { sameJson } from '../shared/sameJson';
import { signInPath } from '../shared/signIn';
import type { QuickMessage, QuickMessageFor } from '../shared/types';
import { ActivityLog } from './Activity';
import { SiteGames, SiteOrgs } from './Oversight';
import { Frame, usePolicy } from './Account';
import { ConfirmStep, PasskeyReminder } from './SecondStep';

const TABS = [
  { path: '', label: 'Accounts' },
  { path: 'organisations', label: 'Organisations' },
  { path: 'games', label: 'Games' },
  { path: 'password', label: 'Password rule' },
  { path: 'messages', label: 'Messages' },
  { path: 'privacy', label: 'Privacy' },
  { path: 'reports', label: 'Reports' },
  { path: 'activity', label: 'Activity' },
] as const;

/** Site settings: accounts, the password rule and the shared messages, a tab each. */
export function SiteSettings() {
  const { tab = '' } = useParams();
  const here = useLocation();
  const [who, setWho] = useState<Organiser | null | undefined>(undefined);
  const check = () => api.me().then((r) => setWho(r.organiser), () => setWho(null));
  useEffect(() => { void check(); }, []);
  return <Frame title="Site settings" width={tab === 'messages' ? 860 : 680}>
    {who === undefined ? null : who === null ? <section className="card r16"><span>Sign in to open site settings. <Link to={signInPath(here)}>Sign in</Link></span></section> : who.secondStep === 'needed' ? <ConfirmStep onDone={check} /> : !who.siteAdmin ? <section className="card r16">Only site administrators can change site settings. <Link to="/account/security">Your account</Link></section> : <>
      <SideTabs label="Site settings" className="tabs">
        {TABS.map((t) => <NavLink key={t.path} end to={`/account/admin${t.path ? `/${t.path}` : ''}`}>{t.label}</NavLink>)}
      </SideTabs>
      {who.secondStep === 'none' && <PasskeyReminder />}
      {tab === 'password' ? <PasswordRuleTab /> : tab === 'messages' ? <MessagesTab /> : tab === 'privacy' ? <PrivacyTab /> : tab === 'reports' ? <Reports /> : tab === 'organisations' ? <SiteOrgs /> : tab === 'games' ? <SiteGames /> : tab === 'activity' ? <ActivityLog orgId={null} /> : <Accounts me={who} />}
    </>}
  </Frame>;
}

/** Who runs the site, as the privacy notice, Help and About show it. */
function PrivacyTab() {
  const [saved, setSaved] = useState<PrivacySettings | null>(null);
  const [p, setP] = useState<PrivacySettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { api.sitePrivacy().then((r) => { setSaved(r); setP(r); }, (e) => setNote({ ok: false, text: (e as Error).message })); }, []);
  const changed = !!p && !!saved && !sameJson(cleanPrivacy(p), saved);
  useUnsaved(changed);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!p) return;
    const clean = cleanPrivacy(p);
    const wrong = privacyProblem(clean);
    if (wrong) return setNote({ ok: false, text: wrong });
    setBusy(true); setNote(null);
    try { const r = await api.saveSitePrivacy(clean); setSaved(r); setP(r); setNote({ ok: true, text: 'Saved. The privacy notice shows it now.' }); }
    catch (err) { setNote({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  };
  return <section className="card r16 col" aria-label="Privacy" style={{ gap: 12 }}>
    <h2 style={{ fontSize: 16, fontWeight: 600 }}>Who runs this site</h2>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Anyone can see these, signed in or not: they’re in the <a href="/privacy" target="_blank" rel="noopener">privacy notice</a>, Terms, Support, Help and About. Problems players report are emailed here too. The rest of the notice says what the app does, so it isn’t edited here.</span>
    {p && saved && !saved.contactEmail && <div className="note small" style={{ display: 'block' }}>Not filled in yet, so the notice tells people to ask whoever invited them.</div>}
    {p && <form className="col" style={{ gap: 12 }} onSubmit={(e) => void save(e)}>
      <label className="lbl">Name of the person or group<input className="fld" required maxLength={PRIVACY_LIMITS.operatorName} value={p.operatorName} onChange={(e) => setP({ ...p, operatorName: e.target.value })} /></label>
      <label className="lbl">Contact email<input className="fld" type="email" required maxLength={PRIVACY_LIMITS.contactEmail} value={p.contactEmail} onChange={(e) => setP({ ...p, contactEmail: e.target.value })} /></label>
      <label className="lbl">When details are removed<textarea className="fld" required rows={4} maxLength={PRIVACY_LIMITS.deletionNote} value={p.deletionNote} style={{ fontSize: 14 }} onChange={(e) => setP({ ...p, deletionNote: e.target.value })} /></label>
      <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy || !changed}>{busy ? 'Saving…' : 'Save'}</button>
    </form>}
    {note && <div className={note.ok ? 'note' : 'err'} role="status" style={{ display: 'block' }}>{note.text}</div>}
  </section>;
}

/** The password rule for new and reset passwords. */
function PasswordRuleTab() {
  const policy = usePolicy();
  const [rule, setRule] = useState<PasswordPolicy | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<PasswordPolicy | null>(null);
  useEffect(() => { if (policy) { setRule(policy); setSaved(policy); } }, [policy]);
  useUnsaved(!!rule && !!saved && !sameJson(rule, saved));
  const savePolicy = async (event: FormEvent) => {
    event.preventDefault();
    if (!rule) return;
    setBusy(true); setMessage('');
    try {
      const { maxLength: _max, ...wanted } = rule;
      const now = await api.savePasswordPolicy(wanted);
      setRule(now); setSaved(now);
      setMessage('Password rule saved. It applies when someone next sets a password.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); }
  };
  return <>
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
  </>;
}

/* ---------------- messages every game shares ---------------- */

const newId = () => `site-${Math.random().toString(36).slice(2, 8)}`;
const lines = (xs: string[]) => xs.join('\n');
const unlines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);

/** The standard Games Master messages and players' help choices, for every game. */
function MessagesTab() {
  const [saved, setSaved] = useState<(SiteMessages & { builtIn: boolean }) | null>(null);
  const [draft, setDraft] = useState<SiteMessages | null>(null);
  // Help choices are edited as text, one per line, and turned into lists when saved.
  const [help, setHelp] = useState<Record<keyof HelpChoices, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const take = (m: SiteMessages & { builtIn: boolean }) => {
    setSaved(m);
    setDraft({ standard: m.standard, help: m.help });
    setHelp(Object.fromEntries(HELP_KINDS.map(({ key }) => [key, lines(m.help[key])])) as Record<keyof HelpChoices, string>);
    setSiteMessages(m);
  };
  const wanted: SiteMessages | null = draft && help && { standard: draft.standard, help: Object.fromEntries(HELP_KINDS.map(({ key }) => [key, unlines(help[key])])) as unknown as HelpChoices };
  const changed = !!wanted && !!saved && !sameJson(wanted, { standard: saved.standard, help: saved.help });
  useUnsaved(changed);
  useEffect(() => { void api.siteMessages().then(take, (err) => setNote({ ok: false, text: (err as Error).message })); }, []);
  if (!draft || !help || !saved || !wanted) return note ? <div className="err" role="status">{note.text}</div> : <span className="small muted">Loading…</span>;

  const edit = (id: string, fn: (m: QuickMessage) => QuickMessage) => setDraft({ ...draft, standard: draft.standard.map((m) => (m.id === id ? fn(m) : m)) });
  const save = async (m: SiteMessages | null) => {
    setBusy(true); setNote(null);
    try {
      const r = await api.saveSiteMessages(m);
      take(r);
      setNote({ ok: true, text: r.builtIn ? 'Using the built-in messages.' : 'Saved. Games Masters and players get them the next time their page loads.' });
    } catch (err) { setNote({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  };
  const group = (f: QuickMessageFor, title: string, about: string) => {
    const items = draft.standard.filter((m) => m.for === f);
    return (
      <section className="card r16 col" aria-label={title} style={{ gap: 10 }}>
        <div className="spread wrap"><h2 style={{ fontSize: 16, fontWeight: 600 }}>{title}</h2>
          <button className="ghost" disabled={draft.standard.length >= SITE_MESSAGE_LIMITS.standard} onClick={() => setDraft({ ...draft, standard: [...draft.standard, { id: newId(), for: f, label: '', text: '' }] })}>+ Add message</button></div>
        <span className="small muted" style={{ lineHeight: 1.45 }}>{about}</span>
        {items.length === 0 && <span className="small muted">None.</span>}
        {items.map((m) => (
          <div key={m.id} className="row wrap" style={{ gap: 8, alignItems: 'flex-start', paddingTop: 8, borderTop: '1px solid var(--line)' }}>
            <input className="fld sm" aria-label="Button label" placeholder="Button label" maxLength={SITE_MESSAGE_LIMITS.label} value={m.label} style={{ flex: '0 1 180px' }} onChange={(e) => edit(m.id, (x) => ({ ...x, label: e.target.value }))} />
            <textarea className="fld" aria-label={`Text of ${m.label || 'the message'}`} placeholder="The message" rows={2} maxLength={SITE_MESSAGE_LIMITS.text} value={m.text} style={{ flex: '1 1 340px', fontSize: 14, padding: '8px 12px' }} onChange={(e) => edit(m.id, (x) => ({ ...x, text: e.target.value }))} />
            <button className="mini" style={{ color: 'var(--error)' }} aria-label={`Remove ${m.label || 'this message'}`} onClick={() => setDraft({ ...draft, standard: draft.standard.filter((x) => x.id !== m.id) })}>Remove</button>
          </div>
        ))}
      </section>
    );
  };
  return <>
    <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>Every game on this server has these, alongside the messages each game adds on its own Builder → Messages tab. Games Masters and players can edit a message before sending it. A message with no text is dropped when you save.</p>
    {group('team', 'Standard replies to one team', 'In the Games Master’s Message dialog for a team. {team} becomes the team’s name and {checkpoint} its current checkpoint.')}
    {group('all', 'Standard announcements', 'Above the Games Master’s Announcement box, to send now or schedule.')}
    <section className="card r16 col" aria-label="Players’ help choices" style={{ gap: 10 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Players’ help choices</h2>
      <span className="small muted" style={{ lineHeight: 1.45 }}>What players can pick when they message the Games Master for help, one per line. At a checkpoint they see the first “any checkpoint” choice, then the ones for that kind of checkpoint, then the rest.</span>
      {HELP_KINDS.map(({ key, label }) => (
        <label key={key} className="lbl">{label}
          <textarea className="fld" rows={Math.max(2, unlines(help[key]).length + 1)} value={help[key]} style={{ fontSize: 14 }} onChange={(e) => setHelp({ ...help, [key]: e.target.value })} />
        </label>
      ))}
    </section>
    <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
      <button className="btn" disabled={busy || !changed} onClick={() => void save(wanted)}>{busy ? 'Saving…' : 'Save messages'}</button>
      {changed && <button className="ghost" disabled={busy} onClick={() => take(saved)}>Discard changes</button>}
      <span className="grow" />
      <span className="small muted">{saved.builtIn ? 'Using the built-in messages' : 'Changed from the built-in messages'}</span>
      {!saved.builtIn && <button className="mini" disabled={busy} onClick={() => confirm('Go back to the built-in messages? Your changes to the shared messages are lost.') && void save(null)}>Use the built-in messages</button>}
    </div>
    {note && <div className={note.ok ? 'note' : 'err'} role="status" style={{ display: 'block' }}>{note.text}</div>}
  </>;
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
  const [told, setTold] = useState<{ ok: boolean; text: string } | null>(null); // about the list, beside it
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

  const act = async (fn: () => Promise<string>) => {
    setBusy(true); setTold(null);
    try { setTold({ ok: true, text: await fn() }); }
    catch (err) { setTold({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  };
  const suspend = (a: Account) => {
    if (!a.suspended && !confirm(`Suspend ${a.email}? They’re signed out everywhere, can’t sign in, and their API keys stop. Their games carry on for players and for anyone else on them.`)) return;
    void act(async () => { setAccounts((await api.suspendAccount(a.id, !a.suspended)).accounts); return a.suspended ? `${a.email} can sign in again.` : `${a.email} is suspended.`; });
  };
  const changeEmail = (a: Account) => {
    const next = prompt(`New email for ${a.name || a.email}? Their games and roles stay. ${a.id === me.id ? 'You’ll sign in with it from now on.' : 'They’re signed out, and get a link at the new address to set a password. The old address gets a note.'}`, a.email)?.trim();
    if (!next || next === a.email) return;
    void act(async () => {
      const r = await api.changeAccountEmail(a.id, next);
      setAccounts(r.accounts);
      return a.id === me.id ? `You now sign in as ${next}.` : r.emailed ? `Changed to ${next}. They’ve been emailed a link to set their password (it lasts 30 minutes).` : r.setupLink ? `Changed to ${next}, but the email couldn’t be sent. Give them this one-use link within 30 minutes: ${r.setupLink}` : `Changed to ${next}.`;
    });
  };
  const signOut = (a: Account) => {
    if (!confirm(a.id === me.id ? 'Sign out your other devices?' : `Sign ${a.email} out on every device? They can sign in again with their password.`)) return;
    void act(async () => { await api.signOutAccount(a.id); return a.id === me.id ? 'Your other devices are signed out.' : `${a.email} is signed out everywhere.`; });
  };

  return <>
    <section className="card r16" aria-label="Accounts">
      <h2>Accounts</h2>
      <p className="small muted">{ROLE_ABOUT}</p>
      {!accounts ? <span className="small muted">Loading…</span> : <div className="col" style={{ gap: 0 }}>
        {accounts.map((a) => (
          <div key={a.id} className="row" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <span className="col grow" style={{ gap: 1, minWidth: 180 }}>
              <b style={{ fontWeight: 600 }}>{a.name || a.email}{a.id === me.id && <span className="small muted"> (you)</span>}{a.suspended && <span className="small err"> suspended</span>}</b>
              <span className="small muted">{a.name ? `${a.email} · ` : ''}{a.games} game{a.games === 1 ? '' : 's'} · {a.lastSignInAt ? `last signed in ${new Date(a.lastSignInAt).toLocaleDateString()}` : 'never signed in'}</span>
            </span>
            <select className="fld sm" aria-label={`Role for ${a.email}`} value={a.siteAdmin ? 'admin' : 'organiser'} disabled={busy} onChange={(e) => void changeRole(a, e.target.value as SiteRole)} style={{ width: 'auto' }}>
              {(Object.keys(ROLE_LABEL) as SiteRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <button type="button" className="mini" disabled={busy} aria-label={`Change the email of ${a.email}`} onClick={() => changeEmail(a)}>Email</button>
            <button type="button" className="mini" disabled={busy} aria-label={`Sign out ${a.email} everywhere`} onClick={() => signOut(a)}>Sign out</button>
            {a.id !== me.id && <button type="button" className="mini" style={a.suspended ? undefined : { color: 'var(--error)' }} disabled={busy} aria-label={`${a.suspended ? 'End the suspension of' : 'Suspend'} ${a.email}`} onClick={() => suspend(a)}>{a.suspended ? 'End suspension' : 'Suspend'}</button>}
          </div>
        ))}
      </div>}
      {told && <div className={told.ok ? 'note' : 'err'} role="status" style={{ overflowWrap: 'anywhere' }}>{told.text}</div>}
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

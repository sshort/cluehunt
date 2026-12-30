// Your organisation (/account/organisation[/settings|/data|/activity], a tab each): its people and their
// roles, the guests on its games, and email invites; its name and rules; players and its data. For its admins, and site administrators. And the page an invite's link opens
// (/account/invite), which signs in or makes the account and joins.
import { PrivacyLink } from '../Info';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SideTabs } from '../components/SideTabs';
import { okToLeave, useUnsaved } from '../components/Unsaved';
import { signInPath } from '../shared/signIn';
import { api, ApiFailure, pickedOrg, type Invite, type Invited, type InviteInfo, type MyOrg, type OrgDetail, type OrgRole } from '../shared/api';
import { buildPath, gmPath } from '../shared/slug';
import { usageLines, type Limits, type Usage } from '../shared/limits';
import { YOUNG_DAYS_MAX, type FoundPlayer, type SecondAdult, type YoungSettings } from '../shared/young';
import { passwordProblem } from '../shared/password';
import { ActivityLog } from './Activity';
import { Frame, RuleChecklist, usePolicy } from './Account';
import { useOrganiser } from './organiser';

const ROLE: Record<string, string> = { admin: 'Organisation admin', member: 'Member', guest: 'Guest', owner: 'Owner', editor: 'Editor', gm: 'Games Master', crew: 'Setup' };

export interface Told { ok: boolean; text: string; link?: string }
/** What to say after sending an invite. */
export const invitedMessage = (r: Invited): Told => r.emailed
  ? { ok: true, text: `Invite sent to ${r.invited}. The link lasts 7 days.` }
  : { ok: false, text: `The invite for ${r.invited} is saved, but the email couldn’t be sent. ${r.link ? 'Give them this link:' : 'Try Send again in a few minutes.'}`, link: r.link };

export function ToldNote({ told }: { told: Told }) {
  return <div className={told.ok ? 'note' : 'err'} role="status" style={{ display: 'block' }}>
    <div>{told.text}</div>
    {told.link && <input className="fld sm" style={{ width: '100%', marginTop: 8 }} readOnly value={told.link} onFocus={(e) => e.target.select()} aria-label="Invite link" />}
  </div>;
}

/** The young people setting: on or off, and its two choices. */
function Young({ d, busy, save }: { d: OrgDetail; busy: boolean; save: (y: Partial<YoungSettings>) => void }) {
  const [on, setOn] = useState(d.young.on);
  const [second, setSecond] = useState(d.young.second);
  const [days, setDays] = useState(String(d.young.days));
  const changed = on !== d.young.on || second !== d.young.second || Number(days) !== d.young.days;
  useUnsaved(changed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (on && (!d.young.on || Number(days) < d.young.days) && !confirm(`Players’ names, messages and locations will be erased from every team that’s been quiet for ${days} days, in every hunt ${d.org.name} has. That starts within 12 hours, includes past results, and can’t be undone. Carry on?`)) return;
    save({ on, second, days: Number(days) });
  };
  return <section className="card r16 col" aria-label="Young people" style={{ gap: 12 }}>
    <h2>Young people</h2>
    <span className="small muted" style={{ lineHeight: 1.5 }}>For Scouts, schools and youth groups. Accounts are for adults; young people are the players, and never need one. When it’s on: players are asked for a nickname, nobody plays alone, and phones share where they are only if an admin allows it for that hunt.</span>
    <form className="col" style={{ gap: 12 }} onSubmit={submit}>
      <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={on} disabled={busy} onChange={(e) => setOn(e.target.checked)} /><span>{d.org.name}’s hunts are for young people</span></label>
      {on && <>
        <label className="lbl">If only one adult can run a hunt<select className="fld" value={second} onChange={(e) => setSecond(e.target.value as SecondAdult)}><option value="block">Don’t let it start</option><option value="warn">Warn, but let it start</option></select></label>
        <label className="lbl">Erase names, messages and locations after a team has been quiet for (days)<input className="fld" type="number" inputMode="numeric" required min={1} max={YOUNG_DAYS_MAX} step={1} value={days} onChange={(e) => setDays(e.target.value)} /></label>
      </>}
      <button className="btn outline" style={{ alignSelf: 'flex-start' }} disabled={busy || !changed}>Save</button>
    </form>
  </section>;
}

/** Find one player by name and erase them, when they or a parent asks. */
function FindPlayer({ orgId }: { orgId: string }) {
  const [name, setName] = useState('');
  const [found, setFound] = useState<FoundPlayer[] | null>(null);
  const [told, setTold] = useState<Told | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<Told | null>) => {
    setBusy(true); setTold(null);
    try { const t = await fn(); setFound((await api.findPlayers(orgId, name)).players); setTold(t); }
    catch (e) { setTold({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  return <section className="card r16 col" aria-label="Find a player" style={{ gap: 12 }}>
    <h2>Find a player</h2>
    <span className="small muted" style={{ lineHeight: 1.5 }}>If a player, or their parent, asks you to erase them. It removes their name, messages and location; their team’s score stays. Announcements sent to everyone aren’t changed.</span>
    <form className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void act(async () => null); }}>
      <label className="lbl grow" style={{ minWidth: 180 }}>Player’s name<input className="fld" autoComplete="off" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <button className="btn outline" disabled={busy}>Find</button>
    </form>
    {found?.length === 0 && <span className="small muted">Nobody by that name.</span>}
    {found?.map((p, i) => <div key={`${p.gameId}${p.playerId ?? p.run}${i}`} className="spread wrap" style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <span className="col grow" style={{ gap: 1, minWidth: 180 }}><b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{p.name}</b><span className="small muted">{p.game} · {p.team}{p.run !== undefined && ' · past results'} · {new Date(p.at).toLocaleDateString()}</span></span>
      <button type="button" className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Erase ${p.name} from ${p.game}`} onClick={() => confirm(`Erase ${p.name} from ${p.game}? This can’t be undone. If they’re playing now, their phone is signed out.`) && void act(async () => { await api.erasePlayer(orgId, p); return { ok: true, text: 'Erased.' }; })}>Erase</button>
    </div>)}
    {told && <ToldNote told={told} />}
  </section>;
}

/** What an organisation has, out of its limits; nearly full and full stand out. */
export const UsageText = ({ usage, limits }: { usage: Usage; limits: Limits }) => <>{usageLines(usage, limits).map((l, i) => (
  <span key={i}>{i > 0 && ' · '}<span style={l.near ? { color: l.full ? 'var(--error)' : 'var(--brass-text)', fontWeight: 600 } : undefined}>{l.text}{l.full && ' (full)'}</span></span>
))}</>;

/** Invites waiting to be accepted, to send again or cancel. */
export function InviteList({ invites, busy, onResend, onCancel }: { invites: Invite[]; busy: boolean; onResend: (i: Invite) => void; onCancel: (i: Invite) => void }) {
  return <div className="col" style={{ gap: 0 }}>
    {invites.map((i) => (
      <div key={i.id} className="row wrap" style={{ gap: 10, padding: '8px 0', alignItems: 'center', borderTop: '1px solid var(--line)' }}>
        <span className="col grow" style={{ gap: 1, minWidth: 200 }}>
          <b style={{ fontWeight: 600, fontSize: 14, overflowWrap: 'anywhere' }}>{i.email}</b>
          <span className="small muted">{ROLE[i.role] ?? i.role}{i.gameTitle && ` on ${i.gameTitle}`} · {i.expired ? 'expired' : `until ${new Date(i.expiresAt).toLocaleDateString()}`}{i.invitedBy && ` · invited by ${i.invitedBy}`}</span>
        </span>
        <button type="button" className="mini" disabled={busy} aria-label={`Send ${i.email} the invite again`} onClick={() => onResend(i)}>Send again</button>
        <button type="button" className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Cancel the invite for ${i.email}`} onClick={() => confirm(`Cancel the invite for ${i.email}? Their link stops working.`) && onCancel(i)}>Cancel</button>
      </div>
    ))}
  </div>;
}

const TABS = [['', 'People'], ['settings', 'Settings'], ['data', 'Players and data'], ['activity', 'Activity']] as const;

export function OrganisationPage() {
  const { tab = '' } = useParams();
  const [orgs, setOrgs] = useState<MyOrg[] | null>(null);
  const [params] = useSearchParams();
  const here = useLocation();
  const [id, setId] = useState(() => params.get('id') ?? ''); // from Site settings → Organisations
  const [error, setError] = useState('');
  const load = () => api.orgs().then((r) => { setOrgs(r.orgs); setId((was) => was || (r.orgs.find((o) => o.id === pickedOrg.get()) ?? r.orgs.find((o) => o.role === 'admin') ?? r.orgs[0])?.id || ''); }, (e) => setError((e as Error).message));
  useEffect(() => { void load(); }, []);
  return <Frame title="Organisation">
    {error ? <div className="err" role="status">{error} <Link to={signInPath(here)}>Sign in</Link></div>
      : !orgs ? <span className="small muted">Loading…</span>
      : !id ? <section className="card r16">Only an organisation’s admins can manage it. <Link to="/account/security">Your account</Link></section> : <>
        {orgs.length > 1 && <label className="lbl">Organisation<select className="fld" value={id} onChange={(e) => { if (okToLeave()) setId(e.target.value); }}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
        {/* The address keeps which organisation, so a tab reloads or opens in a new window on the same one. */}
        <SideTabs label="Organisation" className="tabs">
          {TABS.map(([k, label]) => <NavLink key={k} end to={{ pathname: `/account/organisation${k && `/${k}`}`, search: orgs.length > 1 || params.has('id') ? `?id=${encodeURIComponent(id)}` : '' }}>{label}</NavLink>)}
        </SideTabs>
        <Manage key={id} id={id} tab={tab} onRenamed={() => void load()} />
        {tab === 'activity' && <ActivityLog orgId={id} />}
      </>}
  </Frame>;
}

/** The organisation's name, with its own Save. */
function OrgName({ name: saved, busy, save }: { name: string; busy: boolean; save: (name: string) => void }) {
  const [name, setName] = useState(saved);
  const changed = name.trim() !== saved;
  useUnsaved(changed);
  return <form className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); save(name.trim()); }}>
    <label className="lbl" style={{ flex: '1 1 220px' }}>Name<input className="fld" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <button className="ghost" disabled={busy || !name.trim() || !changed}>Save name</button>
  </form>;
}

function Manage({ id, tab, onRenamed }: { id: string; tab: string; onRenamed: () => void }) {
  const [d, setD] = useState<OrgDetail | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('member');
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<Told | null>(null);
  useEffect(() => { setTold((t) => (d ? null : t)); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = async () => { const r = await api.orgDetail(id); setD(r); };
  useEffect(() => { load().catch((e) => setTold({ ok: false, text: (e as Error).message })); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn: () => Promise<Told>) => {
    setBusy(true); setTold(null);
    try { const t = await fn(); await load(); setTold(t); return true; }
    catch (e) { setTold({ ok: false, text: (e as Error).message }); return false; }
    finally { setBusy(false); }
  };
  if (!d) return told ? <ToldNote told={told} /> : <span className="small muted">Loading…</span>;
  const invite = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(async () => invitedMessage(await api.inviteToOrg(id, email.trim(), role)))) { setEmail(''); setRole('member'); }
  };
  const changeRole = (p: OrgDetail['people'][number], next: OrgRole) => {
    const who = p.name || p.email;
    if (next === 'admin' && !confirm(`Make ${p.id === d.you ? 'yourself' : who} an admin of ${d.org.name}? Admins can open every game in it, answers included, and manage its people.`)) return;
    if (p.id === d.you && next === 'member' && !confirm('Stop being an admin? You’ll only see the games you’re on.')) return;
    void run(async () => { await api.setOrgRole(id, p.id, next); return { ok: true, text: `${who} is now ${next === 'admin' ? 'an organisation admin' : 'a member'}.` }; });
  };
  return <>
    {told && <ToldNote told={told} />}
    {d.closing.goesAt && <div className="err" role="status">{d.org.name} is being deleted. It goes for good on {new Date(d.closing.goesAt).toLocaleDateString()}, with every game in it. To keep it, ask the site administrator before then.</div>}
    {tab === '' && <>
    <section className="card r16 col" aria-label="People" style={{ gap: 10 }}>
      <h2>People in {d.org.name}</h2>
      <span className="small" aria-label="What the organisation uses"><UsageText usage={d.usage} limits={d.limits} /></span>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Admins open every game and manage people. Members make games, open the ones they’re on and share the Workshop. Guests only open the games they were invited to.</span>
      <div className="col" style={{ gap: 0 }}>
        {d.people.map((p) => (
          <div key={p.id} className="row wrap" style={{ gap: 10, padding: '10px 0', alignItems: 'center', borderTop: '1px solid var(--line)' }}>
            <span className="col grow" style={{ gap: 1, minWidth: 180 }}>
              <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{p.name || p.email}{p.id === d.you && <span className="small muted"> (you)</span>}{p.suspended && <span className="small err"> suspended</span>}</b>
              <span className="small muted" style={{ overflowWrap: 'anywhere' }}>{p.name && `${p.email} · `}{p.games} game{p.games === 1 ? '' : 's'}</span>
            </span>
            {p.role === 'guest' ? <span className="small">Guest</span> : <select className="fld sm" style={{ width: 'auto' }} aria-label={`Role for ${p.name || p.email}`} value={p.role} disabled={busy} onChange={(e) => changeRole(p, e.target.value as OrgRole)}>
              <option value="admin">{ROLE.admin}</option><option value="member">{ROLE.member}</option>
            </select>}
            <button type="button" className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Remove ${p.name || p.email}`} onClick={() => confirm(`Remove ${p.id === d.you ? 'yourself' : p.name || p.email} from ${d.org.name}? They lose every game in it, and their API keys for it stop working.`) && void run(async () => { await api.removeFromOrg(id, p.id); return { ok: true, text: `${p.name || p.email} is no longer in ${d.org.name}.` }; })}>Remove</button>
          </div>
        ))}
      </div>
    </section>
    <section className="card r16 col" aria-label="Invite someone" style={{ gap: 10 }}>
      <h2>Invite someone</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>They get an email with a link that lasts 7 days. To invite someone to one game only, use Builder → Settings → Sharing in that game.</span>
      <form className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => void invite(e)}>
        <label className="lbl" style={{ flex: '1 1 220px' }}>Email<input className="fld" type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="lbl" style={{ flex: '0 1 200px' }}>As<select className="fld" value={role} onChange={(e) => setRole(e.target.value as OrgRole)}><option value="member">{ROLE.member}</option><option value="admin">{ROLE.admin}</option></select></label>
        <button className="btn" disabled={busy || !email.trim()}>Send invite</button>
      </form>
      {d.invites.length > 0 && <><b className="small">Waiting to be accepted</b>
        <InviteList invites={d.invites} busy={busy} onResend={(i) => void run(async () => invitedMessage(await api.resendOrgInvite(id, i.id)))} onCancel={(i) => void run(async () => { await api.cancelOrgInvite(id, i.id); return { ok: true, text: `Invite for ${i.email} cancelled.` }; })} /></>}
    </section>
    </>}
    {tab === 'settings' && <>
    <section className="card r16 col" aria-label="Settings" style={{ gap: 12 }}>
      <h2>Settings</h2>
      <OrgName key={d.org.name} name={d.org.name} busy={busy} save={(name) => void run(async () => { await api.changeOrg(id, { name }); onRenamed(); return { ok: true, text: 'Name saved.' }; })} />
      <label className="row" style={{ gap: 8, fontSize: 14, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={d.org.guestInvites} disabled={busy} onChange={(e) => { const on = e.target.checked; void run(async () => { await api.changeOrg(id, { guestInvites: on }); return { ok: true, text: on ? 'Game owners can invite guests.' : 'Only admins can invite guests now.' }; }); }} />
        <span>Game owners can invite guests from outside {d.org.name}</span>
      </label>
    </section>
    <Young key={`${id}${JSON.stringify(d.young)}`} d={d} busy={busy} save={(y) => void run(async () => { await api.setYoung(id, y); return { ok: true, text: 'Young people setting saved.' }; })} />
    </>}
    {tab === 'data' && <>
    {d.org.role === 'admin' && <FindPlayer orgId={id} />}
    {d.org.role !== 'admin' && <section className="card r16 col" aria-label="Your data" style={{ gap: 12 }}>
      <h2>Your data</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Only {d.org.name}’s admins can download everything it has, because that holds every answer. As site administrator you can make yourself one: under People if you’re listed, or by inviting your own email. {d.org.name}’s activity will show it.</span>
    </section>}
    {d.org.role === 'admin' && <section className="card r16 col" aria-label="Your data" style={{ gap: 12 }}>
      <h2>Your data</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Download everything {d.org.name} has as a ZIP: its hunts with their answers and pictures, results, Workshop puzzles, people and activity. It holds players’ names and may hold where they were, so keep it safe.</span>
      <a className="btn outline" style={{ alignSelf: 'flex-start' }} href={`/api/orgs/${encodeURIComponent(id)}/export`} download>Download everything</a>
      {!d.closing.permanent && !d.closing.goesAt && (d.closing.askedAt ? <div className="note spread wrap" style={{ gap: 10 }}>
        <span className="grow" style={{ minWidth: 200 }}>{d.closing.askedBy} asked for {d.org.name} to be deleted on {new Date(d.closing.askedAt).toLocaleDateString()}. The site administrator will do it. Nothing has changed yet.</span>
        <button type="button" className="mini" disabled={busy} onClick={() => void run(async () => { await api.unaskOrgDelete(id); return { ok: true, text: 'Request taken back.' }; })}>Take it back</button>
      </div> : <div className="col" style={{ gap: 6 }}>
        <span className="small muted" style={{ lineHeight: 1.5 }}>Finished with Cluehunt? Ask the site administrator to delete {d.org.name} and everything in it. Download your data first.</span>
        <button type="button" className="mini" style={{ alignSelf: 'flex-start', color: 'var(--error)' }} disabled={busy} onClick={() => {
          const typed = prompt(`Ask for ${d.org.name} and every game in it to be deleted? Type its name to confirm:`);
          if (typed !== null) void run(async () => { await api.askOrgDelete(id, typed); return { ok: true, text: 'Request sent. The site administrator will see it under Organisations.' }; });
        }}>Ask to delete {d.org.name}</button>
      </div>)}
    </section>}
    </>}
  </>;
}

/** Where an invite's link leads: sign in, or make the account, then on to the game. */
export function InvitePage() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  // Out of the address bar and history: the link is as good as the invite.
  useEffect(() => { if (token) window.history.replaceState(window.history.state, '', '/account/invite'); }, [token]);
  const { who, check } = useOrganiser();
  const policy = usePolicy();
  const go = useNavigate();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.lookInvite(token).then(setInfo, (e) => setError(e instanceof ApiFailure ? e.message : 'Couldn’t open this invite.')); }, [token]);
  const me = who && who !== 'offline' ? who : null;
  const mine = !!me && !!info && me.email.toLowerCase() === info.email.toLowerCase();
  const accept = async (e: FormEvent) => {
    e.preventDefault();
    if (!info) return;
    const weak = !info.hasAccount && policy && passwordProblem(password, policy);
    if (weak) return setError(weak);
    setBusy(true); setError('');
    try {
      if (info.hasAccount && !mine) await api.login(info.email, password);
      const { slug } = await api.acceptInvite(token, { adult, ...(info.hasAccount ? {} : { name: name.trim(), password }) });
      go(!slug ? '/build/games' : info.role === 'owner' || info.role === 'editor' ? buildPath(slug) : gmPath(slug, info.role === 'crew' ? 'setup' : ''), { replace: true });
    } catch (err) { setError((err as Error).message); void check(); }
    finally { setBusy(false); }
  };
  return <Frame title="You’re invited">
    {info && who !== undefined && <section className="card r16 col" style={{ gap: 12 }}>
      <p style={{ margin: 0, lineHeight: 1.5 }}>{info.inviter ?? 'Someone'} invited <b style={{ overflowWrap: 'anywhere' }}>{info.email}</b> to {info.game ? <><b>{info.game}</b> ({info.org})</> : <b>{info.org}</b>} as {ROLE[info.role] ?? info.role}.</p>
      {me && !mine ? <>
        <p className="muted" style={{ margin: 0 }}>You’re signed in as {me.email}. Sign out to accept this as {info.email}.</p>
        <button type="button" className="btn" disabled={busy} onClick={() => void api.logout().catch(() => {}).then(check)}>Sign out</button>
      </> : <form className="col" onSubmit={(e) => void accept(e)}>
        {!info.hasAccount && <label className="lbl">Your name<input className="fld" autoComplete="name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>}
        {!mine && <>
          <input type="hidden" name="username" autoComplete="username" value={info.email} readOnly />
          <label className="lbl">{info.hasAccount ? 'Your Cluehunt password' : 'Choose a password'}<input className="fld" type="password" required autoComplete={info.hasAccount ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {!info.hasAccount && policy && <RuleChecklist policy={policy} password={password} />}
        </>}
        {info.young && <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}><input type="checkbox" required checked={adult} onChange={(e) => setAdult(e.target.checked)} style={{ marginTop: 3 }} /><span>I’m 18 or over. {info.org} runs hunts for young people, so only adults have accounts there. Players don’t need one.</span></label>}
        <button className="btn" disabled={busy}>{busy ? 'Joining…' : mine ? 'Accept invite' : info.hasAccount ? 'Sign in and accept' : 'Make account and accept'}</button>
        <PrivacyLink />
        {info.hasAccount && !mine && <Link to="/account/forgot" className="small">Forgot your password? Set a new one, then open the invite link again.</Link>}
      </form>}
    </section>}
    {error && <div className="err" role="status">{error}</div>}
  </Frame>;
}

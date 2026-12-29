// Site settings → Organisations and Games, for site administrators: names, status, people and storage,
// never a hunt's contents. Making an organisation, and rescuing a game.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type SiteGame, type SiteOrg } from '../shared/api';
import { STATUS_NAMES } from '../shared/gameList';
import { invitedMessage, ToldNote, type Told } from './Organisation';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const size = (b: number) => (b < 100_000 ? `${Math.round(b / 1000)} KB` : `${(b / 1_000_000).toFixed(1)} MB`);

function useAsk() {
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<Told | null>(null);
  const ask = async (fn: () => Promise<Told>) => {
    setBusy(true); setTold(null);
    try { setTold(await fn()); return true; }
    catch (e) { setTold({ ok: false, text: (e as Error).message }); return false; }
    finally { setBusy(false); }
  };
  return { busy, told, ask, setTold };
}

export function SiteOrgs() {
  const [data, setData] = useState<{ orgs: SiteOrg[]; lock: boolean } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const { busy, told, ask, setTold } = useAsk();
  const load = async () => setData(await api.siteOrgs());
  useEffect(() => { load().catch((e) => setTold({ ok: false, text: (e as Error).message })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (data && !data.lock && !confirm('The database lock is off, so only the app’s own checks keep organisations apart. Make this organisation anyway?')) return;
    if (await ask(async () => {
      const r = await api.makeOrg(name.trim(), email.trim());
      await load();
      return 'invited' in r ? invitedMessage(r) : { ok: true, text: `${name.trim()} is ready, with you as its admin.` };
    })) { setName(''); setEmail(''); }
  };
  return <>
    <section className="card r16 col" aria-label="Organisations" style={{ gap: 8 }}>
      <h2>Organisations</h2>
      {data && <span className="small" style={{ color: data.lock ? 'var(--green)' : 'var(--brass-text)' }}>{data.lock ? 'Database lock on: the database itself keeps organisations apart.' : 'Database lock off: turn it on before a second organisation joins (BUILD_PLAN, Phase 3: the database lock).'}</span>}
      {!data ? !told && <span className="small muted">Loading…</span> : data.orgs.map((o) => (
        <div key={o.id} className="row wrap" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
          <span className="col grow" style={{ gap: 1, minWidth: 200 }}>
            <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{o.name}</b>
            <span className="small muted">{[plural(o.members, 'member'), plural(o.games, 'game'), `${size(o.bytes)} of pictures`, ...(o.invites ? [`${plural(o.invites, 'invite')} waiting`] : [])].join(' · ')}</span>
            <span className="small muted" style={{ overflowWrap: 'anywhere' }}>{o.admins.length ? `Run by ${o.admins.join(', ')}` : 'No admin yet'}</span>
          </span>
          <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={`/account/organisation?id=${encodeURIComponent(o.id)}`} aria-label={`People in ${o.name}`}>People</Link>
        </div>
      ))}
    </section>
    <section className="card r16 col" aria-label="New organisation" style={{ gap: 10 }}>
      <h2>New organisation</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Its first admin gets an invite by email, then invites everyone else. Use your own email to run it yourself.</span>
      <form className="col" onSubmit={(e) => void make(e)}>
        <label className="lbl">Name<input className="fld" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="lbl">First admin’s email<input className="fld" type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <button className="btn" disabled={busy || !data || !name.trim() || !email.trim()}>{busy ? 'Making…' : 'Make organisation'}</button>
      </form>
    </section>
    {told && <ToldNote told={told} />}
  </>;
}

export function SiteGames() {
  const [games, setGames] = useState<SiteGame[] | null>(null);
  const [visits, setVisits] = useState(false); // support visits are switched on
  const [find, setFind] = useState('');
  const { busy, told, ask, setTold } = useAsk();
  const load = async () => { const r = await api.siteGames(); setGames(r.games); setVisits(!!r.visits); };
  useEffect(() => { load().catch((e) => setTold({ ok: false, text: (e as Error).message })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => { const f = find.trim().toLowerCase(); return (games ?? []).filter((g) => `${g.title} ${g.slug} ${g.org} ${g.owners.join(' ')}`.toLowerCase().includes(f)); }, [games, find]);
  const live = (games ?? []).filter((g) => !g.deletedAt && (g.run.status === 'live' || g.run.status === 'paused')).length;
  const giveOwner = (g: SiteGame) => {
    const email = prompt(`Who should own “${g.title}”? Enter the email of someone in ${g.org}:`)?.trim();
    if (email) void ask(async () => { await api.giveOwner(g.id, email); await load(); return { ok: true, text: `${email} now owns “${g.title}”.` }; });
  };
  return <section className="card r16 col" aria-label="Games" style={{ gap: 8 }}>
    <div className="spread wrap"><h2>Games</h2><button type="button" className="mini" disabled={busy} onClick={() => void ask(async () => { await load(); return { ok: true, text: 'Up to date.' }; })}>Refresh</button></div>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Every game’s name, status and people. Its clues and answers stay with its organisation.</span>
    {games && <b className="small" role="status">{live ? `${plural(live, 'game')} running now: hold off updating the site.` : 'No game is running now.'}</b>}
    {games && games.length > 5 && <input className="fld sm" type="search" aria-label="Find a game" placeholder="Find by name, link, organisation or owner" value={find} onChange={(e) => setFind(e.target.value)} />}
    {told && <ToldNote told={told} />}
    {!games ? !told && <span className="small muted">Loading…</span> : shown.length === 0 ? <span className="small muted">No games.</span> : shown.map((g) => (
      <div key={g.id} className="row wrap" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <span className="col grow" style={{ gap: 1, minWidth: 200, overflowWrap: 'anywhere' }}>
          <b style={{ fontWeight: 600 }}>{g.title}</b>
          <span className="small muted">/g/{g.slug} · {g.org}{g.demo && ' · demo'}</span>
          <span className="small muted">{[g.deletedAt ? `In the bin since ${new Date(g.deletedAt).toLocaleDateString()}` : STATUS_NAMES[g.version ? g.run.status : 'draft'], plural(g.run.teams, 'team'), plural(g.run.players, 'player'), `${size(g.bytes)} of pictures`].join(' · ')}</span>
          <span className="small muted">{g.owners.length ? `Owned by ${g.owners.join(', ')}` : 'No owner'}{g.ownerless && g.owners.length > 0 && ' (suspended)'}</span>
        </span>
        {visits && !g.deletedAt && <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={`/account/support/${encodeURIComponent(g.id)}`} aria-label={`Support visit to ${g.title}`}>Support visit</Link>}
        {g.deletedAt ? <button type="button" className="mini" disabled={busy} aria-label={`Put ${g.title} back`} onClick={() => void ask(async () => { await api.siteRestoreGame(g.id); await load(); return { ok: true, text: `“${g.title}” is back.` }; })}>Put back</button>
          : g.ownerless && <button type="button" className="mini" disabled={busy} aria-label={`Give ${g.title} an owner`} onClick={() => giveOwner(g)}>Give an owner</button>}
      </div>
    ))}
  </section>;
}

// Site settings → Organisations and Games, for site administrators: names, status, people and storage,
// never a hunt's contents. Making an organisation, and rescuing a game.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type SiteGame, type SiteGamesPage, type SiteOrg } from '../shared/api';
import { STATUS_NAMES } from '../shared/gameList';
import { SITE_SHOW, SITE_SORTS, type SiteGamesQuery } from '../shared/siteGames';
import { LIMIT_MAX, MB, NEW_ORG_LIMITS, sizeText, type Limits } from '../shared/limits';
import { invitedMessage, ToldNote, UsageText, type Told } from './Organisation';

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

/** An organisation's limits; empty is none. Storage in MB. */
function LimitsForm({ org, busy, onSave }: { org: SiteOrg; busy: boolean; onSave: (l: Limits) => void }) {
  const show = (n: number | null) => (n === null ? '' : String(n));
  const [people, setPeople] = useState(show(org.limits.people));
  const [games, setGames] = useState(show(org.limits.games));
  const [mb, setMb] = useState(show(org.limits.bytes === null ? null : Math.round(org.limits.bytes / MB)));
  const read = (s: string, times = 1) => (s.trim() ? Number(s) * times : null);
  const field = (label: string, value: string, set: (v: string) => void, max: number) => <label className="lbl" style={{ flex: '1 1 110px' }}>{label}<input className="fld sm" type="number" inputMode="numeric" min={1} max={max} step={1} placeholder="No limit" value={value} onChange={(e) => set(e.target.value)} /></label>;
  return <form className="col" style={{ flex: '1 1 100%', gap: 8 }} aria-label={`Limits for ${org.name}`} onSubmit={(e) => { e.preventDefault(); onSave({ people: read(people), games: read(games), bytes: read(mb, MB) }); }}>
    <div className="row wrap" style={{ gap: 8 }}>{field('People', people, setPeople, LIMIT_MAX.people)}{field('Games', games, setGames, LIMIT_MAX.games)}{field('Storage, MB', mb, setMb, LIMIT_MAX.bytes / MB)}</div>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Leave empty for no limit. Below what it has now, nothing is removed; nothing more can be added. A game being played is never held back.</span>
    <button className="btn outline" style={{ alignSelf: 'flex-start' }} disabled={busy}>Save limits</button>
  </form>;
}

export function SiteOrgs() {
  const [data, setData] = useState<{ orgs: SiteOrg[]; lock: boolean } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const { busy, told, ask, setTold } = useAsk();
  const [editing, setEditing] = useState('');
  const [young, setYoung] = useState(false);
  const load = async () => setData(await api.siteOrgs());
  useEffect(() => { load().catch((e) => setTold({ ok: false, text: (e as Error).message })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = (o: SiteOrg) => {
    const typed = prompt(`${o.closing.askedAt ? '' : 'Its admins haven’t asked for this. '}Delete ${o.name}, with its ${plural(o.games, 'game')}, for everyone in it? Its games stop working now, and in 30 days it all goes for good. Type its name to confirm:`);
    if (typed !== null) void ask(async () => { await api.closeOrg(o.id, typed); await load(); return { ok: true, text: `${o.name} is being deleted. You can keep it after all for 30 days.` }; });
  };
  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (data && !data.lock && !confirm('The database lock is off, so only the app’s own checks keep organisations apart. Make this organisation anyway?')) return;
    if (await ask(async () => {
      const r = await api.makeOrg(name.trim(), email.trim(), young);
      await load();
      return 'invited' in r ? invitedMessage(r) : { ok: true, text: `${name.trim()} is ready, with you as its admin.` };
    })) { setName(''); setEmail(''); setYoung(false); }
  };
  return <>
    <section className="card r16 col" aria-label="Organisations" style={{ gap: 8 }}>
      <h2>Organisations</h2>
      {data && <span className="small" style={{ color: data.lock ? 'var(--green)' : 'var(--brass-text)' }}>{data.lock ? 'Database lock on: the database itself keeps organisations apart.' : 'Database lock off: turn it on before a second organisation joins (BUILD_PLAN, Phase 3: the database lock).'}</span>}
      {!data ? !told && <span className="small muted">Loading…</span> : data.orgs.map((o) => (
        <div key={o.id} className="row wrap" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
          <span className="col grow" style={{ gap: 1, minWidth: 200 }}>
            <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{o.name}{o.young && <span className="small muted"> · young people</span>}</b>
            <span className="small muted"><UsageText usage={o.usage} limits={o.limits} />{o.invites > 0 && ` · ${plural(o.invites, 'invite')} waiting`}</span>
            <span className="small muted" style={{ overflowWrap: 'anywhere' }}>{o.admins.length ? `Run by ${o.admins.join(', ')}` : 'No admin yet'}</span>
            {o.closing.goesAt ? <span className="small err">Being deleted: goes for good on {new Date(o.closing.goesAt).toLocaleDateString()}</span>
              : o.closing.askedAt && <span className="small" style={{ color: 'var(--brass-text)', fontWeight: 600 }}>{o.closing.askedBy} asked for it to be deleted on {new Date(o.closing.askedAt).toLocaleDateString()}</span>}
          </span>
          <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={`/account/organisation?id=${encodeURIComponent(o.id)}`} aria-label={`People in ${o.name}`}>People</Link>
          <button type="button" className="mini" aria-label={`Limits for ${o.name}`} aria-expanded={editing === o.id} onClick={() => setEditing(editing === o.id ? '' : o.id)}>Limits</button>
          {o.closing.goesAt ? <button type="button" className="mini" disabled={busy} aria-label={`Keep ${o.name}`} onClick={() => void ask(async () => { await api.keepOrg(o.id); await load(); return { ok: true, text: `${o.name} is back as it was.` }; })}>Keep it</button>
            : !o.closing.permanent && <button type="button" className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Delete ${o.name}`} onClick={() => remove(o)}>Delete</button>}
          {editing === o.id && <LimitsForm org={o} busy={busy} onSave={(l) => void ask(async () => { await api.setOrgLimits(o.id, l); await load(); setEditing(''); return { ok: true, text: `Limits for ${o.name} saved.` }; })} />}
        </div>
      ))}
    </section>
    <section className="card r16 col" aria-label="New organisation" style={{ gap: 10 }}>
      <h2>New organisation</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Its first admin gets an invite by email, then invites everyone else. Use your own email to run it yourself. It starts with room for {NEW_ORG_LIMITS.people} people, {NEW_ORG_LIMITS.games} games and {sizeText(NEW_ORG_LIMITS.bytes!)} of pictures; change that with <b>Limits</b> above.</span>
      <form className="col" onSubmit={(e) => void make(e)}>
        <label className="lbl">Name<input className="fld" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="lbl">First admin’s email<input className="fld" type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={young} onChange={(e) => setYoung(e.target.checked)} style={{ marginTop: 3 }} /><span>Its hunts are for young people <span className="muted">(Scouts, schools, youth groups): nicknames, nobody alone, two adults, and names erased after 30 days. Its admins can adjust it.</span></span></label>
        <button className="btn" disabled={busy || !data || !name.trim() || !email.trim()}>{busy ? 'Making…' : 'Make organisation'}</button>
      </form>
    </section>
    {told && <ToldNote told={told} />}
  </>;
}

const ANY: SiteGamesQuery = { text: '', org: '', show: '', sort: 'running', page: 1 };
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? 'just now' : m < 60 ? `${plural(m, 'minute')} ago` : m < 48 * 60 ? `${plural(Math.round(m / 60), 'hour')} ago` : new Date(iso).toLocaleDateString();
};

export function SiteGames() {
  const [data, setData] = useState<SiteGamesPage | null>(null);
  const [orgs, setOrgs] = useState<SiteOrg[]>([]);
  const [q, setQ] = useState(ANY);
  const { busy, told, ask, setTold } = useAsk();
  const latest = useRef(0);
  const load = async (query = q) => {
    const n = ++latest.current;
    const r = await api.siteGames(query);
    if (n === latest.current) setData(r); // a slower answer to an earlier choice doesn't replace it
  };
  useEffect(() => { void api.siteOrgs().then((r) => setOrgs(r.orgs), () => {}); }, []);
  const typed = useRef(q.text);
  useEffect(() => {
    // Typing waits for a pause; a choice loads at once.
    const wait = typed.current !== q.text ? 250 : 0;
    typed.current = q.text;
    const t = setTimeout(() => void load(q).catch((e) => setTold({ ok: false, text: (e as Error).message })), wait);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (change: Partial<SiteGamesQuery>) => setQ({ ...q, page: 1, ...change });
  const picked = !!(q.text.trim() || q.org || q.show);
  const giveOwner = (g: SiteGame) => {
    const email = prompt(`Who should own “${g.title}”? Enter the email of someone in ${g.org}:`)?.trim();
    if (email) void ask(async () => { await api.giveOwner(g.id, email); await load(); return { ok: true, text: `${email} now owns “${g.title}”.` }; });
  };
  return <section className="card r16 col" aria-label="Games" style={{ gap: 8 }}>
    <div className="spread wrap"><h2>Games</h2><button type="button" className="mini" disabled={busy} onClick={() => void ask(async () => { await load(); return { ok: true, text: 'Up to date.' }; })}>Refresh</button></div>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Every game’s name, status and people. Its clues and answers stay with its organisation.</span>
    {data && <b className="small" role="status">{data.running ? `${plural(data.running, 'game')} live or paused now: check the last activity before updating the site.` : 'No game is running now.'}</b>}
    {data && data.total > 0 && <div className="game-filters" role="search" aria-label="Find a game" style={{ padding: 0 }}>
      <div className="game-filter-row">
        <input className="fld sm game-search" type="search" aria-label="Find a game" placeholder="Name, link, organisation or owner" value={q.text} onChange={(e) => pick({ text: e.target.value })} />
        {orgs.length > 1 && <select className="fld sm" aria-label="Organisation of the games" value={q.org} onChange={(e) => pick({ org: e.target.value })}>
          <option value="">Any organisation</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>}
        <select className="fld sm" aria-label="Status" value={q.show} onChange={(e) => pick({ show: e.target.value as SiteGamesQuery['show'] })}>
          <option value="">Any status</option>{Object.entries(SITE_SHOW).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className="fld sm" aria-label="Sort by" value={q.sort} onChange={(e) => pick({ sort: e.target.value as SiteGamesQuery['sort'] })}>
          {Object.entries(SITE_SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      <div className="row wrap small muted" style={{ gap: 10, minHeight: 32 }}>
        <span role="status">{picked ? `${data.matched} of ${plural(data.total, 'game')}` : plural(data.total, 'game')}</span>
        {picked && <button type="button" className="mini" onClick={() => pick({ text: '', org: '', show: '' })}>Clear filters</button>}
      </div>
    </div>}
    {told && <ToldNote told={told} />}
    {!data ? !told && <span className="small muted">Loading…</span> : data.games.length === 0 ? <span className="small muted">{picked ? 'No games match.' : 'No games.'}</span> : data.games.map((g) => (
      <div key={g.id} className="row wrap" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <span className="col grow" style={{ gap: 1, minWidth: 200, overflowWrap: 'anywhere' }}>
          <b style={{ fontWeight: 600 }}>{g.title}</b>
          <span className="small muted">/g/{g.slug} · {g.org}{g.demo && ' · demo'}</span>
          <span className="small muted">{[g.deletedAt ? `In the bin since ${new Date(g.deletedAt).toLocaleDateString()}` : STATUS_NAMES[g.version ? g.run.status : 'draft'], plural(g.run.teams, 'team'), plural(g.run.players, 'player'), `${size(g.bytes)} of pictures`].join(' · ')}</span>
          {!g.deletedAt && <span className="small muted">Last activity {ago(g.lastActivityAt)}</span>}
          <span className="small muted">{g.owners.length ? `Owned by ${g.owners.join(', ')}` : 'No owner'}{g.ownerless && g.owners.length > 0 && ' (suspended)'}</span>
        </span>
        {data.visits && !g.deletedAt && <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={`/account/support/${encodeURIComponent(g.id)}`} aria-label={`Support visit to ${g.title}`}>Support visit</Link>}
        {g.deletedAt ? <button type="button" className="mini" disabled={busy} aria-label={`Put ${g.title} back`} onClick={() => void ask(async () => { await api.siteRestoreGame(g.id); await load(); return { ok: true, text: `“${g.title}” is back.` }; })}>Put back</button>
          : g.ownerless && <button type="button" className="mini" disabled={busy} aria-label={`Give ${g.title} an owner`} onClick={() => giveOwner(g)}>Give an owner</button>}
      </div>
    ))}
    {data && data.pages > 1 && <nav className="row wrap" aria-label="Pages" style={{ gap: 10, alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <button type="button" className="mini" disabled={data.page <= 1} onClick={() => pick({ page: data.page - 1 })}>Previous</button>
      <span className="small muted">Page {data.page} of {data.pages}</span>
      <button type="button" className="mini" disabled={data.page >= data.pages} onClick={() => pick({ page: data.page + 1 })}>Next</button>
    </nav>}
  </section>;
}

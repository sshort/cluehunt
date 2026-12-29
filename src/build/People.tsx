// Builder → Settings → Sharing: who can open this game and what they can do. Owners add people by
// email (someone outside the organisation gets an emailed invite, as a guest of this game), change
// roles and take people off; everyone else sees the list. Roles: owner and editor design it, the Games Master runs it, Setup places and packs up.
import { useEffect, useState, type FormEvent } from 'react';
import { InviteList, invitedMessage, ToldNote, type Told } from '../auth/Organisation';
import { api, ApiFailure, type Invite, type Member, type Role } from '../shared/api';
import { useOpenGame } from '../shared/store';

const ROLES: { role: Role; label: string; about: string }[] = [
  { role: 'owner', label: 'Owner', about: 'Everything, including sharing and deleting the game' },
  { role: 'editor', label: 'Editor', about: 'Builds the hunt and publishes it' },
  { role: 'gm', label: 'Games Master', about: 'Runs the day: teams, waves, messages' },
  { role: 'crew', label: 'Setup', about: 'Places and packs up the kit' },
];

export function PeopleCard() {
  const game = useOpenGame();
  const slug = game.slug;
  const owner = game.cloud?.role === 'owner';
  const [members, setMembers] = useState<Member[] | null>(null);
  const [you, setYou] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Told | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const load = () => Promise.all([loadMembers(), owner ? api.gameInvites(slug).then((r) => setInvites(r.invites), () => {}) : undefined]);
  const loadMembers = () => api.members(slug).then((r) => { setMembers(r.members); setYou(r.you); }, (e) => setMsg({ ok: false, text: e instanceof ApiFailure ? e.message : 'Couldn’t load who’s on this game.' }));
  useEffect(() => { if (game.cloud) void load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!game.cloud) return null;
  const run = async (fn: () => Promise<unknown>, ok: string | ((r: never) => Told)) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg(typeof ok === 'string' ? { ok: true, text: ok } : ok(r as never));
      await load();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'That didn’t work.' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const who = email.trim();
    if (!who) return;
    void run(() => api.addToGame(slug, who, role), (r: Awaited<ReturnType<typeof api.addToGame>>) => ('added' in r ? { ok: true, text: `${who} can now open this game as ${ROLES.find((x) => x.role === role)?.label}.` } : invitedMessage(r))).then((ok) => { if (ok) setEmail(''); });
  };
  return (
    <section className="card r16">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>People</h2>
      <span className="small muted">Who can open this game, and what they can do. {owner ? 'Add someone by email: people outside your organisation get an invite.' : 'Owners can add people and change roles.'}</span>
      {members === null ? <span className="small muted">Loading…</span> : (
        <div className="col" style={{ gap: 0 }}>
          {members.map((m, i) => (
            <div key={m.id} className="row wrap" style={{ gap: 10, padding: '8px 0', alignItems: 'center', borderTop: i ? '1px solid var(--line)' : undefined }}>
              <span className="col grow" style={{ gap: 1, minWidth: 200 }}>
                <b style={{ fontWeight: 600, fontSize: 14 }}>{m.name || m.email}{m.id === you && <span className="small muted" style={{ fontWeight: 400 }}> (you)</span>}</b>
                {m.name && <span className="small muted">{m.email}</span>}
              </span>
              {owner ? (
                <select className="fld sm" style={{ width: 'auto' }} aria-label={`Role for ${m.name || m.email}`} value={m.role} disabled={busy} onChange={(e) => void run(() => api.setMember(slug, m.email, e.target.value as Role), `${m.name || m.email} is now ${ROLES.find((r) => r.role === e.target.value)?.label}.`)}>
                  {ROLES.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}
                </select>
              ) : <span className="small">{ROLES.find((r) => r.role === m.role)?.label ?? m.role}</span>}
              {owner && <button className="mini" style={{ color: 'var(--error)' }} disabled={busy} onClick={() => confirm(m.id === you ? 'Take yourself off this game? You won’t be able to open it again unless an owner adds you back.' : `Take ${m.name || m.email} off this game?`) && void run(() => api.removeMember(slug, m.id), `${m.name || m.email} can no longer open this game.`)}>Remove</button>}
            </div>
          ))}
        </div>
      )}
      {owner && (
        <form className="row wrap" style={{ gap: 8, alignItems: 'flex-end', borderTop: '1px solid var(--line)', paddingTop: 12 }} onSubmit={add}>
          <label className="lbl" style={{ flex: '1 1 240px' }}>Add or invite someone<input className="fld sm" type="email" value={email} placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="lbl" style={{ flex: '0 1 200px' }}>As<select className="fld sm" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}</select></label>
          <button className="primary-sm" disabled={busy || !email.trim()}>Add or invite</button>
        </form>
      )}
      {owner && <span className="small muted">{ROLES.map((r) => `${r.label}: ${r.about.toLowerCase()}`).join(' · ')}</span>}
      {owner && invites.length > 0 && <><b className="small">Waiting to be accepted</b>
        <InviteList invites={invites} busy={busy} onResend={(i) => void run(() => api.resendGameInvite(slug, i.id), invitedMessage)} onCancel={(i) => void run(() => api.cancelGameInvite(slug, i.id), `Invite for ${i.email} cancelled.`)} /></>}
      {msg && <ToldNote told={msg} />}
    </section>
  );
}

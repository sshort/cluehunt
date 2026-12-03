// Builder: several games per device (switch, create, delete) and each game's
// features (which triggers, mini-games and mechanics it uses).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CHALLENGE_KINDS } from '../shared/challenges';
import { ALL_ON, featureWarnings, featuresOf, FEATURE_GROUPS } from '../shared/features';
import type { NewGameFrom } from '../shared/games';
import { JoinQrActions } from '../components/JoinQr';
import { joinUrl, Qr } from '../components/Qr';
import { cleanSlugInput, joinPath, choosePractice } from '../shared/slug';
import { api, ApiFailure, type Organiser, type ServerGame } from '../shared/api';
import { changeServerSlug, deleteGame, moveGameToServer, newGame, openServerGame, saveDraft, setGameSlug, slugProblem, suggestSlug, switchGame, useDB, useGames, useOpenGame } from '../shared/store';
import type { GameMeta } from '../shared/types';
import type { ChallengeKind, Features } from '../shared/types';

const TRIGGERS = ['qr', 'nfc', 'staff', 'cache', 'photo'] as const;

/** Defaults for a blank game: the core mechanics on; the extras that need more setup off. */
export const BLANK_FEATURES: Features = { ...ALL_ON, phases: false, starterKey: false, ar: false, challenges: { ...ALL_ON.challenges } };

export function noTrigger(f: Features): boolean {
  return !TRIGGERS.some((k) => f[k]);
}

/** On/off switches for every feature, grouped. */
export function FeatureChecklist({ value, onChange, compact = false }: { value: Features; onChange: (f: Features) => void; compact?: boolean }) {
  const box = (checked: boolean, toggle: () => void, label: string, blurb: string, key: string) => (
    <label key={key} className="row" style={{ gap: 10, alignItems: 'flex-start', padding: compact ? '4px 0' : '6px 0', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={toggle} style={{ width: 18, height: 18, marginTop: 1, accentColor: 'var(--green)', flex: 'none' }} />
      <span className="col" style={{ gap: 1 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>
        {!compact && <span className="small muted">{blurb}</span>}
      </span>
    </label>
  );
  const groups = [...FEATURE_GROUPS];
  return (
    <div className="feature-grid">
      {groups.map((g, gi) => (
        <div key={g.title} className="col" style={{ gap: 0 }}>
          <div className="eyebrow" style={{ marginBottom: 4 }}>{g.title.toUpperCase()}</div>
          {g.items.map((it) => box(value[it.key], () => onChange({ ...value, [it.key]: !value[it.key] }), it.label, it.blurb, it.key))}
          {gi === 0 && noTrigger(value) && <span className="err small">Pick at least one way to find stops.</span>}
          {g.title === 'Puzzles' && (
            <>
              <div className="small" style={{ fontWeight: 600, margin: '8px 0 2px' }}>Link mini-games</div>
              {CHALLENGE_KINDS.map((c) => box(value.challenges[c.kind as ChallengeKind], () => onChange({ ...value, challenges: { ...value.challenges, [c.kind]: !value.challenges[c.kind as ChallengeKind] } }), c.name, c.blurb, c.kind))}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** Pick a game to edit (and play on this device), or start a new one. */
export function GameSwitcher() {
  const { games } = useGames();
  const active = useOpenGame().id;
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  return (
    <span className="row" style={{ gap: 8 }}>
      <select className="fld sm game-select" aria-label="Open game" value={active} onChange={(e) => {
        const g = games.find((x) => x.id === e.target.value);
        if (g?.sample && !g.cloud) choosePractice(g.slug); // picked on purpose: don't ask again
        switchGame(e.target.value);
        nav('/build');
      }}>
        {games.filter((g) => !g.server || g.id === active).map((g) => (
          <option key={g.id} value={g.id}>
            {g.cloud?.demo ? 'Demo' : g.cloud ? 'Server' : g.server ? 'Playing copy' : 'This device'} · {g.title} · {g.slug}
          </option>
        ))}
      </select>
      <button className="ghost" onClick={() => setCreating(true)}>+ New game</button>
      {creating && <NewGameDialog onClose={() => setCreating(false)} />}
    </span>
  );
}

export function NewGameDialog({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const nav = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [from, setFrom] = useState<NewGameFrom>('blank');
  const [features, setFeatures] = useState<Features>(BLANK_FEATURES);
  const { who } = useOrganiser();
  const signedIn = !!who && who !== 'offline';
  const [where, setWhere] = useState<'server' | 'device' | null>(null); // null: server when signed in
  const onServer = (where ?? (signedIn ? 'server' : 'device')) === 'server' && signedIn;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const pickFrom = (f: NewGameFrom) => {
    setFrom(f);
    setFeatures(f === 'blank' ? BLANK_FEATURES : f === 'copy' ? featuresOf(db.draft) : ALL_ON);
  };
  const finalTitle = title || (from === 'copy' ? `${db.draft.title} (copy)` : from === 'sample' ? 'The Sedgeford Hunt' : 'New hunt');
  const finalSlug = slug || suggestSlug(finalTitle);
  const slugErr = slugProblem(finalSlug);
  const create = async () => {
    if (noTrigger(features) || slugErr) return;
    setError('');
    if (onServer) {
      // Same as making it here and pressing Move to server, in one step.
      setBusy(true);
      const free = await api.slugFree(finalSlug).catch(() => null);
      if (free && !free.ok) {
        setBusy(false);
        return setError(`The link “${finalSlug}” is taken on the server: ${free.problem ?? 'pick another'}.`);
      }
      const id = newGame({ title: finalTitle, from, features, slug: finalSlug });
      const err = await moveGameToServer(id, finalSlug);
      setBusy(false);
      if (err) {
        ref.current?.close();
        nav('/build');
        return alert(`Made “${finalTitle}” on this device, but couldn’t put it on the server: ${err} Try Move to server in Builder → Games.`);
      }
    } else {
      newGame({ title: finalTitle, from, features, slug: finalSlug });
    }
    ref.current?.close();
    nav('/build');
  };
  const options: [NewGameFrom, string, string][] = [
    ['blank', 'Blank', 'One stop and the finale, ready to fill in'],
    ['copy', `Copy of “${db.draft.title}”`, 'Its stops, settings, messages, team codes and kit list. No players, progress or published versions'],
    ['sample', 'Sedgeford sample', 'The 12-stop demo hunt with sample teams and progress'],
  ];
  return (
    <dialog ref={ref} className="install-dialog" style={{ width: 'min(760px, calc(100vw - 32px))', maxWidth: 'none' }} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 16 }}>
        <h2 style={{ fontSize: 19, fontWeight: 600 }}>New game</h2>
        <label className="lbl">Name
          <input className="fld sm" autoFocus value={title} placeholder={from === 'copy' ? `${db.draft.title} (copy)` : from === 'sample' ? 'The Sedgeford Hunt' : 'e.g. The Garden Party Hunt'} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="lbl">Link
          <span className="row" style={{ gap: 0 }}>
            <span className="small muted nowrap" style={{ paddingRight: 4 }}>{location.host}/g/</span>
            <input className="fld sm grow" value={slug} placeholder={suggestSlug(finalTitle)} aria-invalid={!!slug && !!slugErr} onChange={(e) => setSlug(cleanSlugInput(e.target.value))} />
          </span>
          <span className={slug && slugErr ? 'err small' : 'small muted'} style={{ fontWeight: 400 }}>{slug && slugErr ? slugErr : 'In every link, QR code and NFC tag for this game. It can’t change once the game is published.'}</span>
        </label>
        <div className="col" style={{ gap: 6 }} role="radiogroup" aria-label="Start from">
          <span className="lbl">Start from</span>
          {options.map(([k, label, blurb]) => (
            <label key={k} className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="radio" name="from" checked={from === k} onChange={() => pickFrom(k)} style={{ marginTop: 3, accentColor: 'var(--green)' }} />
              <span className="col" style={{ gap: 1 }}><b style={{ fontSize: 14, fontWeight: 600 }}>{label}</b><span className="small muted">{blurb}</span></span>
            </label>
          ))}
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl">Features <span className="small muted" style={{ fontWeight: 400 }}>You can change these later in Builder → Features</span></span>
          <FeatureChecklist value={features} onChange={setFeatures} compact />
        </div>
        {signedIn && (
          <div className="col" style={{ gap: 6 }} role="radiogroup" aria-label="Where">
            <span className="lbl">Where</span>
            {([['server', 'On the hunt server', 'Every organiser’s laptop and phone sees it; publish it for players'], ['device', 'Only this device', 'Try ideas here; Move to server later']] as const).map(([k, label, blurb]) => (
              <label key={k} className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="radio" name="where" checked={(onServer ? 'server' : 'device') === k} onChange={() => setWhere(k)} style={{ marginTop: 3, accentColor: 'var(--green)' }} />
                <span className="col" style={{ gap: 1 }}><b style={{ fontSize: 14, fontWeight: 600 }}>{label}</b><span className="small muted">{blurb}</span></span>
              </label>
            ))}
          </div>
        )}
        {error && <div className="err small" role="alert">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <button className="primary-sm" disabled={noTrigger(features) || !!slugErr || busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create game'}</button>
        </div>
      </div>
    </dialog>
  );
}

/** Builder → Features: what this game uses. */
export function FeaturesSection() {
  const db = useDB();
  const hunt = db.draft;
  const f = featuresOf(hunt);
  const warnings = featureWarnings(hunt);
  const set = (next: Features) => {
    if (noTrigger(next)) return;
    saveDraft({ ...structuredClone(hunt), features: next });
  };
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 960, margin: '0 auto', gap: 16 }}>
      <section className="card r16">
        <div className="spread wrap">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Features in this game</h2>
          <span className="row" style={{ gap: 8 }}>
            <button className="mini" onClick={() => set(ALL_ON)}>Turn everything on</button>
          </span>
        </div>
        <span className="small muted" style={{ lineHeight: 1.45 }}>Anything switched off disappears from the Builder’s options and from the player app, and the game ignores it. Stops keep their settings, so switching a feature back on restores them. Changes reach players after you publish.</span>
        <FeatureChecklist value={f} onChange={set} />
      </section>
      {warnings.length > 0 && (
        <section className="card r16" style={{ borderColor: '#C9A867', background: '#FBF5E8' }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--brass-text)' }}>Stops using something that’s switched off</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6, fontSize: 14 }}>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = { owner: 'Owner', editor: 'Editor', gm: 'Games Master', crew: 'Crew' };

/** Who's signed in to the hunt server: undefined while checking, null if nobody, 'offline' if the server can't be reached. */
export function useOrganiser() {
  const [who, setWho] = useState<Organiser | null | 'offline' | undefined>(undefined);
  const check = () =>
    api.me().then(
      (r) => setWho(r.organiser),
      (err) => setWho(err instanceof ApiFailure && err.status === 0 ? 'offline' : null),
    );
  useEffect(() => void check(), []);
  return { who, setWho, check };
}

/** Builder → Games: the organiser's games on the hunt server (sign in first). */
function ServerGamesCard({ who, setWho }: { who: Organiser | null | 'offline' | undefined; setWho: (o: Organiser | null) => void }) {
  const { games: local } = useGames();
  const nav = useNavigate();
  const [mine, setMine] = useState<ServerGame[] | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const signedIn = !!who && who !== 'offline';
  useEffect(() => {
    if (!signedIn) return setMine(null);
    api.myGames().then((r) => setMine(r.games), (err) => setError(err.message));
  }, [signedIn, local.length]);

  const login = async () => {
    setError('');
    setBusy('login');
    try {
      setWho((await api.login(email.trim(), password)).organiser);
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };
  const open = async (slug: string) => {
    setError('');
    setBusy(slug);
    const err = await openServerGame(slug);
    setBusy('');
    if (err) return setError(err);
    nav('/build');
  };

  if (who === undefined) return null;
  return (
    <section className="card r16">
      <div className="spread wrap">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>On the hunt server</h2>
        {signedIn && (
          <span className="row small muted" style={{ gap: 8 }}>
            Signed in as {who.name || who.email}
            <Link to="/account/security" className="mini">Account security</Link>
            <button className="mini" onClick={async () => { await api.logout().catch(() => {}); setWho(null); }}>Sign out</button>
          </span>
        )}
      </div>
      {who === 'offline' ? (
        <span className="small muted">The hunt server can’t be reached from here, so only this device’s games are available.</span>
      ) : !signedIn ? (
        <>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Sign in to build and run games on the server: every organiser’s laptop and phone then sees the same hunt, setup progress and teams. Organiser accounts are set up by the server’s admin.</span>
          <form className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void login(); }}>
            <label className="lbl">Email<input className="fld sm" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="lbl">Password<input className="fld sm" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <button className="primary-sm" disabled={!email.trim() || !password || busy === 'login'}>Sign in</button>
          </form>
          <Link to="/account/forgot" className="small">Forgot your password?</Link>
        </>
      ) : mine === null ? (
        <span className="small muted">Loading…</span>
      ) : mine.length === 0 ? (
        <span className="small muted">No games on the server yet. Move one of this device’s games there (below).</span>
      ) : (
        <div className="scroll-x">
          <table>
            <thead><tr><th>Game</th><th>Link</th><th>Your role</th><th>Published</th><th></th></tr></thead>
            <tbody>
              {mine.map((g) => {
                const here = local.find((x) => x.cloud && x.slug === g.slug);
                return (
                  <tr key={g.id}>
                    <td><b style={{ fontWeight: 600 }}>{g.title}</b>{g.demo && <span className="tag" style={{ marginLeft: 8, background: 'var(--brass)', color: '#2A1E06' }} title="Made-up teams and progress, for showing how the hunt works">Demo</span>}</td>
                    <td className="muted nowrap">{joinPath(g.slug)}</td>
                    <td className="muted">{ROLE_NAMES[g.role] ?? g.role}</td>
                    <td className="muted">{g.version ? `v${g.version}` : 'Not yet'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="mini" disabled={busy === g.slug} onClick={() => open(g.slug)}>{here ? 'Open' : busy === g.slug ? 'Loading…' : 'Open on this device'}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {error && <div className="err small" role="alert">{error}</div>}
    </section>
  );
}

/** Move one of this device's games to the server: pick its link there. */
function MoveButton({ game }: { game: GameMeta }) {
  const [busy, setBusy] = useState(false);
  const move = async () => {
    const free = await api.slugFree(game.slug).catch(() => null);
    const slug = prompt(
      `Move “${game.title}” to the hunt server. Its link there${free && !free.ok ? ` (“${game.slug}” is taken: ${free.problem})` : ''}:`,
      free?.ok ? game.slug : `${game.slug}-2`,
    );
    if (!slug) return;
    setBusy(true);
    const err = await moveGameToServer(game.id, cleanSlugInput(slug));
    setBusy(false);
    if (err) alert(err);
  };
  return <button className="mini" disabled={busy} onClick={move}>{busy ? 'Moving…' : 'Move to server'}</button>;
}

/** Builder → Games: every game on this device. */
export function GamesSection() {
  const { games } = useGames();
  const active = useOpenGame().id;
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const { who, setWho } = useOrganiser();
  const signedIn = !!who && who !== 'offline';
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 960, margin: '0 auto', gap: 16 }}>
      <ServerGamesCard who={who} setWho={setWho} />
      <section className="card flush r16">
        <div className="spread" style={{ padding: '16px 16px 8px' }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Games on this device</h2>
          <button className="primary-sm" onClick={() => setCreating(true)}>+ New game</button>
        </div>
        <div className="scroll-x">
          <table>
            <thead><tr><th>Game</th><th>Link</th><th>Created</th><th></th></tr></thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td><b style={{ fontWeight: 600 }}>{g.title}</b>{g.id === active && <span className="tag green" style={{ marginLeft: 8 }}>Open</span>}</td>
                  <td className="muted nowrap">{joinPath(g.slug)}{g.server && <span className="tag" style={{ marginLeft: 8 }} title="Loaded from the hunt server to play on this device">Playing</span>}{g.cloud && <span className="tag green" style={{ marginLeft: 8 }} title={`On the hunt server · ${ROLE_NAMES[g.cloud.role] ?? g.cloud.role}`}>Server</span>}</td>
                  <td className="muted">{new Date(g.createdAt).toLocaleDateString()}</td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      {signedIn && !g.cloud && !g.server && <MoveButton game={g} />}
                      {g.id !== active && !g.server && <button className="mini" onClick={() => { switchGame(g.id); nav('/build'); }}>Open</button>}
                      <button className="mini" style={{ color: 'var(--error)' }} disabled={games.length <= 1} title={games.length <= 1 ? 'The last game can’t be deleted' : undefined} onClick={() => confirm(`Delete “${g.title}” and all its teams, progress and setup from this device? Export it first if you might need it.`) && deleteGame(g.id)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="small muted" style={{ padding: '10px 16px 16px', lineHeight: 1.45 }}>The open game is the one the Builder and Games Master use on this device. Players open a game through its link, so a phone can play one game while you edit another. Rename a game in Settings → Title, and change its link in Settings → Game link until it’s published. Games you build are stored in this browser for now, so use Export to back one up or move it to another computer. A game marked Server lives on the hunt server: this device keeps a copy that syncs both ways, and deleting it here only removes the copy. A game marked Playing was loaded through a player link to play.</div>
      </section>
      {creating && <NewGameDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

/** Builder → Settings: the game's link (slug), its join URL and QR. */
export function GameLinkCard() {
  const db = useDB();
  const game = useOpenGame();
  const [slug, setSlug] = useState(game.slug);
  const [msg, setMsg] = useState('');
  useEffect(() => setSlug(game.slug), [game.slug]);
  const locked = db.versions.length > 0;
  const url = joinUrl(game.slug);
  const err = slug !== game.slug ? slugProblem(slug, game.id) : null;
  const save = async () => setMsg((game.cloud ? await changeServerSlug(game.id, slug) : setGameSlug(game.id, slug)) ?? 'Saved.');
  return (
    <section className="card r16">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Game link</h2>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Qr text={url} size={112} label="QR code for the join link" />
        <div className="col grow" style={{ gap: 8, minWidth: 260 }}>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Guests join at <a href={url} target="_blank" rel="noreferrer"><b>{url}</b></a>. Put this QR on invitations and team cards. Every stop’s QR code and NFC tag opens <code>/g/{game.slug}/t/&lt;CODE&gt;</code>, so a phone that has never seen the hunt lands in the right game.</span>
          {locked ? (
            <span className="small muted">The link is fixed because this game is published (its codes may already be printed). Make a copy in Games to use a different link.</span>
          ) : (
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <span className="small muted nowrap">{location.host}/g/</span>
              <input className="fld sm" aria-label="Game link" value={slug} aria-invalid={!!err} onChange={(e) => { setSlug(cleanSlugInput(e.target.value)); setMsg(''); }} style={{ width: 220 }} />
              <button className="primary-sm" disabled={slug === game.slug || !!err} onClick={save}>Change link</button>
              {(err || msg) && <span className={err ? 'err small' : 'small muted'}>{err || msg}</span>}
            </div>
          )}
          <JoinQrActions slug={game.slug} title={db.draft.title} />
        </div>
      </div>
    </section>
  );
}

// Builder: several games per device (switch, create, delete) and each game's
// features (which triggers, mini-games and mechanics it uses).
import { OrgNav } from '../components/OrgNav';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CHALLENGE_KINDS } from '../shared/challenges';
import { ALL_ON, featureWarnings, featuresOf, FEATURE_GROUPS, noTrigger } from '../shared/features';
import { gamesInOrg, gameStatus, isFiltered, NO_FILTERS, STATUS_NAMES } from '../shared/gameList';
import type { NewGameFrom } from '../shared/games';
import { GameListControls, useGameList } from './GameListControls';
import { parseHuntFile, type ImportResult } from '../shared/io';
import { blankHunt, isUntouchedBlank } from '../shared/games';
import { safeNext } from '../shared/signIn';
import { JoinQrActions } from '../components/JoinQr';
import { doorKey, joinUrl, Qr } from '../components/Qr';
import { buildPath, cleanSlugInput, gmPath } from '../shared/slug';
import { api, currentOrg, type BinnedGame, type ExampleHunt, type ServerGame } from '../shared/api';
import { RemoteSignInTv } from '../auth/RemoteSignIn';
import { changeServerSlug, deleteGame, deleteServerGame, reconcileServerGames, liveHunt, moveGameToServer, newGame, peekGame, saveDraft, setGameSlug, slugProblem, suggestSlug, useDB, useGames, useOpenGame } from '../shared/store';
import type { GameMeta } from '../shared/types';
import type { ChallengeKind, Features } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { useOrganiser } from '../auth/organiser';

/** Defaults for a blank game: the core mechanics on; the extras that need more setup off. */
export const BLANK_FEATURES: Features = { ...ALL_ON, phases: false, starterKey: false, ar: false, challenges: { ...ALL_ON.challenges } };

/** On/off switches for every feature, grouped. */
/** `goalTab`: the Builder's settings, where how the game ends (the cryptex finale) is set on the Goal tab instead. */
export function FeatureChecklist({ value, onChange, compact = false, goalTab }: { value: Features; onChange: (f: Features) => void; compact?: boolean; goalTab?: ReactNode }) {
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
          {g.items.filter((it) => !(goalTab && it.key === 'cryptex')).map((it) => box(value[it.key], () => onChange({ ...value, [it.key]: !value[it.key] }), it.label, it.blurb, it.key))}
          {goalTab && g.items.some((it) => it.key === 'cryptex') && goalTab}
          {gi === 0 && noTrigger(value) && <span className="err small">Pick at least one way to find checkpoints.</span>}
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
/**
 * Which game: the same picker in the Builder and the Games Master. The hunt server's games this
 * device has opened (the full list is on each app's games page): in the Builder those you can edit,
 * in the Games Master every one you have a role in. The Builder can also make a new game.
 */
export function GameSwitcher({ app = 'build' }: { app?: 'build' | 'gm' }) {
  const { games } = useGames();
  const open = useOpenGame();
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const mine = games.filter((g) => g.cloud && (app === 'gm' || g.cloud.role === 'owner' || g.cloud.role === 'editor'));
  const shown = mine.some((g) => g.id === open.id) ? open.id : '';
  return (
    <span className="row" style={{ gap: 8 }}>
      <select className="fld sm game-select" aria-label="Open game" value={shown} onChange={(e) => {
        if (e.target.value === '*') return nav(app === 'gm' ? '/gm' : '/build/games');
        const g = games.find((x) => x.id === e.target.value);
        // The setup role's Games Master is Setup.
        if (g) nav(app === 'gm' ? gmPath(g.slug, g.cloud?.role === 'crew' ? 'setup' : '') : buildPath(g.slug));
      }}>
        {!shown && <option value="">Pick a game…</option>}
        {mine.map((g) => <option key={g.id} value={g.id}>{g.title} · {g.slug}</option>)}
        <option value="*">All your games…</option>
      </select>
      {app === 'build' && <button className="ghost" onClick={() => setCreating(true)}>+ New game</button>}
      {creating && <NewGameDialog onClose={() => setCreating(false)} />}
    </span>
  );
}

/** The row under the organiser bar in the Builder and the Games Master: which game. */
export function GameBar({ app }: { app: 'build' | 'gm' }) {
  return (
    <div className="row wrap game-bar">
      <GameSwitcher app={app} />
    </div>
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
  const canCopy = !!useOpenGame().cloud; // a copy of the server game open in the Builder
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState<ImportResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pkg = file?.ok ? file : null;
  const [examples, setExamples] = useState<ExampleHunt[] | null>(null);
  const [example, setExample] = useState('');
  useEffect(() => {
    ref.current?.showModal();
    // The example hunts the server offers (needs signing in; none if it can't be reached).
    api.examples().then((r) => setExamples(r.examples), () => setExamples([]));
  }, []);
  const loadExample = async (name: string) => {
    setExample(name);
    setFile(null);
    if (!name) return;
    try {
      const r = parseHuntFile(await api.exampleFile(name), blankHunt(''));
      setFile(r);
      if (r.ok) setFeatures(featuresOf(r.hunt));
    } catch (err) {
      setFile({ ok: false, error: err instanceof Error ? err.message : 'That example couldn’t be loaded.' });
    }
  };
  const readFile = async (f?: File) => {
    if (!f) return;
    const r = parseHuntFile(await f.text(), blankHunt(''));
    setFile(r);
    if (r.ok) setFeatures(featuresOf(r.hunt));
    if (fileInput.current) fileInput.current.value = '';
  };
  const pickFrom = (f: NewGameFrom) => {
    if ((f === 'file' || f === 'example') && f !== from) {
      setFile(null);
      setExample('');
    }
    setFrom(f);
    setFeatures(f === 'blank' ? BLANK_FEATURES : f === 'copy' ? featuresOf(db.draft) : ALL_ON);
    if (f === 'file' && (from !== 'file' || !pkg)) fileInput.current?.click();
  };
  const fileTitle = pkg?.hunt.title || 'Imported hunt';
  const fromFile = from === 'file' || from === 'example';
  const finalTitle = title || (from === 'copy' ? `${db.draft.title} (copy)` : fromFile ? fileTitle : 'New hunt');
  const needsFile = fromFile && !pkg;
  const finalSlug = slug || suggestSlug(finalTitle);
  const slugErr = slugProblem(finalSlug);
  const create = async () => {
    if (noTrigger(features) || slugErr || !signedIn || needsFile) return;
    setError('');
    // Games live on the hunt server: check the link there, then create it there.
    setBusy(true);
    const free = await api.slugFree(finalSlug).catch(() => null);
    if (!free) {
      setBusy(false);
      return setError('The hunt server can’t be reached. Check the connection and try again.');
    }
    if (!free.ok) {
      setBusy(false);
      return setError(`The link “${finalSlug}” is taken: ${free.problem ?? 'pick another'}.`);
    }
    const id = newGame({ title: finalTitle, from, features, slug: finalSlug, ...(pkg ? { file: pkg } : {}) });
    const err = await moveGameToServer(id, finalSlug);
    setBusy(false);
    if (err) {
      deleteGame(id);
      return setError(`Couldn’t create it on the hunt server: ${err}`);
    }
    ref.current?.close();
    nav(buildPath(finalSlug));
  };
  const options: [NewGameFrom, string, string][] = [
    ['blank', 'Blank', 'One checkpoint and the finale, ready to fill in'],
    ...(canCopy ? [['copy', `Copy of “${db.draft.title}”`, 'Its checkpoints, settings, messages and kit list. No teams, players, progress or published versions'] as [NewGameFrom, string, string]] : []),
    ...(examples?.length ? [['example', 'An example hunt', 'A ready-made hunt from the hunt server: checkpoints, clues, puzzles, setup plan and kit list'] as [NewGameFrom, string, string]] : []),
    ['file', 'A hunt file', from === 'file' && pkg ? `${pkg.hunt.title}: ${pkg.hunt.stops.length} checkpoints${pkg.setup ? `, setup plan` : ''}${pkg.kit ? ', kit list' : ''}. Add teams in Games Master → Teams` : 'A .hunt.json exported from the Builder, or an example hunt'],
  ];
  return (
    <dialog ref={ref} className="install-dialog" style={{ width: 'min(760px, calc(100vw - 32px))', maxWidth: 'none' }} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 16 }}>
        <h2 style={{ fontSize: 19, fontWeight: 600 }}>New game</h2>
        <label className="lbl">Name
          <input className="fld sm" autoFocus value={title} placeholder={from === 'copy' ? `${db.draft.title} (copy)` : fromFile ? fileTitle : 'e.g. The Garden Party Hunt'} onChange={(e) => setTitle(e.target.value)} />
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
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(e) => void readFile(e.target.files?.[0])} />
          {from === 'example' && examples && (
            <div className="col" style={{ gap: 6, paddingLeft: 28 }}>
              <select className="fld sm" value={example} onChange={(e) => void loadExample(e.target.value)} aria-label="Example hunt">
                <option value="">Choose an example…</option>
                {examples.map((x) => <option key={x.name} value={x.name}>{x.title} · {x.stops} checkpoints</option>)}
              </select>
              {example && (() => {
                const x = examples.find((e) => e.name === example)!;
                return <span className="small muted">{x.venue}{x.puzzles.length ? ` · puzzles: ${x.puzzles.join(', ')}` : ''}. Add teams in Games Master → Teams.</span>;
              })()}
              {file && !file.ok && <span className="err small">{file.error}</span>}
            </div>
          )}
          {from === 'file' && (
            <span className="row wrap" style={{ gap: 8, paddingLeft: 28 }}>
              <button className="mini" onClick={() => fileInput.current?.click()}>{pkg ? 'Pick another file' : 'Pick a hunt file'}</button>
              {file && !file.ok && <span className="err small">{file.error}</span>}
              {pkg && pkg.warnings.length > 0 && <span className="small muted">{pkg.warnings.length} thing{pkg.warnings.length === 1 ? '' : 's'} to check after import: {pkg.warnings.slice(0, 2).join('; ')}{pkg.warnings.length > 2 ? '…' : ''}</span>}
            </span>
          )}
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl">Features <span className="small muted" style={{ fontWeight: 400 }}>You can change these later in Builder → Settings → Features</span></span>
          <FeatureChecklist value={features} onChange={setFeatures} compact />
        </div>
        {signedIn && (who.orgs?.length ?? 0) > 1 && <span className="small muted">It will belong to <b>{currentOrg(who.orgs!)!.name}</b>. To put it in another organisation, pick that one in the top bar first.</span>}
        {who !== undefined && !signedIn && <div className="err small" role="alert">Sign in on <Link to="/build/games">Games</Link> first: games are created on the hunt server.</div>}
        {error && <div className="err small" role="alert">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <button className="primary-sm" disabled={noTrigger(features) || !!slugErr || busy || !signedIn || needsFile} onClick={() => void create()}>{busy ? 'Creating…' : 'Create game'}</button>
        </div>
      </div>
    </dialog>
  );
}

/** Builder → Settings → Features: what this game uses. */
export function FeaturesSection() {
  const O = useOrgLinks();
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
        <span className="small muted" style={{ lineHeight: 1.45 }}>Anything switched off disappears from the Builder’s options and from the player app, and the game ignores it. Checkpoints keep their settings, so switching a feature back on restores them. Changes reach players after you publish.</span>
        <FeatureChecklist value={f} onChange={set} goalTab={<span className="small muted" style={{ padding: '6px 0' }}>A lock at the end is set on the <Link to={O.build('goal')}>Goal</Link> tab.</span>} />
      </section>
      {warnings.length > 0 && (
        <section className="card r16" style={{ borderColor: '#C9A867', background: '#FBF5E8' }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--brass-text)' }}>Things to sort out</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6, fontSize: 14 }}>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          <Link to={O.build('issues')} style={{ fontWeight: 600 }}>Fix them on Issues</Link>
        </section>
      )}
    </div>
  );
}

export const ROLE_NAMES: Record<string, string> = { owner: 'Owner', editor: 'Editor', gm: 'Games Master', crew: 'Setup' }; // the setup role is stored as "crew"

export { useOrganiser };

const EVERY_ORG = 'cluehunt.games.everyOrg';

/**
 * Where the Builder (/build/games) and the Games Master (/gm) start: your games
 * on the hunt server, to edit or run. Sign in first.
 */
export function GamesHome({ app }: { app: 'build' | 'gm' }) {
  const { games: local } = useGames();
  const { who, setWho, check } = useOrganiser();
  const [mine, setMine] = useState<ServerGame[] | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const signedIn = !!who && who !== 'offline';
  // Sent here to sign in from another page: back to it once that's done.
  const nav = useNavigate();
  const next = safeNext(useSearchParams()[0].get('next'));
  useEffect(() => { if (signedIn && next) nav(next, { replace: true }); }, [signedIn, next]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!signedIn) return setMine(null);
    api.myGames().then((r) => { setMine(r.games); reconcileServerGames(r.games.map((g) => g.slug)); }, (err) => setError(err.message));
  }, [signedIn, local.length]);
  const login = async () => {
    setError('');
    setBusy(true);
    try {
      setWho((await api.login(email.trim(), password)).organiser);
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // Games made in this browser before games lived on the server (not the trial copy or blank game it makes by itself).
  const older = local.filter((g) => {
    if (g.cloud || g.server || g.sample) return false;
    const d = peekGame(g.id);
    return !d || !isUntouchedBlank(d);
  });
  const canEdit = (g: ServerGame) => g.role === 'owner' || g.role === 'editor';
  const usable = mine && (app === 'build' ? mine.filter(canEdit) : mine);
  // In several organisations: the one picked in the top bar, or all of them.
  const orgs = (signedIn && who.orgs) || [];
  const org = orgs.length > 1 ? currentOrg(orgs) : undefined;
  const [everyOrg, setEveryOrg] = useState(() => { try { return localStorage.getItem(EVERY_ORG) === '1'; } catch { return false; } });
  const pickEveryOrg = (all: boolean) => { setEveryOrg(all); try { localStorage.setItem(EVERY_ORG, all ? '1' : ''); } catch { /* this visit only */ } };
  const shown = usable && org && !everyOrg ? gamesInOrg(usable, org.id, orgs.map((o) => o.id)) : usable;
  const elsewhere = (usable?.length ?? 0) - (shown?.length ?? 0);
  const list = useGameList(shown ?? [], app);
  const filtered = isFiltered(list.filters);
  return (
    <div className="desk">
      <OrgNav />
      <header className={`desk-header ${app === 'gm' ? 'dark' : ''}`}>
        <Link to="/" className="desk-title">{app === 'gm' ? 'Games Master' : 'Builder'}</Link>
        <span style={{ fontSize: 14, color: app === 'gm' ? '#C9D0CB' : 'var(--muted)' }}>{app === 'gm' ? 'Pick a game to run' : 'Your games'}</span>
      </header>
      <div className="desk-main" style={{ maxWidth: 960 }}>
        {who === undefined ? (
          <span className="muted">Loading…</span>
        ) : who === 'offline' ? (
          <section className="card r16"><span>The hunt server can’t be reached from here. Check the connection and reload.</span></section>
        ) : !signedIn ? (
          <section className="card r16" style={{ maxWidth: 480, gap: 10 }}>
            <h1 className="display" style={{ fontSize: 24 }}>Sign in</h1>
            <span className="small muted" style={{ lineHeight: 1.45 }}>Games live on the hunt server: every organiser’s laptop and phone sees the same game, and players’ phones join it there. Organiser accounts are set up by the server’s admin.</span>
            <form className="col" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); void login(); }}>
              <label className="lbl">Email<input className="fld" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="lbl">Password<input className="fld" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              <button className="btn" disabled={!email.trim() || !password || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
            <Link to="/account/forgot" className="small">Forgot your password?</Link>
            <RemoteSignInTv onSignedIn={() => void check()} />
          </section>
        ) : (
          <section className="card flush r16">
            <div className="spread" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Your games</h2>
              {app === 'build' && <button className="primary-sm" onClick={() => setCreating(true)}>+ New game</button>}
            </div>
            {org && usable && (
              <div className="row wrap" style={{ gap: 8, padding: '0 12px 8px' }}>
                <select className="fld sm" style={{ width: 'auto', maxWidth: '100%' }} aria-label="Whose games" value={everyOrg ? 'all' : 'one'} onChange={(e) => pickEveryOrg(e.target.value === 'all')}>
                  <option value="one">{org.name}</option>
                  <option value="all">All organisations</option>
                </select>
                {elsewhere > 0 && <span className="small muted">{elsewhere} more in your other organisations. Live games always show.</span>}
              </div>
            )}
            {shown === null ? (
              <span className="muted" style={{ padding: '0 16px 16px' }}>Loading…</span>
            ) : shown.length === 0 ? (
              <span className="muted" style={{ padding: '0 16px 16px' }}>{elsewhere ? `No games in ${org!.name} yet.` : 'No games yet.'} {app === 'build' ? 'Press + New game to make one.' : <Link to="/build/games">Make one in the Builder.</Link>}</span>
            ) : (
              <>
                {(shown.length > 1 || filtered) && <GameListControls list={list} roleNames={ROLE_NAMES} />}
                {list.shown.length === 0 ? (
                  <span className="muted" style={{ padding: '0 16px 16px' }}>No games match. <button className="mini" onClick={() => list.setFilters(NO_FILTERS)}>Show all games</button></span>
                ) : (
                  <ul className="game-cards">
                    {list.shown.map((g) => <GameCard key={g.id} game={g} app={app} showOrg={new Set(shown.map((x) => x.org)).size > 1} />)}
                  </ul>
                )}
              </>
            )}
          </section>
        )}
        {error && <div className="err small" role="alert">{error}</div>}
        {app === 'build' && mine && mine.length > (shown?.length ?? 0) && (
          <span className="small muted">Games you run or set up but don’t edit are in the <Link to="/gm">Games Master</Link>.</span>
        )}
        {signedIn && app === 'build' && <Bin onRestored={() => void api.myGames().then((r) => setMine(r.games), () => {})} />}
        {signedIn && app === 'build' && older.length > 0 && (
          <section className="card r16" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600 }}>Older games saved only in this browser</h2>
            <span className="small muted">From before games lived on the hunt server. Move one there to keep working on it, or delete it.</span>
            {older.map((g) => (
              <div key={g.id} className="spread wrap" style={{ gap: 8 }}>
                <span><b style={{ fontWeight: 600 }}>{g.title}</b> <span className="muted small">{g.slug}</span></span>
                <span className="row" style={{ gap: 6 }}>
                  <MoveButton game={g} />
                  <button className="mini" style={{ color: 'var(--error)' }} onClick={() => confirm(`Delete “${g.title}” from this browser? Move it to the server first if you might need it.`) && deleteGame(g.id)}>Delete</button>
                </span>
              </div>
            ))}
          </section>
        )}
      </div>
      {creating && <NewGameDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

/**
 * Where a game's live run is, as a coloured chip: not published, not started (with who has joined),
 * live, paused or ended. `big` for the game page.
 */
export function RunChip({ game, big }: { game: ServerGame; big?: boolean }) {
  const r = game.run;
  const joined = r && r.teams ? ` · ${r.teams} team${r.teams === 1 ? '' : 's'}` : '';
  const cls = gameStatus(game);
  const text = STATUS_NAMES[cls] + (cls === 'waiting' ? (r?.teams ? ` · ${r.teams} joined` : '') : cls === 'live' || cls === 'paused' ? joined : '');
  return <span className={`run-chip ${cls}${big ? ' big' : ''}`}>{cls === 'live' && <span className="run-dot" aria-hidden />}{text}</span>;
}

/** What a game's main button does for your role: run it, edit it, or (the setup role) set it up. */
export function mainAction(game: ServerGame, app: 'build' | 'gm' | 'page'): { label: string; to: string } {
  const canEdit = game.role === 'owner' || game.role === 'editor';
  if (game.role === 'crew') return { label: 'Set up', to: gmPath(game.slug, 'setup') };
  if (app === 'build' || (app === 'page' && canEdit && !game.version)) return { label: 'Edit', to: buildPath(game.slug) };
  return { label: 'Run', to: gmPath(game.slug) };
}

/** One game in a games list: the card opens the game's page; its button does the usual thing. */
function GameCard({ game: g, app, showOrg }: { game: ServerGame; app: 'build' | 'gm'; showOrg?: boolean }) {
  const main = mainAction(g, app);
  return (
    <li className="game-card">
      <Link to={`/games/${encodeURIComponent(g.slug)}`} state={{ from: app }} className="game-card-main" aria-label={`${g.title} (${g.slug}): details${g.tags?.length ? `. Tags: ${g.tags.join(', ')}` : ''}`}>
        <span className="game-card-title">{g.title}</span>
        <span className="game-card-meta">/g/{g.slug} · {ROLE_NAMES[g.role] ?? g.role}{g.version ? ` · v${g.version}` : ''}{showOrg && g.org ? ` · ${g.org}` : ''}</span>
        <span className="game-tags">
          <RunChip game={g} />
          {g.tags?.map((t) => <span key={t} className="game-tag">{t}</span>)}
        </span>
      </Link>
      <span className="game-card-chev" aria-hidden>›</span>
      <Link to={main.to} className="primary-sm game-card-go">{main.label}</Link>
    </li>
  );
}

/** Deleted games you can put back, for 30 days. Nothing shows while it's empty. */
function Bin({ onRestored }: { onRestored: () => void }) {
  const [games, setGames] = useState<BinnedGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => api.bin().then((r) => setGames(r.games), () => {}); // an older server has none
  useEffect(() => void load(), []);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setTold(null);
    try { await fn(); setTold({ ok: true, text: ok }); }
    catch (e) { setTold({ ok: false, text: (e as Error).message }); }
    await load();
    setBusy(false);
  };
  const purge = (g: BinnedGame) => {
    const typed = prompt(`Delete “${g.title}” for good? This can’t be undone. Type its link, ${g.slug}, to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== g.slug) return setTold({ ok: false, text: 'That isn’t its link, so nothing was deleted.' });
    void run(() => api.purgeGame(g), `“${g.title}” is deleted for good.`);
  };
  if (!games.length && !told) return null;
  return <section className="card r16" style={{ gap: 8 }} aria-label="Bin">
    <h2 style={{ fontSize: 15, fontWeight: 600 }}>Bin</h2>
    <span className="small muted">Deleted games are kept for 30 days. Putting one back brings back its link, codes, teams and progress.</span>
    {games.map((g) => (
      <div key={g.id} className="spread wrap" style={{ gap: 8 }}>
        <span className="col" style={{ gap: 1 }}><b style={{ fontWeight: 600 }}>{g.title}</b><span className="muted small">/g/{g.slug} · deleted{g.deletedBy && ` by ${g.deletedBy}`} · goes for good {new Date(g.goesAt).toLocaleDateString()}</span></span>
        <span className="row" style={{ gap: 6 }}>
          <button className="mini" disabled={busy} aria-label={`Put ${g.title} back`} onClick={() => void run(async () => { await api.restoreGame(g.id); onRestored(); }, `“${g.title}” is back in your games.`)}>Put back</button>
          <button className="mini" style={{ color: 'var(--error)' }} disabled={busy} aria-label={`Delete ${g.title} for good`} onClick={() => purge(g)}>Delete for good</button>
        </span>
      </div>
    ))}
    {told && <span className={told.ok ? 'small ok' : 'small err'} role="status">{told.text}</span>}
  </section>;
}

/** Move one of this browser's older games to the server: pick its link there. */
function MoveButton({ game }: { game: GameMeta }) {
  const nav = useNavigate();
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
    if (err) return alert(err);
    nav(buildPath(cleanSlugInput(slug)));
  };
  return <button className="mini" disabled={busy} onClick={move}>{busy ? 'Moving…' : 'Move to server'}</button>;
}

/** Builder → Settings → Sharing: the game's link (slug), its join URL and QR. */
export function GameLinkCard() {
  const db = useDB();
  const game = useOpenGame();
  const [slug, setSlug] = useState(game.slug);
  const [msg, setMsg] = useState('');
  useEffect(() => setSlug(game.slug), [game.slug]);
  const navigate = useNavigate();
  const published = db.versions.length > 0;
  const url = joinUrl(game.slug, doorKey(liveHunt(db)));
  const err = slug !== game.slug ? slugProblem(slug, game.id) : null;
  const save = async () => {
    if (published && !confirm(`Change the link to ${location.host}/g/${slug}?\n\nThe old link stops working: join cards, QR codes and NFC tags made with it, and players' phones still on it. Print them again with the new link.`)) return;
    const was = game.slug;
    const problem = game.cloud ? await changeServerSlug(game.id, slug) : setGameSlug(game.id, slug);
    setMsg(problem ?? 'Saved.');
    // This page's address has the link in it: follow the game to its new one.
    if (!problem) navigate(location.pathname.replace(`/${encodeURIComponent(was)}/`, `/${encodeURIComponent(slug)}/`) + location.search, { replace: true });
  };
  return (
    <section className="card r16">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Game link</h2>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Qr text={url} size={112} label="QR code for the join link" />
        <div className="col grow" style={{ gap: 8, minWidth: 260 }}>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Guests join at <a href={url} target="_blank" rel="noreferrer"><b>{url}</b></a>. Put this QR on invitations and team cards. Every checkpoint’s QR code and NFC tag opens <code>/g/{game.slug}/t/&lt;CODE&gt;</code>, so a phone that has never seen the hunt lands in the right game.</span>
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="small muted nowrap">{location.host}/g/</span>
            <input className="fld sm" aria-label="Game link" value={slug} aria-invalid={!!err} onChange={(e) => { setSlug(cleanSlugInput(e.target.value)); setMsg(''); }} style={{ width: 220 }} />
            <button className="primary-sm" disabled={slug === game.slug || !!err} onClick={() => void save()}>Change link</button>
            {(err || msg) && <span className={err ? 'err small' : 'small muted'}>{err || msg}</span>}
          </div>
          {published && <span className="small muted">This game is published: changing the link stops the old one working, with any join cards, QR codes and NFC tags made with it.</span>}
          <JoinQrActions slug={game.slug} title={db.draft.title} starterKey={doorKey(liveHunt(db))} />
        </div>
      </div>
    </section>
  );
}

/** Delete a server game for good, after typing its link: every run, team, player and picture goes. */
export function DeleteGameDialog({ game, onClose }: { game: ServerGame; onClose: (deleted: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const done = useRef(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = async () => {
    setBusy(true);
    setError('');
    const err = await deleteServerGame(game.slug);
    setBusy(false);
    if (err) return setError(err);
    done.current = true;
    ref.current?.close();
  };
  return (
    <dialog ref={ref} aria-label={`Delete ${game.title}`} onClose={() => onClose(done.current)} style={{ maxWidth: 440, border: 0, borderRadius: 16, padding: 20 }}>
      <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (typed.trim() === game.slug) void go(); }}>
        <h2 className="display" style={{ fontSize: 20 }}>Delete “{game.title}”?</h2>
        <span className="small" style={{ lineHeight: 1.45 }}>
          This deletes the game from the hunt server for everyone: its checkpoints and published versions, teams, players, past runs and results, and pictures. It stays in the <b>Bin</b>, under your games, for 30 days in case you want it back.
          {game.version ? ' Players’ join links stop working.' : ''}
        </span>
        <label className="lbl"><span>Type <b style={{ fontFamily: 'ui-monospace, monospace' }}>{game.slug}</b> to confirm</span>
          <input className="fld" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {error && <span className="err small" role="alert">{error}</span>}
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="primary-sm" style={{ background: 'var(--error)' }} disabled={typed.trim() !== game.slug || busy}>{busy ? 'Deleting…' : 'Delete'}</button>
        </div>
      </form>
    </dialog>
  );
}

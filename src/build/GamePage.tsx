// One game's page, opened from either games list (/games/:slug): where its run is, whether it's
// published, the link players join at, and every way in (Run, Edit, Set up, the player page).
// Owners delete it from here.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { OrgNav } from '../components/OrgNav';
import { useOrganiser } from '../auth/organiser';
import { api, type ServerGame } from '../shared/api';
import { fmtClock } from '../shared/engine';
import { buildPath, gmPath, joinPath } from '../shared/slug';
import { allTags } from '../shared/gameList';
import { signInPath } from '../shared/signIn';
import { GameTags } from './GameTags';
import { DeleteGameDialog, mainAction, ROLE_NAMES, RunChip } from './Games';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function GamePage() {
  const { slug = '' } = useParams();
  const here = useLocation();
  const from = (here.state as { from?: string } | null)?.from;
  const nav = useNavigate();
  const { who } = useOrganiser();
  const signedIn = !!who && who !== 'offline';
  const [game, setGame] = useState<ServerGame | null | undefined>(undefined);
  const [known, setKnown] = useState<string[]>([]); // the tags on all your games, to pick from
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    api.myGames().then((r) => { setGame(r.games.find((g) => g.slug === slug) ?? null); setKnown(allTags(r.games)); }, (err) => setError(err.message));
  }, [signedIn, slug]);
  const back = from === 'build' ? '/build/games' : '/gm';

  const page = (body: ReactNode) => (
    <div className="desk">
      <OrgNav />
      <header className="desk-header">
        <Link to={back} className="small" style={{ fontWeight: 600 }}>← Your games</Link>
      </header>
      <div className="desk-main" style={{ maxWidth: 720 }}>{body}</div>
    </div>
  );
  if (who === undefined || (signedIn && game === undefined && !error)) return page(<span className="muted">Loading…</span>);
  if (!signedIn) return page(<section className="card r16"><span><Link to={signInPath(here)}>Sign in</Link> to open this game.</span></section>);
  if (error) return page(<div className="err" role="alert">{error}</div>);
  if (!game) return page(<section className="card r16"><span>There’s no game at <b>{slug}</b> that you have a role in.</span></section>);

  const canEdit = game.role === 'owner' || game.role === 'editor';
  const canRun = game.role !== 'crew';
  const r = game.run;
  const url = `${location.origin}${joinPath(game.slug)}`;
  const main = mainAction(game, 'page');
  // Every way in for this role, the usual one first and filled in.
  const ways: { label: string; about: string; to: string; external?: boolean }[] = [
    ...(canRun ? [{ label: 'Run', about: 'Games Master console: start the hunt, follow teams, send messages', to: gmPath(game.slug) }] : []),
    ...(canEdit ? [{ label: 'Edit', about: 'Builder: checkpoints, clues, puzzles, settings, publish', to: buildPath(game.slug) }] : []),
    { label: 'Set up', about: 'Setup: put out every item, walking the venue (best on a phone)', to: gmPath(game.slug, 'setup') },
    ...(game.version ? [{ label: 'Player page ↗', about: 'What players see when they join, in a new tab', to: joinPath(game.slug), external: true }] : []),
  ].sort((a, b) => Number(b.to === main.to) - Number(a.to === main.to));

  const runLine = !game.version
    ? 'Players can’t join until it’s published in the Builder.'
    : !r || r.status === 'waiting'
      ? r?.players ? `${plural(r.teams, 'team')} · ${plural(r.players, 'player')} joined, waiting for the start.` : 'Nobody has joined yet.'
      : r.status === 'ended'
        ? `This run has ended${r.startedAt ? ` (it started ${fmtClock(r.startedAt)})` : ''}. Start a new run from the console for the next group.`
        : `${r.status === 'paused' ? 'Paused' : 'Running'} since ${r.startedAt ? fmtClock(r.startedAt) : '—'} · ${plural(r.teams, 'team')}, ${plural(r.players, 'player')}.`;

  return page(<>
    <div className="col" style={{ gap: 6 }}>
      <h1 className="display" style={{ fontSize: 28, lineHeight: 1.15 }}>{game.title}</h1>
      <span className="small muted">{ROLE_NAMES[game.role] ?? game.role}{game.demo ? ' · demo game' : ''}</span>
    </div>

    <section className="card r16" aria-label="Status" style={{ gap: 10 }}>
      <RunChip game={game} big />
      <span style={{ lineHeight: 1.45 }}>{runLine}</span>
      <span className="small muted">
        {game.version ? `Published v${game.version}${game.publishedAt ? ` on ${day(game.publishedAt)}` : ''}` : 'Not published yet'}
        {game.savedAt ? ` · last edited ${day(game.savedAt)}` : ''}
      </span>
    </section>

    <nav className="game-ways" aria-label="Open this game">
      {ways.map((w) => {
        const inner = <><span className="game-way-label">{w.label}</span><span className="game-way-about">{w.about}</span></>;
        const cls = `game-way${w.to === main.to ? ' main' : ''}`;
        return w.external
          ? <a key={w.label} href={w.to} target="_blank" rel="noreferrer" className={cls}>{inner}</a>
          : <Link key={w.label} to={w.to} className={cls}>{inner}</Link>;
      })}
    </nav>

    <section className="card r16" style={{ gap: 8 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Players join at</h2>
      <span className="row wrap" style={{ gap: 8 }}>
        <code style={{ fontSize: 14, wordBreak: 'break-all' }}>{url}</code>
        <button className="mini" onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
      </span>
      <span className="small muted">The QR code to show or print, with the starter key, is under <b>Join QR</b> in the console.</span>
    </section>

    <GameTags key={game.slug} game={game} known={known} canEdit={canEdit} onChange={(tags) => setGame({ ...game, tags })} />

    {game.role === 'owner' && (
      <section className="card r16" style={{ gap: 8, borderColor: '#E3C3BA' }}>
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>Delete this game</h2>
        <span className="small muted">Removes it from the hunt server for everyone, with its runs, teams and pictures. You can put it back from the bin for 30 days.</span>
        <button className="mini" style={{ color: 'var(--error)', alignSelf: 'flex-start' }} onClick={() => setDeleting(true)}>Delete…</button>
      </section>
    )}
    {deleting && <DeleteGameDialog game={game} onClose={(done) => { setDeleting(false); if (done) nav(back); }} />}
  </>);
}

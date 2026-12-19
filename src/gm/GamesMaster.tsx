import { GameBar } from '../build/Games';
import { OrgNav } from '../components/OrgNav';
import { api } from '../shared/api';
import { cleanSlugInput, gmPath } from '../shared/slug';
import { CopyBadge, DeviceOnlyNote } from '../components/CloudStatus';
import { GmNav } from './GmShell';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { JoinQrDialog } from '../components/JoinQr';
import { PinSizePicker, usePinSize, type MapDot, type PinSize } from '../components/SiteMap';
import { FloorPlan } from '../components/FloorPlan';
import { planGeo } from '../shared/planGeo';
import type { MapTeam } from '../build/LocationMap';

const LocationMap = lazy(() => import('../build/LocationMap'));

/**
 * The console's venue map, as the hunt maps its venue: the site plan, the real map, or both with a
 * switch. Full screen for a second screen or the finale's TV (Esc or Close to come back).
 */
function VenueMap({ hunt, dots, teams, pins, children }: { hunt: Hunt; dots: MapDot[]; teams: MapTeam[]; pins: PinSize; children?: ReactNode }) {
  const style = E.venueMapStyle(hunt);
  const [show, setShow] = useState<'plan' | 'gps'>(style === 'gps' ? 'gps' : 'plan');
  const [full, setFull] = useState(false);
  const [floor, setFloor] = useState('');
  const box = useRef<HTMLElement>(null);
  const view = style === 'both' ? show : style;
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', esc);
    box.current?.requestFullscreen?.().catch(() => undefined);
    const out = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', out);
    return () => { window.removeEventListener('keydown', esc); document.removeEventListener('fullscreenchange', out); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  }, [full]);
  const h = full ? 'calc(100vh - 90px)' : 300;
  const noGps = view === 'gps' && !hunt.stops.some((s) => E.stopGps(s)) && !teams.some((t) => t.at);
  return (
    <section ref={box} className={full ? 'card venue-full' : 'card'} aria-label="Venue map">
      <div className="spread wrap">
        <h2 style={{ fontSize: full ? 22 : 16, fontWeight: 600 }}>{full ? hunt.title : 'Venue map'}</h2>
        <div className="row wrap" style={{ gap: 8 }}>
          {style === 'both' && <div className="row" role="radiogroup" aria-label="Which map" style={{ gap: 4 }}>
            {(['plan', 'gps'] as const).map((v) => <button key={v} type="button" className={`mini${show === v ? ' on' : ''}`} aria-pressed={show === v} onClick={() => setShow(v)}>{v === 'plan' ? 'Site plan' : 'Map'}</button>)}
          </div>}
          <PinSizePicker view="gm" />
          <button type="button" className="mini" onClick={() => setFull(!full)}>{full ? 'Close' : '⛶ Full screen'}</button>
        </div>
      </div>
      {view === 'plan'
        ? <FloorPlan hunt={hunt} floor={floor} onFloor={setFloor} dots={dots} height={full ? window.innerHeight - 130 : 300} pins={pins} />
        : noGps
          ? <div className="note">No checkpoint has a GPS location yet: set them in the Builder’s Venue map.</div>
          : <Suspense fallback={<div className="location-map" style={{ height: h }} />}><LocationMap key={full ? 'full' : 'small'} hunt={hunt} teams={teams} editable={false} findBox={false} height={h} pins={pins} /></Suspense>}
      {!full && children}
    </section>
  );
}
import { GoogleMapsPanel } from '../components/GoogleMapsPanel';
import { PhaseStatus } from '../build/Builder';
import { MessageDialog, QuickPicks } from './MessageDialog';
import { gameMessages, standardMessagesFor } from '../shared/messages';
import { useSiteMessages } from '../shared/siteMessages';
import { PlayersDialog } from './PlayersDialog';
import { PastRuns, resultsCsv } from './PastRuns';
import { doorKey, downloadText } from '../components/Qr';
import * as E from '../shared/engine';
import type { Hunt } from '../shared/types';
import { featuresOf } from '../shared/features';
import { teamMark, unassignedTeams } from '../shared/clueSets';
import { AssignWaiting } from './AssignWaiting';
import { TeamBadge } from '../components/TeamBadge';
import { allTeamStates, AUDIT_KINDS, eventText, gm, isSoloCode, runResults, update, useDB, useNow, useOpenGame } from '../shared/store';
import { useOrgLinks } from '../play/GameRoutes';
import { TEAM_PIECES, teamColors, teamPieces } from './teamColors';
import { liveStandings, rankTieSummary } from '../shared/standings';

function TeamDot({ color, piece, logo, onPick, name }: { color: string; piece?: string; logo?: string; onPick?: () => void; name?: string }) {
  if (logo && !onPick) return <TeamBadge mark={{ logo }} size={26} ring={color} />;
  if (logo && onPick) return <button type="button" title={`${name}’s logo on the map: change its piece`} aria-label={`Map piece for ${name}: its team logo. Change it`} onClick={onPick} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer', display: 'inline-flex' }}><TeamBadge mark={{ logo }} size={26} ring={color} /></button>;
  if (!piece) return <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: color, flex: 'none' }} />;
  const look = { width: 26, height: 26, borderRadius: 13, border: `2px solid ${color}`, background: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, lineHeight: 1, flex: 'none', padding: 0 } as const;
  return onPick
    ? <button type="button" title={`${name}’s piece on the map: change it`} aria-label={`Map piece for ${name}: ${piece}. Change it`} onClick={onPick} style={{ ...look, cursor: 'pointer' }}>{piece}</button>
    : <span aria-hidden style={look}>{piece}</span>;
}

/** Choose a team's playing piece for the map. Pieces other teams have are marked. */
function PiecePicker({ team, pieces, onClose }: { team: { id: string; name: string; icon?: string }; pieces: Map<string, string>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const mine = pieces.get(team.id);
  const usedBy = new Map([...pieces].filter(([id]) => id !== team.id).map(([id, p]) => [p, id]));
  const choose = (icon?: string) => {
    update((d) => {
      const t = d.teams.find((x) => x.id === team.id);
      if (!t) return;
      if (icon) t.icon = icon;
      else delete t.icon;
    });
    ref.current?.close();
  };
  return (
    <dialog ref={ref} className="install-dialog" aria-label={`Map piece for ${team.name}`} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()} style={{ width: 'min(420px, calc(100vw - 32px))', maxWidth: 'none' }}>
      <div className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>{team.name}’s piece on the map</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
          {TEAM_PIECES.map((p) => {
            const taken = usedBy.has(p);
            return (
              <button key={p} type="button" aria-pressed={p === mine} aria-label={`${p}${taken ? ' (another team has it)' : ''}`} title={taken ? 'Another team has this one' : undefined} onClick={() => choose(p)}
                style={{ height: 40, fontSize: 22, borderRadius: 10, border: p === mine ? '2px solid var(--green)' : '1px solid var(--border)', background: p === mine ? 'var(--tint)' : '#fff', opacity: taken ? 0.35 : 1, padding: 0 }}>{p}</button>
            );
          })}
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="mini" onClick={() => choose(undefined)} disabled={!team.icon}>Pick for me</button>
          <button className="mini" onClick={() => ref.current?.close()}>Done</button>
        </div>
      </div>
    </dialog>
  );
}

/** Give a team points or take them away, with a reason for its phones and the log. */
function AdjustPoints({ team }: { team: E.TeamState['team'] }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [done, setDone] = useState('');
  const n = Math.abs(Math.trunc(Number(amount)));
  const ok = Number.isFinite(n) && n > 0 && n <= E.MAX_GM_POINTS;
  const send = (sign: 1 | -1) => {
    if (!ok || !gm.points(team, sign * n, reason.trim())) return;
    setDone(`${sign > 0 ? 'Added' : 'Took away'} ${n} pts${reason.trim() ? `: ${reason.trim()}` : ''}`);
    setAmount('');
    setReason('');
  };
  return (
    <div className="col" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <h3 style={{ fontSize: 15, fontWeight: 600 }}>Add or take away points</h3>
      <div className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="lbl" style={{ width: 90 }}>Points
          <input className="fld sm" inputMode="numeric" value={amount} placeholder="e.g. 5" aria-label="Points" onChange={(e) => { setAmount(e.target.value.replace(/\D/g, '').slice(0, 4)); setDone(''); }} />
        </label>
        <label className="lbl grow" style={{ minWidth: 180 }}>Reason (the team sees it)
          <input className="fld sm" value={reason} maxLength={200} placeholder="e.g. Best team costume" onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(1)} />
        </label>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="primary-sm" disabled={!ok} onClick={() => send(1)}>+ Add{ok ? ` ${n}` : ''}</button>
        <button className="mini" disabled={!ok} onClick={() => send(-1)} style={{ color: ok ? 'var(--error)' : undefined }}>− Take away{ok ? ` ${n}` : ''}</button>
      </div>
      {done && <span className="small" role="status" style={{ color: 'var(--green-hover)', fontWeight: 600 }}>{done}</span>}
    </div>
  );
}

function ScoreDetails({ state: s, rank, tie, now, onClose }: { state: E.TeamState; rank: number | null; tie: string; now: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const chargedHints = s.breakdown.filter((b) => b.label.startsWith('Hint ')).length;
  const freeHints = s.hintsUsed - chargedHints;
  return (
    <dialog ref={ref} className="install-dialog" aria-label={`Score details for ${s.team.name}`} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()} style={{ width: 'min(560px, calc(100vw - 32px))', maxWidth: 'none', maxHeight: '85vh', overflowY: 'auto' }}>
      <div className="col" style={{ gap: 14 }}>
        <div className="spread" style={{ gap: 12 }}><h2 style={{ fontSize: 20, fontWeight: 600 }}>{s.team.name} · score details</h2><button className="mini" onClick={() => ref.current?.close()}>Close</button></div>
        <div className="small muted">{rank ? `Rank #${rank}` : 'Waiting for wave'} · {s.finished ? 'Finished' : s.started ? `${s.index} checkpoints solved` : 'Not started'} · {s.started ? `${E.fmtDuration(E.elapsedMs(s, now))} elapsed${s.finished ? '' : ' so far'}` : 'No elapsed time'}</div>
        <div className="col" style={{ gap: 6 }}>
          {s.breakdown.length === 0 && <span className="small muted">No points earned or lost yet.</span>}
          {s.breakdown.map((b, i) => <div key={i} className="spread small" style={{ gap: 12, borderBottom: '1px solid var(--border)', paddingBottom: 5 }}><span>{b.label}</span><b style={{ color: b.pts < 0 ? 'var(--error)' : undefined, whiteSpace: 'nowrap' }}>{b.pts > 0 ? '+' : ''}{b.pts}</b></div>)}
          {freeHints > 0 && <div className="spread small"><span>Free hints (including Games Master grants)</span><b>0 × {freeHints}</b></div>}
          <div className="spread" style={{ fontWeight: 600, paddingTop: 6 }}><span>Total</span><span>{s.score} pts</span></div>
        </div>
        <div className="small muted">{s.hintsUsed} hints · {s.wrongTotal} wrong answers · {s.pings} hot-or-cold pings</div>
        <AdjustPoints team={s.team} />
        {rank && <div className="note" style={{ fontSize: 13 }}><div><b>Tie breaker</b><br />{tie}<br />Order: points, finished, checkpoints solved, elapsed time, fewest pings, team name.</div></div>}
      </div>
    </dialog>
  );
}

export function GamesMaster() {
  const [gmPins] = usePinSize('gm');
  const O = useOrgLinks();
  const db = useDB();
  const game = useOpenGame();
  const now = useNow(1000);
  const { hunt, session, states } = allTeamStates(db, 'live');
  const day = E.eventDay(hunt, db.events);
  const [text, setText] = useState('');
  const [msgTo, setMsgTo] = useState<E.TeamState | null>(null);
  const [playersOf, setPlayersOf] = useState<string | null>(null); // team id
  const [scoreOf, setScoreOf] = useState<string | null>(null);
  const [teamSort, setTeamSort] = useState<'standings' | 'attention'>('standings');
  // Names playing solo more than once: most likely one person on two phones or browsers.
  const soloNames = new Map<string, number>();
  for (const p of db.players) {
    const t = db.teams.find((x) => x.id === p.teamId);
    if (t && t.session === 'live' && isSoloCode(t.code)) soloNames.set(p.name.trim().toLowerCase(), (soloNames.get(p.name.trim().toLowerCase()) ?? 0) + 1);
  }
  const [joinQr, setJoinQr] = useState(false);
  const [schedMin, setSchedMin] = useState(10);
  const [sent, setSent] = useState('');
  // Wave 1 can always start, even before anyone has joined: solo players who join later go into
  // the latest started wave and begin at once; teams start when their own wave does.
  const waves = [...new Set([...(session.wavesStarted.size ? [] : [1]), ...db.teams.filter((t) => t.session === 'live').map((t) => t.wave)])].sort((a, b) => a - b);
  const nextWave = waves.find((w) => !session.wavesStarted.has(w) && (!hunt.clueSets?.length || db.teams.some((t) => t.session === 'live' && t.wave === w && db.players.some((p) => p.teamId === t.id))));
  const waveTeams = db.teams.filter((t) => t.session === 'live' && t.wave === nextWave && db.players.some((p) => p.teamId === t.id));
  const missingClueSets = unassignedTeams(hunt, waveTeams);
  const clueSetReady = !hunt.clueSets?.length || (waveTeams.length > 0 && missingClueSets.length === 0);
  const startedWaves = [...session.wavesStarted.entries()].sort((a, b) => b[0] - a[0]);
  const latest = startedWaves[0];
  const firstStart = Math.min(...[...session.wavesStarted.values()]);

  const playing = states.filter((s) => s.started && !s.finished);
  const atCryptex = states.filter((s) => s.finished || s.index === E.finaleIndex(hunt)).length;
  const hintsUsed = states.reduce((a, s) => a + s.hintsUsed, 0);
  const flagged = states.filter((s) => E.isFlagged(hunt, s, now));

  const ranked = liveStandings(states, now);
  const rankById = new Map(ranked.map(({ st, rank }, i) => [st.team.id, { rank, tie: rankTieSummary(ranked, i, now) }]));
  const attentionRows = [...states].sort((a, b) => {
    const rank = (s: E.TeamState) => (s.finished ? 2 : s.started ? 0 : 1);
    return rank(a) - rank(b) || E.minutesAtStop(b, now) - E.minutesAtStop(a, now);
  });
  const standingsRows = [...ranked.map((r) => r.st), ...states.filter((s) => !s.started).sort((a, b) => a.team.name.localeCompare(b.team.name))];
  const rows = teamSort === 'standings' ? standingsRows : attentionRows;
  const scoreState = states.find((s) => s.team.id === scoreOf);

  const colors = teamColors(states.map((s) => s.team.id));
  const colorFor = (id: string) => colors.get(id) ?? '#2463A6';
  // A Builder team's symbol is its teams' piece, unless the Games Master picked another.
  const marks = new Map(states.map((s) => [s.team.id, teamMark(hunt, s.team)]));
  const pieces = teamPieces(states.map((s) => ({ id: s.team.id, icon: marks.get(s.team.id)?.symbol })));
  const logoOf = (id: string) => marks.get(id)?.logo;
  const [pieceFor, setPieceFor] = useState<string | null>(null);
  const digitTotal = hunt.stops.filter(E.hasDigit).length;
  const dots: MapDot[] = playing.filter((s) => !s.stop!.map.unplaced).map((s) => ({ key: s.team.id, floor: E.floorOf(hunt, s.stop!), x: s.stop!.map.x, y: s.stop!.map.y, color: colorFor(s.team.id), icon: pieces.get(s.team.id), ...(logoOf(s.team.id) ? { image: logoOf(s.team.id) } : {}), flagged: E.isFlagged(hunt, s, now), label: `${s.team.name} at ${s.stop!.name}` }));
  // Hunts sharing positions, with a lined-up plan: a team's piece goes where it was last seen, not its checkpoint.
  if (hunt.trackTeams) {
    const geos = new Map(E.floorsOf(hunt).map((f) => [f.id, planGeo(f.geo)] as const));
    const seen = E.lastPositions(db.events, 'live');
    for (const d of dots) {
      const at = seen.get(d.key); const geo = geos.get(d.floor ?? '');
      const p = at && geo?.toPlan(at.lat, at.lng);
      if (p && p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 70) { d.x = p.x; d.y = p.y; d.label += ` · seen ${Math.max(0, Math.round((Date.now() - at!.t) / 60_000))} min ago`; }
    }
  }
  // The same pieces on the real map: beside their checkpoint's GPS pin.
  const seenAt = hunt.trackTeams ? E.lastPositions(db.events, 'live') : new Map();
  const mapTeams: MapTeam[] = playing.map((s) => ({ ...(seenAt.get(s.team.id) ? { at: seenAt.get(s.team.id) } : {}), key: s.team.id, stopId: s.stop!.id, color: colorFor(s.team.id), label: `${s.team.name} · ${s.stop!.name}`, icon: pieces.get(s.team.id), image: logoOf(s.team.id) || undefined, flagged: dots.find((d) => d.key === s.team.id)?.flagged }));
  const audit = db.events.filter((e) => e.session === 'live' && AUDIT_KINDS.has(e.kind)).slice(-30).reverse();

  const quick = gameMessages(hunt.quickMessages);
  const site = useSiteMessages();
  const f = featuresOf(hunt);
  const raceLock = !!E.physicalLock(hunt)?.second; // a second lock on the box: the GM can swap who has which
  const lastHelp = (teamId: string) => [...db.events].reverse().find((e) => e.kind === 'help' && e.teamId === teamId && e.session === 'live');
  const status = session.ended ? ['ENDED', '#56645B'] : session.paused ? ['PAUSED', '#B5832A'] : ['LIVE', '#2F6B4F'];
  // What phones did lately: joins and messages to the Games Master (test play is labelled).
  const playerName = (id?: string) => db.players.find((p) => p.id === id)?.name ?? 'Someone';
  const teamOf = (id?: string) => db.teams.find((t) => t.id === id);
  const fromPhones = db.events.filter((e) => e.kind === 'join' || e.kind === 'help').slice(-12).reverse();
  // Made-up teams from the sample in what should be a real game (demo games and this
  // device's own practice copy are meant to have them).
  const sampleTeams = game.cloud?.demo || game.sample ? 0 : db.teams.filter((t) => t.session === 'live' && t.bot).length;
  const canReset = !game.cloud || game.cloud.role === 'owner';
  const [resetting, setResetting] = useState(false);
  const [runsVersion, setRunsVersion] = useState(0);
  const liveTeams = states.length;
  const newRun = async () => {
    const keep = game.cloud ? 'This run’s final standings are kept under Past runs (with a CSV download).' : 'This game is only on this device, so its results are downloaded as a CSV first.';
    if (!confirm(`Start a new run for the next group?\n\n${keep}\n\nThen all ${liveTeams} team${liveTeams === 1 ? '' : 's'}, their players and progress are cleared, and phones that joined are signed out. The hunt, join QR and starter key stay the same: the next group joins as normal, and you start them with Start wave 1.`)) return;
    if (!game.cloud) downloadText(`${game.slug}-results.csv`, resultsCsv(runResults(db)), 'text/csv');
    setResetting(true);
    const err = await gm.resetLive(true);
    setResetting(false);
    if (err) alert(err);
    else setRunsVersion((v) => v + 1);
  };
  const [demoMade, setDemoMade] = useState('');
  const copyAsDemo = async () => {
    const slug = prompt('Keep these made-up teams and progress as a separate demo game, for showing how the hunt works. Its link:', `${game.slug}-demo`);
    if (!slug) return;
    try {
      const r = await api.copyAsDemo(game.slug, cleanSlugInput(slug));
      setDemoMade(r.slug);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Couldn’t make the demo copy.');
    }
  };
  const resetLive = async () => {
    const n = db.teams.filter((t) => t.session === 'live').length;
    if (!confirm(`Remove all ${n} live team${n === 1 ? '' : 's'}, their players and every live event (scores, hints, messages, waves)? Phones that joined are signed out and join again. The hunt itself, setup and test mode are kept. Do this before your event, not during it.`)) return;
    setResetting(true);
    const err = await gm.resetLive();
    setResetting(false);
    if (err) alert(err);
  };

  return (
    <div className="desk">
      {pieceFor && db.teams.some((t) => t.id === pieceFor) && <PiecePicker team={db.teams.find((t) => t.id === pieceFor)!} pieces={pieces} onClose={() => setPieceFor(null)} />}
      {scoreState && <ScoreDetails state={scoreState} rank={rankById.get(scoreState.team.id)?.rank ?? null} tie={rankById.get(scoreState.team.id)?.tie ?? ''} now={now} onClose={() => setScoreOf(null)} />}
      {joinQr && <JoinQrDialog slug={game.slug} title={db.draft.title} starterKey={doorKey(hunt)} onClose={() => setJoinQr(false)} teams={featuresOf(hunt).teams ? [
        ...db.teams.filter((t) => t.session === 'live' && !t.bot && !isSoloCode(t.code)).map((t) => ({ label: t.name, code: t.code })),
        ...(hunt.joinCodes ?? []).filter((c) => !db.teams.some((t) => t.session === 'live' && E.normalizeCode(t.code) === E.normalizeCode(c.code))).map((c) => ({ label: c.label, code: c.code, note: 'printed, not used yet' })),
      ] : []} />}
      {playersOf && db.teams.some((t) => t.id === playersOf) && (
        <PlayersDialog
          key={playersOf}
          team={db.teams.find((t) => t.id === playersOf)!}
          players={db.players.filter((p) => p.teamId === playersOf)}
          events={db.events}
          onClose={() => setPlayersOf(null)}
        />
      )}
      {msgTo && (
        <MessageDialog
          key={msgTo.team.id}
          team={msgTo.team.name}
          stop={msgTo.started && !msgTo.finished ? msgTo.stop?.name : undefined}
          helpText={msgTo.helpAt ? String(lastHelp(msgTo.team.id)?.data?.text ?? '') || undefined : undefined}
          messages={quick.filter((m) => m.for === 'team')}
          onSend={(t) => gm.message(msgTo.team, t)}
          onClose={() => setMsgTo(null)}
        />
      )}
      <OrgNav />
      <GameBar app="gm" />
      <header className="desk-header">
        <Link to="/gm" className="desk-title" title="Your games">Games Master</Link>
        <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', background: status[1], color: '#fff', padding: '5px 10px', borderRadius: 999 }}>{status[0]}</span>
        <CopyBadge />
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>
          {hunt.title}
          {latest ? ` · Wave ${latest[0]} started ${E.fmtClock(latest[1])} · ${Math.round((now - firstStart) / 60000)} min elapsed` : ' · not started'}
          {latest && day.timeLimitMin && !session.ended ? <b style={{ color: latest[1] + day.timeLimitMin * 60000 - now <= 15 * 60000 ? 'var(--error)' : 'var(--ink)', fontWeight: 600 }}>{(() => {
            const left = latest[1] + day.timeLimitMin * 60000 - now;
            return left > 0 ? ` · ${Math.ceil(left / 60000)} min left` : ' · time’s up';
          })()}</b> : null}
        </span>
        <div className="row wrap" style={{ marginLeft: 'auto' }}>
          <button className="ghost" onClick={() => setJoinQr(true)}>Join QR</button>
          {nextWave !== undefined && !session.ended && <button className="brass-btn" onClick={() => gm.startWave(nextWave)} disabled={!clueSetReady} title={!clueSetReady ? 'Everyone in this wave needs a team first: put solo players in a team, and choose the version each team plays (see above).' : states.length ? undefined : 'Nobody has joined yet. Anyone who joins after this starts straight away.'}>{states.length || session.wavesStarted.size ? `Start wave ${nextWave}` : 'Start the hunt'}</button>}
          {!clueSetReady && <Link to={O.gm('teams')} className="small" style={{ color: 'var(--brass-text)' }}>{(() => {
            if (!missingClueSets.length) return 'Wait for a team to join with its team code';
            const solo = missingClueSets.filter((t) => isSoloCode(t.code)).length;
            const teams = missingClueSets.length - solo;
            return [teams && `${teams} team${teams === 1 ? ' needs' : 's need'} a Builder team`, solo && `${solo} solo player${solo === 1 ? ' needs' : 's need'} a team`].filter(Boolean).join(' · ');
          })()}</Link>}
          {!session.ended && <button className="ghost" onClick={() => (session.paused ? gm.resume() : gm.pause())}>{session.paused ? 'Resume all' : 'Pause all'}</button>}
          {!session.ended ? (
            <button className="ghost" onClick={() => confirm('End the hunt for everyone?') && gm.end()}>End hunt</button>
          ) : (
            <>
              {!session.revealed && <button className="brass-btn" onClick={() => gm.reveal()}>Reveal results</button>}
              <button className={session.revealed ? 'brass-btn' : 'ghost'} disabled={resetting} onClick={newRun}>{resetting ? 'Starting…' : 'Start a new run'}</button>
            </>
          )}
        </div>
      </header>
      <GmNav />
      {!db.versions.length && (
        <div role="note" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', fontSize: 13, padding: '8px 24px', textAlign: 'center' }}>
          <b style={{ fontWeight: 600 }}>Not published yet:</b> players’ phones can’t join until it’s published in the Builder.
        </div>
      )}
      <DeviceOnlyNote />
      <AssignWaiting />
      {sampleTeams > 0 && (
        <div role="note" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', fontSize: 13, padding: '8px 24px', textAlign: 'center', lineHeight: 1.45 }}>
          <b style={{ fontWeight: 600 }}>This game still has the sample’s made-up teams and progress.</b>{' '}
          {canReset ? (
            <>
              {game.cloud && !demoMade && <><button className="mini" onClick={copyAsDemo}>1. Keep them as a demo game</button>{' '}</>}
              {demoMade && <>Demo kept at <Link to={gmPath(demoMade)} style={{ color: 'inherit', fontWeight: 600 }}>{demoMade}</Link>.{' '}</>}
              <button className="mini" disabled={resetting} onClick={resetLive}>{resetting ? 'Clearing…' : game.cloud ? '2. Clear them from this game' : 'Clear them and start clean'}</button>
            </>
          ) : 'Ask the game’s owner to clear them before the event.'}
        </div>
      )}

      <div className="desk-main">
        <div className="stats">
          <div className="card stat"><span>Teams playing</span><span className="num">{playing.length} <small>of {states.length}</small></span></div>
          <div className="card stat"><span>{f.cryptex ? "Reached the cryptex" : "Finished"}</span><span className="num">{atCryptex}</span></div>
          <div className="card stat"><span>Hints used</span><span className="num">{hintsUsed}</span></div>
          <div className={`card stat ${flagged.length ? 'attn' : ''}`}><span>Need attention</span><span className="num">{flagged.length}</span></div>
        </div>

        <div className="gm-console-layout">
          <section className="card flush">
            <div className="spread wrap" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Leaderboard</h2>
              <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Leaderboard sort">
                <button type="button" className={teamSort === 'standings' ? 'primary-sm' : 'mini'} aria-pressed={teamSort === 'standings'} onClick={() => setTeamSort('standings')}>Standings</button>
                <button type="button" className={teamSort === 'attention' ? 'primary-sm' : 'mini'} aria-pressed={teamSort === 'attention'} onClick={() => setTeamSort('attention')}>Time at checkpoint</button>
              </div>
            </div>
            <div className="small muted" style={{ padding: '0 16px 10px' }}>Standings: points → finished → checkpoints solved → fastest elapsed time → fewest pings → team name. Open Score details to see each point change and tie breaker.</div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Rank</th><th>Team</th><th>Checkpoint</th><th>Digits</th><th>At checkpoint</th><th>Elapsed</th><th>Hints</th><th>Pings</th><th>Score</th><th>Actions</th></tr></thead>
                <tbody>
                  {rows.map((s) => {
                    const flag = E.isFlagged(hunt, s, now);
                    const hc = E.hotColdStatus(s, now);
                    const players = db.players.filter((p) => p.teamId === s.team.id);
                    return (
                      <tr key={s.team.id} style={{ background: flag ? 'var(--error-bg)' : '#fff' }}>
                        <td>{rankById.get(s.team.id)?.rank ?? '—'}</td>
                        <td className="nowrap">
                          <div className="col" style={{ gap: 2 }}>
                            <span className="row" style={{ gap: 7 }}><TeamDot color={colorFor(s.team.id)} piece={pieces.get(s.team.id)} logo={logoOf(s.team.id)} name={s.team.name} onPick={() => setPieceFor(s.team.id)} /><b style={{ fontWeight: 600 }}>{s.team.name}</b></span>
                            <span className="small muted" title={players.map((p) => p.name).join(', ')} style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{players.length ? players.map((p) => p.name).join(', ') : 'No players yet'} · wave {s.team.wave}</span>
                            {isSoloCode(s.team.code) && players.some((p) => (soloNames.get(p.name.trim().toLowerCase()) ?? 0) > 1) && <span className="small" style={{ color: 'var(--brass-text)', fontWeight: 600 }} title="Another solo player has the same name: maybe one person on two phones or browsers. Players → Remove takes out the spare.">Possible duplicate</span>}
                            {s.helpAt && <span className="small" style={{ color: 'var(--error)', fontWeight: 600 }}>Asked for help {E.fmtClock(s.helpAt)}</span>}
                            {s.awaiting && <span className="small" style={{ color: 'var(--brass-text)', fontWeight: 600 }}>Waiting for you to check {s.stop?.name ?? 'this checkpoint'} · since {E.fmtClock(s.awaiting.t)}</span>}
                            {flag && !s.helpAt && !s.awaiting && <span className="small" style={{ color: 'var(--error)', fontWeight: 600 }}>Needs attention</span>}
                          </div>
                        </td>
                        <td className="nowrap">{!s.started ? <span className="muted">Waiting</span> : s.finished ? <b style={{ color: 'var(--green-hover)' }}>Finished</b> : `${E.stopLabel(hunt, s.index)} · ${s.stop!.name}`}</td>
                        <td className="nowrap" title="How many lockbox digits the team has. The digits themselves are in the Lockbox digits panel.">{digitTotal ? `${s.digits.length} of ${digitTotal}` : '—'}</td>
                        <td className="nowrap"><span style={{ fontWeight: 600, color: flag ? 'var(--error)' : 'var(--ink)' }}>{s.started && !s.finished ? `${Math.floor(E.minutesAtStop(s, now))} min` : '—'}</span></td>
                        <td className="nowrap">{s.started ? E.fmtDuration(E.elapsedMs(s, now)) : '—'}</td>
                        <td>{s.hintsUsed}</td>
                        <td>{s.pings}</td>
                        <td style={{ fontWeight: 600 }}>{s.score}</td>
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            {s.awaiting && <>
                              <button className="mini" style={{ background: 'var(--brass)', color: '#2A1E06', borderColor: 'transparent' }} title={`${s.team.name} has solved ${s.stop?.name}: approve once you’ve checked their work`} aria-label={`Approve ${s.stop?.name} for ${s.team.name}`} onClick={() => gm.approve(s.team)}>Approve</button>
                              <button className="mini" title={`Send ${s.team.name} back to finish ${s.stop?.name}`} aria-label={`Send ${s.team.name} back`} onClick={() => { const r = prompt(`Send ${s.team.name} back to finish ${s.stop?.name}? Tell them why (their phones show it):`, 'Finish the puzzle, then show us again.'); if (r !== null) gm.sendBack(s.team, r.trim()); }}>Send back</button>
                            </>}
                            <button className="mini" onClick={() => setScoreOf(s.team.id)} title="Each point change, and add or take away points">Score / points</button>
                            {s.awaiting ? null : s.started && !s.finished && s.index === E.finaleIndex(hunt) && E.physicalLock(hunt)?.finish === 'host'
                              ? <button className="mini" style={{ background: 'var(--brass)', color: '#2A1E06', borderColor: 'transparent' }} title={`${s.team.name} opened the ${E.lockName(hunt)}: mark them finished`} aria-label={`Mark ${s.team.name} finished`} onClick={() => { if (confirm(`Mark ${s.team.name} finished? Do this once they’ve shown you the open ${E.lockName(hunt)}.`)) gm.unlock(s.team, `Opened the real ${E.lockName(hunt)}`); }}>Finished</button>
                              : <button className="mini" title={`Unlock ${s.stop?.name ?? 'this checkpoint'} for ${s.team.name}`} aria-label={`Unlock checkpoint for ${s.team.name}`} disabled={!s.started || s.finished} onClick={() => { const r = prompt(`Unlock ${s.stop?.name} for ${s.team.name}? Reason for the log:`, ''); if (r !== null) gm.unlock(s.team, r); }}>Unlock</button>}
                            {raceLock && s.index === E.finaleIndex(hunt) && !s.finished && (() => {
                              const mine = E.finaleLock(hunt, s, states);
                              const other = mine === 'first' ? 'second' : 'first';
                              return <button className="mini" title={`${s.team.name} has the ${mine === 'first' ? E.lockName(hunt) : 'combination lock'}${s.lockChoice ? ' (your choice)' : ' (first to arrive gets the ' + E.lockName(hunt) + ')'}`}
                                onClick={() => { if (confirm(`Give ${s.team.name} the ${other === 'first' ? E.lockName(hunt) : 'combination lock'} instead?`)) gm.finaleLock(s.team, other); }}>
                                {mine === 'first' ? `Has the ${E.lockName(hunt)}` : 'Has the combination'} · swap</button>;
                            })()}
                            {f.hints && <button className="mini" disabled={!s.started || s.finished || s.hintsShown >= 3} onClick={() => gm.grantHint(s.team)}>Grant hint</button>}
                            <button className="mini" onClick={() => setMsgTo(s)}>Message</button>
                            <button className="mini" onClick={() => setPlayersOf(s.team.id)}>Players</button>
                            {f.hotCold && !hc.available && hc.reason === 'locked' && <button className="mini" onClick={() => gm.unlockHotCold(s.team)} title={`Unlocks by itself in ${E.fmtDuration(hc.unlocksInMs ?? 0)}`}>Hot/cold now</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {states.length === 0 && <div style={{ padding: '12px 16px' }} className="muted">No teams yet. Players appear here the moment they join (Join QR above).</div>}
            <div style={{ padding: '12px 16px' }} className="small muted">
              Flagged after {hunt.scoring.flagAfterMin} minutes at one checkpoint, or when a team asks for help. Every override is logged.
            </div>
          </section>

          <div className="gm-panel-grid">
            <VenueMap hunt={hunt} dots={dots} teams={mapTeams} pins={gmPins}>
              <GoogleMapsPanel hunt={hunt} compact />
              <div className="row small wrap" style={{ gap: 14, color: 'var(--body)' }}><span>● Numbered checkpoint</span><span>Team pieces match the leaderboard: click a team’s piece there to change it</span></div>
            </VenueMap>
            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Announcement</h2>
              <QuickPicks title="Standard announcements" messages={standardMessagesFor('all', site.standard)} ctx={{}} onPick={(t) => { setText(t); setSent(''); }} />
              <QuickPicks title="This game" messages={quick.filter((m) => m.for === 'all')} ctx={{}} onPick={(t) => { setText(t); setSent(''); }} />
              <div className="row wrap" style={{ gap: 6 }}>
                {[15, 5].map((m) => (
                  <button key={m} className="mini" onClick={() => { if (confirm(`Send the ${m}-minute warning to every phone now?`)) { gm.announce(WARNING_TEXT[m]); setSent(`${m}-minute warning sent to every phone`); } }}>{m}-minute warning</button>
                ))}
                {day.timeLimitMin ? <span className="small muted" style={{ alignSelf: 'center' }}>Phones also warn by themselves ({day.timeLimitMin} min hunt).</span> : <Link to={O.gm('day')} className="small" style={{ alignSelf: 'center' }}>Set a hunt length for automatic warnings</Link>}
              </div>
              <label className="lbl small">Send to every phone
                <textarea className="fld" rows={2} value={text} placeholder="Pick a message above or write your own" onChange={(e) => { setText(e.target.value); setSent(''); }} style={{ fontWeight: 400, fontSize: 14 }} />
              </label>
              {E.unfilledPlaceholders(text, {}).length > 0 && <span className="small" style={{ color: 'var(--brass-text)' }}>{E.unfilledPlaceholders(text, {}).map((k) => `{${k}}`).join(' and ')} only works in a message to one team; edit it before sending.</span>}
              <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <label className="row small muted">in <input className="fld sm" type="number" min={1} value={schedMin} onChange={(e) => setSchedMin(+e.target.value)} style={{ width: 64, height: 38 }} /> min</label>
                <button className="mini" style={{ height: 38 }} disabled={!text.trim()} onClick={() => { gm.schedule(text.trim(), now + schedMin * 60000); setSent(`Scheduled for ${E.fmtClock(now + schedMin * 60000)}`); }}>Schedule</button>
                <button className="primary-sm" disabled={!text.trim()} onClick={() => { gm.announce(text.trim()); setSent('Sent to every phone'); }}>Send now</button>
              </div>
              {sent && <span className="ok">{sent}</span>}
              {db.scheduled.length > 0 && (
                <div className="col small muted" style={{ gap: 4 }}>
                  {db.scheduled.map((s) => <span key={s.id}>{E.fmtClock(s.sendAt)} · “{s.text}”</span>)}
                </div>
              )}
            </section>
            {digitTotal > 0 && <DigitsPanel hunt={hunt} rows={rows} colorFor={colorFor} />}
            <section className="card" aria-label="From the phones">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>From the phones</h2>
              {fromPhones.length === 0 ? (
                <span className="small muted">Joins and players’ messages show here as they happen.</span>
              ) : (
                fromPhones.map((e) => {
                  const team = teamOf(e.teamId);
                  const test = e.session === 'test';
                  const st = states.find((x) => x.team.id === e.teamId);
                  return (
                    <div key={e.id} className="col" style={{ gap: 2, fontSize: 14, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                      <span>
                        <span className="small muted">{E.fmtClock(e.t)}</span>{' '}
                        <b style={{ fontWeight: 600 }}>{playerName(e.playerId)}</b> {e.kind === 'join' ? <>joined {team ? team.name : 'a team'}</> : <>({team?.name ?? 'a team'}) asked for help</>}
                        {test && <> <Link to={O.gm('test')} className="tag" style={{ marginLeft: 4 }}>test</Link></>}
                      </span>
                      {e.kind === 'help' && typeof e.data?.text === 'string' && e.data.text && <span style={{ background: 'var(--paper)', borderRadius: 8, padding: '6px 8px' }}>“{e.data.text}”</span>}
                      {e.kind === 'help' && st && !test && <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => setMsgTo(st)}>Reply</button>}
                    </div>
                  );
                })
              )}
            </section>
            {(hunt.phases?.length ?? 0) > 0 && (
              <section className="card">
                <div className="spread"><h2 style={{ fontSize: 16, fontWeight: 600 }}>Phases</h2></div>
                {hunt.phases!.map((p) => {
                  const waiting = states.filter((st) => st.started && !st.finished && st.stop?.phaseId === p.id && E.phaseState(p, now) !== 'open').length;
                  return (
                    <div key={p.id} className="col" style={{ gap: 2, fontSize: 14 }}>
                      <div className="spread"><b style={{ fontWeight: 600 }}>{p.name}</b><PhaseStatus phase={p} now={now} /></div>
                      <span className="small muted">{E.describeSchedule(p)}{waiting ? ` · ${waiting} team${waiting > 1 ? 's' : ''} waiting` : ''}</span>
                    </div>
                  );
                })}
                <span className="small muted">Closed phases show their message on links and clues. Changing times needs a publish.</span>
              </section>
            )}
            {game.cloud && <PastRuns slug={game.slug} refresh={runsVersion} />}

            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Audit log</h2>
              <div className="col" style={{ gap: 8, fontSize: 13, maxHeight: 280, overflowY: 'auto' }}>
                {audit.length === 0 && <span className="muted">Nothing yet</span>}
                {audit.map((e) => (
                  <div key={e.id} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                    <span className="muted" style={{ width: 40, flex: 'none' }}>{E.fmtClock(e.t)}</span>
                    <span style={{ color: e.kind === 'help' ? 'var(--error)' : undefined }}>{eventText(db, e)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Each team's lockbox digits, hidden until the Games Master reveals them, so a
 * console on a big screen or seen over a shoulder doesn't give the combination away.
 */
function DigitsPanel({ hunt, rows, colorFor }: { hunt: Hunt; rows: E.TeamState[]; colorFor: (id: string) => string }) {
  const [shown, setShown] = useState(false);
  const digitStops = hunt.stops.filter(E.hasDigit);
  const combo = digitStops.map((st) => st.digit);
  const playing = rows.filter((r) => r.started);
  return (
    <section className="card" aria-label="Lockbox digits">
      <div className="spread">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Lockbox digits</h2>
        <button className="mini" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Reveal'}</button>
      </div>
      {!shown ? (
        <span className="small muted">Hidden, so nobody reads the combination off this screen. Reveal to help a team at the cryptex.</span>
      ) : (
        <>
          {combo.every((d) => d !== undefined) && (
            <div className="spread small"><span className="muted">Combination</span><b style={{ fontFamily: 'var(--display)', letterSpacing: '.2em', color: 'var(--brass-text)' }}>{combo.join(' ')}</b></div>
          )}
          {playing.length === 0 && <span className="small muted">No team has started yet.</span>}
          {playing.map((r) => {
            const got = new Map(r.digits.map((d) => [d.stop.id, d.digit]));
            return (
              <div key={r.team.id} className="spread" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                <span className="row small" style={{ gap: 7 }}><TeamDot color={colorFor(r.team.id)} />{r.team.name}</span>
                <span title="In checkpoint order; a dot is a digit not found yet" style={{ fontFamily: 'var(--display)', fontWeight: 600, letterSpacing: '.2em', color: 'var(--brass-text)' }}>
                  {digitStops.map((st) => got.get(st.id) ?? '·').join(' ')}
                </span>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

/** The Games Master's countdown warnings, sent as announcements. */
const WARNING_TEXT: Record<number, string> = {
  15: '15 minutes left! Keep going, and keep an eye on the clock.',
  5: '5 minutes left! Finish this checkpoint and get ready to head back.',
};

import { sameJson } from '../shared/sameJson';
import { OrgNav } from '../components/OrgNav';
import { CopyBadge, DeviceOnlyNote } from '../components/CloudStatus';
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { downloadDataUrl, downloadText, printQrCard, Qr, qrPngDataUrl, qrSvg, tagUrl } from '../components/Qr';
import { starterPath } from '../shared/joinScan';
import { joinPath } from '../shared/slug';
import { PictureField } from './PictureField';
import { FloorPlan, FloorTabs } from '../components/FloorPlan';
import { SiteMap } from '../components/SiteMap';
import { alignPins, spacePins, type PinAt } from '../shared/pinLayout';
import { planGeo } from '../shared/planGeo';
import type { MapMark } from './LocationMap';
import { StorageFullNote } from '../components/StorageFull';
import { PinSizePicker, usePinSize, type PlanFit } from '../components/SiteMap';

import { ChallengeWidget } from '../play/Challenge';
import { useHuntFiles } from './ImportExport';
import { FeaturesSection, GameBar, GameLinkCard } from './Games';
import { MiniGamesSection } from './MiniGames';
import { CheckpointPuzzles, PuzzlesSection, useLiftedDraft } from './Puzzles';
import { GoalSection } from './Goal';
import { IssuesSection, useIssueLink } from './Issues';
import { huntIssues } from '../shared/issues';
import { goalSummary } from '../shared/goal';
import { GoalCard } from './GoalCard';
import { lockType } from '../shared/locks';
import { setStickers, stickersOn } from '../shared/stickers';
import { checkpointWord, liftPuzzleTeams, puzzleAnswerOptional, puzzleFor, puzzlesAt } from '../shared/puzzles';
import { letterStops, mysteryLetters, mysteryTitle } from '../shared/mysteryWord';
import { PeopleCard } from './People';
import { PhotoTab } from './PhotoTab';
import { SightTab } from './SightTab';
import { PrintStudio } from './Print';
import { CHALLENGE_KINDS, defaultChallenge, marbleSpeed, marbleSpeedLabel } from '../shared/challenges';
import { CipherDialFields } from './ChallengeFields';
import * as E from '../shared/engine';
import { challengeKinds, featuresForStopType, featuresOf, photoCovered, sightCovered } from '../shared/features';
import { discardUnpublished, getDB, redoDraft, reloadFromServer, undoDraft, useDraftHistory, publish, useCloudStatus, saveDraft, setStopGps, uid, useDB, useNow, useOpenGame, syncCloud } from '../shared/store';
import { notePhotoPlace, PhotoPlaceOffer } from './photoPlace';
import { parseLocation } from '../shared/locate';

const LocationMap = lazy(() => import('./LocationMap'));
import { moveStop } from '../shared/games';
import { gameMessages, standardMessagesFor } from '../shared/messages';
import { useSiteMessages } from '../shared/siteMessages';
import { mapsPointUrl } from '../shared/gmaps';
import { loopIndices, routeLengths } from '../shared/routes';
import { GoogleMapsPanel } from '../components/GoogleMapsPanel';
import { CheckpointList, SpotSummary } from './CheckpointList';
import { joinCodePrefix, MAX_CLUE_SETS, MAX_JOIN_CODES, newJoinCode, TEAM_SYMBOLS } from '../shared/clueSets';
import { storePicture } from '../shared/pictures';
import { TeamBadge } from '../components/TeamBadge';
import { JoinCodesTable } from './JoinCodes';
import { SIGHT_DEFAULTS } from '../shared/sight';
import { useWide } from '../components/useWide';
import type { ChallengeKind, ClueSet, ClueSetOverride, Features, Hunt, MatchRule, Phase, QuickMessage, QuickMessageFor, Stop, StopType, GeoAnchor } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';


const QR_COLORS = [['Sage', '#2F6B4F'], ['Brass', '#B5832A'], ['Ink', '#1F2A24']] as const;


function useDraft() {
  const db = useDB();
  const hunt = useLiftedDraft(db.draft);
  const set = (fn: (h: Hunt) => void) => {
    const next = liftPuzzleTeams(structuredClone(hunt));
    fn(next);
    saveDraft(next);
  };
  return { db, hunt, set };
}

export function BuildHeader() {
  const O = useOrgLinks();
  const section = useParams().section ?? 'stops';
  const db = useDB();
  const live = db.versions[db.versions.length - 1];
  // Key order aside: the server stores the published version with its keys reordered.
  const dirty = useMemo(() => !live || !sameJson(live.hunt, db.draft), [db.draft, live]);
  const [flash, setFlash] = useState('');
  const f = featuresOf(db.draft);
  const issueCount = useMemo(() => huntIssues(db.draft).length, [db.draft]);
  const [publishing, setPublishing] = useState(false);
  const cloud = useCloudStatus();
  // Only owners and editors open the Builder; the server refuses changes from anyone else.
  const canEdit = !cloud.cloud || cloud.role === 'owner' || cloud.role === 'editor';
  const doPublish = async () => {
    setPublishing(true);
    const err = await publish();
    setPublishing(false);
    if (err) return alert(`Not published: ${err}`);
    setFlash(`Published v${(getDB().versions.at(-1)?.version ?? 0)}`);
    setTimeout(() => setFlash(''), 2500);
  };
  return (
    <>
    <header style={{ background: '#fff', borderBottom: '1px solid var(--border)' }}>
      <OrgNav />
      <GameBar app="build" />
      {/* This game: its draft, playtest and publish. */}
      <div className="row wrap" style={{ gap: '12px 20px', padding: '12px 28px 6px' }}>
        <b style={{ fontSize: 16 }}>{db.draft.title || 'Untitled hunt'}</b>
        <CopyBadge />
        <span className="muted" style={{ fontSize: 13 }}>
          Draft · saved {E.fmtClock(db.draftSavedAt)} · {live ? `live v${live.version}` : 'not published'}
          {dirty && <b style={{ color: 'var(--brass-text)', fontWeight: 600 }}> · unpublished changes</b>}
          {flash && <b className="ok"> · {flash}</b>}
          {cloud.cloud && <span title={cloud.lastSync ? `Last synced ${new Date(cloud.lastSync).toLocaleTimeString()}` : undefined}> · {cloud.waiting ? 'saving to the server…' : 'on the server'}</span>}
        </span>
        <div className="row wrap" style={{ marginLeft: 'auto', gap: 8 }}>
          {canEdit && <SaveStatus savedAt={db.draftSavedAt} cloud={cloud} />}
          {canEdit && <DraftUndo live={!!live} dirty={dirty} cloud={cloud.cloud} />}
          <Link to={O.build('playtest')} className="ghost">Playtest</Link>
          {canEdit && <button className="primary-sm" onClick={doPublish} disabled={!dirty || publishing} title={dirty ? 'Publish an immutable version for live play' : 'Nothing new to publish'}>Publish</button>}
        </div>
      </div>
      <nav aria-label="Hunt sections" className="tabs" style={{ padding: '0 28px' }}>
        <NavLink end to={O.build()} className={({ isActive }) => (isActive ? 'active' : '')}>Checkpoints</NavLink>
        <NavLink to={O.build('goal')}>Goal</NavLink>
        <NavLink to={O.build('teams')}>Teams</NavLink>
        <NavLink to={O.build('puzzles')}>Puzzles</NavLink>
        {f.phases && <NavLink to={O.build('phases')}>Phases</NavLink>}
        <NavLink to={O.build('messages')}>Messages</NavLink>
        <NavLink to={O.build('map')}>Venue map</NavLink>
        <NavLink to={O.build('print')}>Print</NavLink>
        {issueCount > 0 && <NavLink to={O.build('issues')} className={({ isActive }) => `issues-tab${isActive ? ' active' : ''}`}>Issues · {issueCount}</NavLink>}
        <NavLink to={O.build('settings')} className={() => (SETTINGS.some(([k]) => k === section) ? 'active' : '')}>Settings</NavLink>
      </nav>
      <StorageFullNote />
    </header>
    <DeviceOnlyNote />
    </>
  );
}

export function Builder({ section: forced }: { section?: string } = {}) {
  const params = useParams();
  const O = useOrgLinks();
  const section = forced ?? params.section ?? 'stops';
  return (
    <div className="desk">
      <BuildHeader />
      {section === 'stops' && <StopsSection />}
      {section === 'quick' && <Navigate to={O.build()} replace />}
      {section === 'phases' && <PhasesSection />}
      {section === 'messages' && <MessagesSection />}
      {section === 'map' && <MapSection />}
      {section === 'event' && <Navigate to={O.gm('day')} replace />}
      {SETTINGS.some(([k]) => k === section) && <SettingsLayout>
        {section === 'settings' && <GeneralSettings />}
        {section === 'features' && <FeaturesSection />}
        {section === 'scoring' && <ScoringSection />}
        {section === 'sharing' && <SharingSettings />}
        {section === 'files' && <FilesSettings />}
      </SettingsLayout>}
      {section === 'minigames' && <MiniGamesSection />}
      {section === 'puzzles' && <PuzzlesSection />}
      {section === 'goal' && <GoalSection />}
      {section === 'issues' && <IssuesSection />}
      {section === 'word' && <Navigate to={O.build('goal')} replace />}
      {section === 'teams' && <ClueSetsSection />}
      {section === 'print' && <div style={{ padding: '24px 28px', maxWidth: 1400, margin: '0 auto' }}><PrintStudio source="draft" /></div>}
    </div>
  );
}

/**
 * Builder → Teams: logical teams ("Red", "Blue"), design only: no join codes or players. What each
 * sees differently is set on the checkpoint itself (its team tabs: TeamOverrideEditor). The
 * Games Master links each live team to one of these.
 */
/** A Builder team's symbol (an emoji) and optional logo: shown on the map, leaderboards, phones and printed cards. */
function TeamLook({ team, taken }: { team: ClueSet; taken: string[] }) {
  const { set } = useDraft();
  const change = (fn: (s: ClueSet) => void) => set((h) => { const s = h.clueSets?.find((x) => x.id === team.id); if (s) fn(s); });
  const pick = (symbol: string | undefined) => change((s) => { if (symbol) s.symbol = symbol; else delete s.symbol; });
  return (
    <div className="col" style={{ gap: 12, padding: '4px 0' }}>
      <span className="small muted">How {team.name || 'this team'} looks on the venue map, leaderboards, players’ phones and printed cards. A logo shows where there’s room, the symbol in small spaces.</span>
      <div className="row wrap" style={{ gap: 6, alignItems: 'center' }} role="group" aria-label={`Symbols for ${team.name}`}>
        <span className="small" style={{ fontWeight: 600, minWidth: 60 }}>Symbol</span>
        {TEAM_SYMBOLS.map((sym) => {
          const used = taken.includes(sym);
          return <button key={sym} type="button" aria-pressed={team.symbol === sym} title={used ? 'Another team has this one' : undefined} onClick={() => pick(sym)}
            style={{ width: 38, height: 38, fontSize: 21, padding: 0, borderRadius: 10, border: team.symbol === sym ? '2px solid var(--green)' : '1px solid var(--border)', background: team.symbol === sym ? 'var(--tint)' : '#fff', opacity: used ? 0.35 : 1 }}>{sym}</button>;
        })}
        <input className="fld sm" style={{ width: 120 }} aria-label="Or type an emoji" placeholder="or type one" maxLength={8} onKeyDown={(e) => { if (e.key === 'Enter' && e.currentTarget.value.trim()) { pick(e.currentTarget.value.trim()); e.currentTarget.value = ''; } }} />
        {team.symbol && <button type="button" className="mini" onClick={() => pick(undefined)}>No symbol</button>}
      </div>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <span className="small" style={{ fontWeight: 600, minWidth: 60 }}>Logo</span>
        {team.logo
          ? <><TeamBadge mark={{ logo: team.logo }} size={44} /><button type="button" className="mini" onClick={() => change((s) => { delete s.logo; })}>Remove logo</button></>
          : <><LogoUpload onPicked={(url) => change((s) => { s.logo = url; })} /><span className="small muted">Optional: a square picture works best.</span></>}
      </div>
    </div>
  );
}

function LogoUpload({ onPicked }: { onPicked: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return <>
    <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      setBusy(true);
      setErr('');
      try { onPicked(await storePicture(f, 600)); } catch (x) { setErr(x instanceof Error ? x.message : 'Couldn’t add that picture.'); } finally { setBusy(false); e.target.value = ''; }
    }} />
    <button type="button" className="mini" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : 'Upload a logo'}</button>
    {err && <span className="small err" role="alert">{err}</span>}
  </>;
}

/** "the mystery word", or "the Letters from Santa word" when it has its own title. */

function ClueSetsSection() {
  const { db, hunt, set } = useDraft();
  const O = useOrgLinks();
  const f = featuresOf(hunt);
  const sets = hunt.clueSets ?? [];
  const add = () => {
    if (sets.length >= MAX_CLUE_SETS) return;
    set((h) => {
      h.clueSets ??= [];
      const team = { id: uid('cs'), name: `Team ${h.clueSets.length + 1}`, overrides: {} };
      h.clueSets.push(team);
      // Its own join code, so its table card puts its players straight into it.
      h.joinCodes ??= [];
      if (h.joinCodes.length < MAX_JOIN_CODES) h.joinCodes.push({ label: team.name, code: newJoinCode(team.name), clueSetId: team.id });
      h.features = { ...h.features, teams: true };
    });
  };
  const remove = (team: ClueSet) => {
    if (!confirm(`Remove ${team.name}? Its own clues, answers and pictures go too. Live teams playing it go back to the defaults when you next publish. Its join codes stay (they play the default clues), so printed cards still work.`)) return;
    set((h) => {
      h.clueSets = h.clueSets?.filter((x) => x.id !== team.id);
      h.joinCodes?.forEach((c) => { if (c.clueSetId === team.id) delete c.clueSetId; });
      if (!h.clueSets?.length) delete h.clueSets;
      h.printables?.forEach((p) => { if (p.teamPack === team.id) p.teamPack = ''; });
    });
  };
  const [lookOpen, setLookOpen] = useState('');
  // A team's join cards carry its name: "Red" and "Red 2" follow a rename, and a code nobody
  // can have printed yet (not published) gets the new name's letters too.
  const rename = (team: ClueSet, name: string) => set((h) => {
    const s = h.clueSets?.find((x) => x.id === team.id);
    if (!s) return;
    const published = new Set((db.versions.at(-1)?.hunt.joinCodes ?? []).map((c) => E.normalizeCode(c.code)));
    h.joinCodes?.forEach((c) => {
      if (c.clueSetId !== team.id) return;
      if (c.label === s.name) c.label = name;
      else if (s.name && c.label.startsWith(`${s.name} `)) c.label = name + c.label.slice(s.name.length);
      else return;
      if (!published.has(E.normalizeCode(c.code)) && /^[A-Z]{4}-/.test(c.code)) c.code = joinCodePrefix(c.label) + c.code.slice(4);
    });
    s.name = name;
  });
  /** Another table card for this team ("Elves 2"). */
  const addCode = (team: ClueSet) => set((h) => {
    h.joinCodes ??= [];
    if (h.joinCodes.length >= MAX_JOIN_CODES) return;
    const n = h.joinCodes.filter((c) => c.clueSetId === team.id).length;
    const label = n ? `${team.name} ${n + 1}` : team.name;
    h.joinCodes.push({ label, code: newJoinCode(label), clueSetId: team.id });
    h.features = { ...h.features, teams: true };
  });
  // Open a checkpoint in the Checkpoints editor on this team's tab.
  const openAt = (teamId: string, stopId: string) => {
    sessionStorage.setItem('cluehunt.build.sel', stopId);
    sessionStorage.setItem('cluehunt.build.team', teamId);
  };
  return <div style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto' }} className="col">
    <h1 className="display">Teams</h1>
    <p className="muted" style={{ lineHeight: 1.5 }}>A team here is a version of the hunt plus the <b>join code</b> on its table card. Red and Blue can have their own clues, answers, physical puzzles, jigsaw pictures or photos to find: set them on a checkpoint’s <b>Version</b> tabs; anything left blank uses the default. Guests who scan Red’s card join Red together and play Red’s clues. No players here; they appear in the Games Master on the day.</p>
    <section className="card flush r16" aria-label="Builder teams">
      {!sets.length && <span className="small muted" style={{ display: 'block', padding: '16px 16px 4px' }}>No teams yet: everyone plays the same clues.</span>}
      {sets.length > 0 && <div className="scroll-x">
        <table>
          <thead><tr><th style={{ width: 56 }} /><th>Team</th><th>Own content</th><th>Join cards</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{sets.map((team) => {
            const custom = hunt.stops.filter((s) => overrideSummary(team.overrides[s.id], { hunt, stopId: s.id, teamId: team.id })).length;
            const cards = (hunt.joinCodes ?? []).filter((c) => c.clueSetId === team.id).length;
            const open = lookOpen === team.id;
            return <Fragment key={team.id}>
              <tr>
                <td>
                  <button type="button" onClick={() => setLookOpen(open ? '' : team.id)} aria-label={`${team.name}’s symbol and logo: change them`} title="Symbol and logo"
                    style={{ width: 40, height: 40, borderRadius: 20, border: '1px solid var(--border)', background: '#fff', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    {team.symbol || team.logo ? <TeamBadge mark={team} size={team.logo ? 36 : 30} /> : <span className="small muted">+</span>}
                  </button>
                </td>
                <td style={{ minWidth: 180 }}><input className="fld sm" aria-label="Team name" value={team.name} onChange={(e) => rename(team, e.target.value)} /></td>
                <td className="small">{custom ? <a href="#team-grid">{custom} checkpoint{custom === 1 ? '' : 's'}</a> : <span className="muted">Plays the defaults</span>}</td>
                <td className="small">{cards ? `${cards} card${cards === 1 ? '' : 's'}` : <span style={{ color: 'var(--brass-text)' }}>None: the GM assigns its players</span>}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    <button className="mini" aria-expanded={open} onClick={() => setLookOpen(open ? '' : team.id)}>{open ? 'Done' : 'Edit look'}</button>
                    <button className="mini" onClick={() => addCode(team)}>+ Card</button>
                    <button className="mini" style={{ color: 'var(--error)' }} onClick={() => remove(team)}>Remove</button>
                  </span>
                </td>
              </tr>
              {open && <tr><td colSpan={5} style={{ background: 'var(--paper)' }}><TeamLook team={team} taken={sets.filter((x) => x.id !== team.id).map((x) => x.symbol).filter((x): x is string => !!x)} /></td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
      </div>}
      <div className="row wrap" style={{ gap: 10, padding: '12px 16px 16px', alignItems: 'center' }}>
        <button className="ghost" onClick={add} disabled={sets.length >= MAX_CLUE_SETS}>+ Add team</button>
        <span className="small muted">{sets.length >= MAX_CLUE_SETS ? `Up to ${MAX_CLUE_SETS} teams.` : 'Each new team gets a join card of its own.'}</span>
      </div>
    </section>
    <JoinCodesTable />
    {sets.length > 0 && <section className="card flush r16" id="team-grid">
      <div className="col" style={{ padding: '16px 16px 8px', gap: 4 }}>
        <h2 style={{ fontSize: 17 }}>What each team has of its own</h2>
        <span className="small muted">A dash means the team plays the default there. Click a cell to edit that team’s version of the checkpoint.</span>
      </div>
      <div className="scroll-x">
        <table>
          <thead><tr><th>#</th><th>Checkpoint</th>{sets.map((t) => <th key={t.id}><span className="row" style={{ gap: 6 }}><TeamBadge mark={t} size={20} />{t.name || 'Unnamed team'}</span></th>)}</tr></thead>
          <tbody>{hunt.stops.map((st, i) => {
            // A photo or view to recognise with no default: every team needs its own.
            const need = st.type === 'Photo' && f.photo && !st.photo?.target ? 'photo' : st.type === 'Sight' && f.sight && !st.sight?.refs.length ? 'view' : '';
            return <tr key={st.id}>
              <td>{E.stopLabel(hunt, i)}</td>
              <td>{st.name} <span className="small muted">{arrivalShort(st)}</span></td>
              {sets.map((t) => {
                const what = overrideSummary(t.overrides[st.id], { hunt, stopId: st.id, teamId: t.id });
                const missing = need && !(need === 'photo' ? t.overrides[st.id]?.photo?.target : t.overrides[st.id]?.sight?.refs.length);
                return <td key={t.id}><Link to={O.build()} onClick={() => openAt(t.id, st.id)} aria-label={`${t.name}’s version of ${st.name}`} style={{ textDecoration: 'none', color: missing ? 'var(--error)' : what ? 'var(--green-hover)' : 'var(--muted)', fontWeight: what || missing ? 600 : 400 }}>{missing ? `⚠ needs a ${need}` : what || '—'}</Link></td>;
              })}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>}
    {sets.length > 0 && <div className="note small" style={{ lineHeight: 1.5 }}>
      <span><b>What each team prints:</b> <Link to={`${O.build('print')}?tab=downloads`}>Print → Downloads</Link> (pick a team to see its pack). Your puzzles go to teams with <b>Made for</b> on <Link to={O.build('puzzles')}>Puzzles</Link>; the Christmas kit’s files are given to a team on their cards in Downloads.</span>
    </div>}
  </div>;
}

/**
 * A checkpoint's team tab: what one Builder team sees differently here. Blank or unticked uses the
 * default. Reuses the checkpoint's own editors on the team's view of the stop.
 */
function TeamOverrideEditor({ stop, team }: { stop: Stop; team: ClueSet }) {
  const { hunt, set } = useDraft();
  const f = featuresOf(hunt);
  const override = team.overrides[stop.id];
  // Drop an override with nothing left in it, so the checkpoint shows as using the defaults.
  const tidy = (o: ClueSetOverride) => Object.values(o).every((v) => v === undefined || v === '');
  const change = (fn: (o: ClueSetOverride, base: Stop) => void) => set((h) => {
    const s = h.clueSets?.find((x) => x.id === team.id);
    const base = h.stops.find((x) => x.id === stop.id);
    if (!s || !base) return;
    const o = { ...s.overrides[stop.id] };
    fn(o, base);
    if (tidy(o)) delete s.overrides[stop.id]; else s.overrides[stop.id] = o;
    if (Object.values(s.overrides).some((v) => v.answer)) h.features = { ...h.features, answers: true };
  });
  const teamStop: Stop = { ...stop, ...(override?.challenge ? { challenge: override.challenge } : {}), ...(override?.photo ? { photo: override.photo } : {}), ...(override?.sight ? { sight: override.sight } : {}) };
  // Built from the latest draft, as a photo's fingerprint lands after the render that asked for it.
  const editMedia = (key: 'challenge' | 'photo' | 'sight') => (fn: (s: Stop) => void) => change((o, base) => {
    const copy = structuredClone({ ...base, ...(o.challenge ? { challenge: o.challenge } : {}), ...(o.photo ? { photo: o.photo } : {}), ...(o.sight ? { sight: o.sight } : {}) });
    fn(copy);
    (o as Record<string, unknown>)[key] = copy[key] ?? undefined; // removed in the editor: back to the default
  });
  const name = team.name || 'this team';
  const section = (title: string, children: ReactNode) => <div className="col" style={{ gap: 12, borderTop: '1px solid var(--line)', paddingTop: 16 }}><h2 style={{ fontSize: 15, fontWeight: 600 }}>{title}</h2>{children}</div>;
  const arrivalOwn = (stop.type === 'Photo' && f.photo) || (stop.type === 'Sight' && f.sight);
  // The physical puzzle this team plays here shows its answer.
  const puzzle = puzzleFor(hunt, stop.id, team.id);
  return <div className="col" style={{ gap: 18, margin: '-22px -24px -26px', padding: '22px 24px 26px', background: 'var(--tint)', borderRadius: '0 0 16px 16px' }}>
    <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
      <span className="grow" style={{ fontSize: 14 }}>Editing <b>{name}’s version</b> of this checkpoint. Anything left blank or unticked uses the <b>Default</b>. Its name, place, code and placement are shared by every team.</span>
      {override && <button className="mini" style={{ color: 'var(--error)' }} onClick={() => confirm(`Clear ${name}’s version of ${stop.name}? ${name} will see the default here.`) && change((o) => { for (const k of Object.keys(o)) delete (o as Record<string, unknown>)[k]; })}>Clear {name}’s version</button>}
    </div>
    {section('Clue', <Field label={`Clue for ${name} (blank uses the default)`}><textarea className="fld" rows={4} placeholder={stop.clue} value={override?.clue ?? ''} onChange={(e) => change((o) => { o.clue = e.target.value || undefined; })} /></Field>)}
    {arrivalOwn && section('Arrival', <>
      {stop.type === 'Photo' && <>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!override?.photo} onChange={(e) => change((o) => { o.photo = e.target.checked ? { decoys: [], strictness: stop.photo?.strictness ?? 'normal' } : undefined; })} />Different photo to find for {name}</label>
        {override?.photo && <PhotoTab key={`${team.id}:${stop.id}`} stop={teamStop} edit={editMedia('photo')} hunt={hunt} teamId={team.id} />}
      </>}
      {stop.type === 'Sight' && <>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!override?.sight} onChange={(e) => change((o) => { o.sight = e.target.checked ? { refs: [], showGhost: stop.sight?.showGhost ?? true, threshold: stop.sight?.threshold ?? SIGHT_DEFAULTS.threshold, radiusM: stop.sight?.radiusM ?? SIGHT_DEFAULTS.radiusM } : undefined; })} />Different thing to recognise for {name}</label>
        {override?.sight && <SightTab key={`${team.id}:${stop.id}`} stop={teamStop} hunt={hunt} teamId={team.id} />}
      </>}
    </>)}
    {stop.type !== 'Lockbox' && (stop.challenge || f.answers || hunt.puzzles?.length) && section('At the checkpoint', <>
      {!isFinale(hunt, stop) && <CheckpointPuzzles stop={stop} team={team} />}
      {stop.challenge && <>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!override?.challenge} onChange={(e) => change((o) => { o.challenge = e.target.checked ? structuredClone(stop.challenge) : undefined; })} />Different mini-game for {name} (for example its own jigsaw picture)</label>
        {override?.challenge && <ChallengeEditor key={`${team.id}:${stop.id}`} stop={teamStop} edit={editMedia('challenge')} locked />}
      </>}
      {f.answers && <>
        {stop.answer && <div className="small muted">Default question: {stop.answer.prompt} · Default answer: {stop.answer.value}</div>}
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!override?.answer} onChange={(e) => change((o) => {
          o.answer = e.target.checked ? { value: stop.answer?.value ?? '', match: stop.answer?.match ?? 'exact', prompt: stop.answer?.prompt ?? 'What did you find?' } : undefined;
        })} />Different question or answer for {name}</label>
        {override?.answer && <div className="row wrap" style={{ gap: 14 }}>
          <Field label="Question"><input className="fld sm" value={override.answer.prompt} onChange={(e) => change((o) => { o.answer = { ...o.answer!, prompt: e.target.value }; })} /></Field>
          <Field label="Accepted answer"><input className="fld sm" value={override.answer.value} onChange={(e) => change((o) => { o.answer = { ...o.answer!, value: e.target.value }; })} /></Field>
          <Field label="Match"><select className="fld sm" value={override.answer.match} onChange={(e) => change((o) => { o.answer = { ...o.answer!, match: e.target.value as MatchRule }; })}><option value="exact">Exact</option><option value="list">List</option><option value="number">Number</option></select></Field>
        </div>}
        {!stop.answer && override?.answer && <p className="small muted">This checkpoint has no default answer, so only {name} must answer it.</p>}
        {puzzle && !puzzleAnswerOptional(puzzle) && <p className="small muted">{puzzle.name} shows {name} {override?.answer ? 'this' : 'the default'} answer{checkpointWord(hunt, stop.id, team.id) ? ` (${checkpointWord(hunt, stop.id, team.id)})` : ''}: letters only, so keep it one word.</p>}
      </>}
    </>)}
    {f.hints && section('Hints', <>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!override?.hints} onChange={(e) => change((o) => { o.hints = e.target.checked ? ['', '', ''] : undefined; })} />Different hints for {name} (when its question or answer is its own, so a hint doesn’t give away another team’s)</label>
      {override?.hints && [0, 1, 2].map((i) => (
        <div key={i} className="row" style={{ gap: 10 }}>
          <span style={{ width: 56, fontSize: 13, fontWeight: 600, flex: 'none' }}>Hint {i + 1}</span>
          <input className="fld sm grow" aria-label={`${name}’s hint ${i + 1}`} placeholder={stop.hints[i] ? `Blank uses the default: ${stop.hints[i]}` : 'Blank: no hint here'} value={override.hints![i] ?? ''} onChange={(e) => change((o) => { const h = [...(o.hints ?? ['', '', ''])]; h[i] = e.target.value; o.hints = h; })} />
        </div>
      ))}
    </>)}
    <div className="note" style={{ background: '#fff' }}><span><b>{name} sees:</b> {override?.clue || stop.clue || 'No clue yet.'}</span></div>
  </div>;
}

/* ---------------- Stops ---------------- */

function StopsSection() {
  const O = useOrgLinks();
  const { hunt, set } = useDraft();
  const issueLink = useIssueLink();
  const [selId, setSelId] = useState(() => sessionStorage.getItem('cluehunt.build.sel') ?? hunt.stops[2]?.id ?? hunt.stops[0].id);
  const [tabPicked, setTab] = useState<StopTab>(() => {
    // Opened at one of its tabs (Puzzles → its checkpoint, Issues → Open), once.
    const asked = sessionStorage.getItem('cluehunt.build.tab');
    sessionStorage.removeItem('cluehunt.build.tab');
    return asked === 'activity' || asked === 'arrival' || asked === 'place' ? asked : 'clue';
  });
  // Which version of the checkpoint is being edited: the default, or one Builder team's (kept while moving between checkpoints).
  const [teamId, setTeamId] = useState(() => sessionStorage.getItem('cluehunt.build.team') ?? '');
  const teams = hunt.clueSets ?? [];
  const [opened, setOpened] = useState<string[]>([]); // checkpoints switched to "different for each team", before any team has its own
  const pickTeam = (id: string) => {
    setTeamId(id);
    sessionStorage.setItem('cluehunt.build.team', id);
  };
  const wide = useWide();
  const cloud = useCloudStatus();
  const canEdit = !cloud.cloud || cloud.role === 'owner' || cloud.role === 'editor';
  // On a phone: the list (with its quick card) until "Edit all details" opens the full editor.
  const [phoneEditor, setPhoneEditor] = useState(false);
  const [listSel, setListSel] = useState<string | null>(null);
  const idx = Math.max(0, hunt.stops.findIndex((s) => s.id === selId));
  const stop = hunt.stops[idx];
  // Most checkpoints are the same for every team: their team versions show only once one has its own, or when asked for.
  const perTeam = !!stop && (teams.some((t) => t.overrides[stop.id]) || opened.includes(stop.id));
  const team = perTeam ? teams.find((t) => t.id === teamId) : undefined;
  const pick = (id: string) => {
    setSelId(id);
    sessionStorage.setItem('cluehunt.build.sel', id);
  };
  const f = featuresOf(hunt);
  const tab = tabPicked === 'hints' && !f.hints ? 'clue' : tabPicked;
  // The Arrival tab warns when its method still needs something (a photo or view to recognise).
  const arrivalNeeds = (stop.type === 'Photo' && f.photo && !photoCovered(hunt, stop)) || (stop.type === 'Sight' && f.sight && !sightCovered(hunt, stop));
  const activityNeeds = isFinale(hunt, stop) ? false : nothingToDo(stop, f);
  const edit = (fn: (s: Stop) => void) => set((h) => fn(h.stops[idx]));
  const digitNo = hunt.stops.slice(0, idx + 1).filter((s) => s.digit !== undefined).length;
  const out = stop.type === 'Lockbox' ? 'the prize' : stop.digit !== undefined ? `cryptex digit ${stop.digit} (${ordinal(digitNo)} in the combination)` : 'the next clue';

  const move = (d: number) => set((h) => { moveStop(h, idx, idx + d); });
  const remove = () => {
    if (!confirm(`Delete “${stop.name}”?`)) return;
    set((h) => h.stops.splice(idx, 1));
    pick(hunt.stops[Math.max(0, idx - 1)].id);
    setPhoneEditor(false);
  };
  const list = (
    <CheckpointList
      hunt={hunt} wide={wide} canEdit={canEdit}
      selectedId={wide ? stop.id : listSel}
      onSelect={(id) => { if (wide) { if (id) pick(id); } else setListSel(id); }}
      onEditAll={(id) => { pick(id); setTab('clue'); setPhoneEditor(true); window.scrollTo(0, 0); }}
    />
  );
  const goal = (
    <GoalCard hunt={hunt}
      onOpenStop={(id) => { if (wide) pick(id); else setListSel(id); }} />
  );
  if (!wide && !phoneEditor) return <div className="col" style={{ padding: '14px 14px 0', gap: 12 }}>{goal}{list}</div>;

  const issues = huntIssues(hunt);
  const top = issues[0];
  const open = top && issueLink(top.fix, hunt);
  return (
    <>
    {top && (
      <div className="note" style={{ maxWidth: 1224, margin: '16px auto 0', background: '#FBF5E8', color: 'var(--brass-text)' }}>
        <span className="grow">{top.text}{issues.length > 1 ? ` (and ${issues.length - 1} more)` : ''}</span>
        {/* Here, its checkpoint opens in place; anything else, the page that fixes it. */}
        {typeof top.fix !== 'string'
          ? <button className="ghost sm" style={{ fontWeight: 600 }} onClick={() => { const fx = top.fix as { stopId: string; tab: StopTab; teamId?: string }; pick(fx.stopId); pickTeam(fx.teamId ?? ''); setTab(fx.tab); }}>{open.label}</button>
          : <button className="ghost sm" style={{ fontWeight: 600 }} onClick={open.go}>{open.label}</button>}
        <Link to={O.build('issues')} style={{ fontWeight: 600 }}>{issues.length > 1 ? `All ${issues.length} issues` : 'Issues'}</Link>
      </div>
    )}
    {wide && <div style={{ maxWidth: 1224, margin: '16px auto 0' }}>{goal}</div>}
    <div className="row wrap" style={{ gap: wide ? 28 : 12, padding: wide ? '24px 28px' : '14px 10px', maxWidth: 1280, margin: '0 auto', alignItems: 'flex-start' }}>
      {wide ? <div style={{ flex: '1 1 280px', maxWidth: 340 }}>{list}</div> : (
        <button className="ghost" style={{ alignSelf: 'flex-start' }} onClick={() => { setPhoneEditor(false); setListSel(stop.id); }}>← Checkpoints</button>
      )}

      <main className="card r16" style={{ flex: '999 1 560px', minWidth: 0, padding: 0, gap: 0 }}>
        <div className="col" style={{ padding: '22px 24px 0', gap: 6 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <h1 className="display" style={{ fontSize: 26 }}>{stop.name}</h1>
            <span className="tag green" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 12 }} title="How players prove they’re here → what they do there">{arrivalShort(stop)} → {activityShort(stop, f)}</span>
            <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 600, color: 'var(--brass-text)' }}>Gives {out}</span>
          </div>
          <div className="spread wrap">
            <BasicsStrip stop={stop} hunt={hunt} edit={(fn) => set((h) => fn(h.stops[idx]))} />
            <span className="row">
              <button className="mini" onClick={() => move(-1)} disabled={idx === 0 || stop.type === 'Lockbox'} aria-label="Move up">↑</button>
              <button className="mini" onClick={() => move(1)} disabled={idx >= hunt.stops.length - 2} aria-label="Move down">↓</button>
              <button className="mini" onClick={remove} disabled={stop.type === 'Lockbox'} style={{ color: 'var(--error)' }}>Delete</button>
            </span>
          </div>
        </div>
        <div style={{ padding: '10px 24px 0' }}><SpotSummary stop={stop} onPlace={() => setTab('place')} /></div>
        {teams.length > 0 && !perTeam && <div className="row wrap" style={{ padding: '14px 24px 0', gap: 10, alignItems: 'center' }}>
          <span className="small muted">Same for every team.</span>
          <button className="mini" onClick={() => setOpened((o) => [...o, stop.id])} title="Give some Builder teams their own clue, answer, puzzle or picture here">Different for each team…</button>
        </div>}
        {teams.length > 0 && perTeam && <div role="tablist" aria-label="Whose version of this checkpoint" className="row wrap" style={{ padding: '14px 24px 0', gap: 6, alignItems: 'center' }}>
          <span className="small muted" style={{ marginRight: 4 }}>Version:</span>
          {[{ id: '', name: 'Default', what: '' }, ...teams.map((t) => ({ id: t.id, name: t.name || 'Unnamed team', what: overrideSummary(t.overrides[stop.id], { hunt, stopId: stop.id, teamId: t.id }) }))].map((v) => (
            <button key={v.id || 'default'} role="tab" aria-selected={team?.id === v.id || (!team && !v.id)} className={(team?.id ?? '') === v.id ? 'primary-sm' : 'ghost'} style={{ padding: '6px 12px' }} title={v.what ? `Own ${v.what}` : v.id ? 'Uses the default' : 'What every team sees unless its own version changes it'} onClick={() => pickTeam(v.id)}>
              {v.name}{v.what && <span style={{ fontWeight: 400, opacity: 0.85, marginLeft: 6 }}>· own {v.what}</span>}
            </button>
          ))}
          <button className="mini" style={{ marginLeft: 'auto' }} title="Every team sees the default here" onClick={() => {
            const own = teams.filter((t) => t.overrides[stop.id]);
            const their = (n: string) => (n.endsWith('s') ? `${n}’` : `${n}’s`);
            const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
            if (own.length && !confirm(`Make ${stop.name} the same for every team? This clears ${and(own.map((t) => `${their(t.name || 'Unnamed team')} own ${and((overrideSummary(t.overrides[stop.id]) || 'version').split(', '))}`))} here.`)) return;
            if (own.length) set((h) => { for (const t of h.clueSets ?? []) delete t.overrides[stop.id]; });
            setOpened((o) => o.filter((x) => x !== stop.id));
            pickTeam('');
          }}>Same for every team</button>
        </div>}
        {team ? <div className="col" style={{ padding: '22px 24px 26px', gap: 18 }}><TeamOverrideEditor stop={stop} team={team} /></div> : <>
        <div role="tablist" aria-label="Checkpoint settings" className="tabs" style={{ padding: '16px 24px 0', borderBottom: '1px solid var(--line)', gap: '4px 24px' }}>
          {([['clue', 'Clue'], ['arrival', arrivalNeeds ? 'Arrival ⚠' : 'Arrival'], ['activity', activityNeeds ? 'At the checkpoint ⚠' : 'At the checkpoint'], ...(f.hints ? [['hints', 'Hints'] as const] : []), ['place', 'Placement']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <div className="col" style={{ padding: '22px 24px 26px', gap: 18 }}>
          {tab === 'clue' && <ClueTab stop={stop} edit={edit} />}
          {tab === 'arrival' && <ArrivalTab stop={stop} edit={edit} hunt={hunt} changeType={(type) => set((h) => {
            h.features = featuresForStopType(featuresOf(h), type);
            const s = h.stops[idx];
            s.type = type;
            if (type === 'Clue') s.answer ??= { value: '', match: 'exact', prompt: 'What did you find?' };
          })} />}
          {tab === 'activity' && <ActivityTab stop={stop} hunt={hunt} edit={(fn) => set((h) => {
            const s = h.stops[idx];
            fn(s);
            // No arrival check: a mini-game makes it a Mini-game checkpoint, none a Clue one (answered from the clue).
            if (s.type === 'Clue' && s.challenge) { s.type = 'Mini-game'; h.features = featuresForStopType(featuresOf(h), 'Mini-game'); }
            if (s.type === 'Mini-game' && !s.challenge) s.type = 'Clue';
          })} />}
          {tab === 'hints' && f.hints && <HintsTab stop={stop} edit={edit} hunt={hunt} />}
          {tab === 'place' && <PlaceTab stop={stop} edit={edit} hunt={hunt} />}
        </div>
        </>}
      </main>
    </div>
    </>
  );
}

type Edit = (fn: (s: Stop) => void) => void;

/** What a team has of its own at a checkpoint: "clue, puzzle". */
function overrideSummary(o: ClueSetOverride | undefined, _own?: { hunt: Hunt; stopId: string; teamId: string }): string {
  return [o?.clue && 'clue', o?.puzzleId && 'puzzle', o?.answer && 'answer', o?.hints?.some((h) => h.trim()) && 'hints', o?.cardText && 'card', o?.challenge && 'mini-game', o?.photo && 'photo', o?.sight && 'sight'].filter(Boolean).join(', ');
}

function Field({ label, children, flex }: { label: string; children: ReactNode; flex?: string }) {
  return <label className="lbl" style={flex ? { flex } : undefined}>{label}{children}</label>;
}

/** When players see a checkpoint's instruction, so organisers write it for that moment. */
function instructionWhen(stop: Stop): string {
  if (stop.type === 'Lockbox') return stop.lock ? `Shown above the button to their ${stop.opensWith === 'word' ? 'letters' : 'digits'} for the ${lockType(stop.lock).name}.` : 'Shown above the Open the cryptex button.';
  const before = stop.type === 'Live staff' ? 'Shown with the clue, so say how to get the password, and again ' : stop.type === 'Hidden cache' ? 'Shown with the clue, so say how to get at the code, and again ' : 'Shown ';
  return stop.answer || stop.challenge
    ? `${before}once they’ve found it${stop.challenge ? ' and solved the puzzle' : ''}${stop.answer ? ', above the answer box' : ''}.`
    : `${before}on the Found message: finding this checkpoint solves it.`;
}

type StopTab = 'clue' | 'arrival' | 'activity' | 'hints' | 'place';

const isFinale = (hunt: Hunt, stop: Stop) => hunt.stops[E.finaleIndex(hunt)]?.id === stop.id;
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** How players prove they're at the checkpoint. "none": nothing to check, it's done on the phone (Clue and Mini-game types). */
type Arrival = Exclude<StopType, 'Clue' | 'Mini-game' | 'Lockbox'> | 'none';
const ARRIVALS: { value: Arrival; label: string; about: string }[] = [
  { value: 'QR', label: 'Scan a QR code', about: 'A printed QR card at the spot.' },
  { value: 'NFC', label: 'Tap an NFC tag', about: 'A tag hidden in the decor; phones tap it.' },
  { value: 'QR + NFC', label: 'QR code or NFC tag', about: 'Either works: a QR plaque with a tag behind it.' },
  { value: 'Live staff', label: 'Password from staff', about: 'A briefed person gives a password; players type it.' },
  { value: 'Hidden cache', label: 'Code in a hidden cache', about: 'A container with a code (or QR card) inside.' },
  { value: 'Photo', label: 'Find a photo', about: 'Point the camera at the right picture among decoys.' },
  { value: 'Sight', label: 'Recognise a real thing', about: 'Point the camera at a sculpture, building, tree or sign.' },
  { value: 'none', label: 'No check', about: 'Nothing at the spot: it’s all done on the phone, from the clue.' },
];
const arrivalOf = (stop: Stop): Arrival | 'finale' => (stop.type === 'Lockbox' ? 'finale' : stop.type === 'Clue' || stop.type === 'Mini-game' ? 'none' : stop.type);
function arrivalShort(stop: Stop): string {
  const a = arrivalOf(stop);
  return a === 'finale' ? 'Finale' : a === 'none' ? 'No check' : { QR: 'QR scan', NFC: 'NFC tap', 'QR + NFC': 'QR or NFC', 'Live staff': 'Staff password', 'Hidden cache': 'Hidden cache', Photo: 'Photo', Sight: 'Sight' }[a];
}
function activityShort(stop: Stop, f: Features): string {
  if (stop.type === 'Lockbox') return stop.lock ? `Open the real ${lockType(stop.lock).name}` : 'Open the cryptex';
  const parts = [stop.challenge && f.challenges[stop.challenge.kind] && stop.challenge.title, f.answers && stop.answer && 'Answer'].filter(Boolean);
  return parts.length ? parts.join(' + ') : 'Next clue';
}
/** With no arrival check, players need something to do: a question or a mini-game. */
const nothingToDo = (stop: Stop, f: Features) => arrivalOf(stop) === 'none' && !(f.answers && stop.answer) && !stop.challenge;

/** Name, place, area, minutes and phase: one line that opens to edit. Shared by every team's version. */
function BasicsStrip({ stop, hunt, edit }: { stop: Stop; hunt: Hunt; edit: Edit }) {
  const [open, setOpen] = useState(false);
  const f = featuresOf(hunt);
  const phase = hunt.phases?.find((p) => p.id === stop.phaseId);
  if (!open) return (
    <span className="row wrap" style={{ gap: 8, fontSize: 14 }}>
      <span className="muted">{[stop.location || 'No place name', stop.zone && `Area: ${stop.zone}`, `~${stop.estMin} min`, f.phases && (phase ? `Phase: ${phase.name}` : 'Always active')].filter(Boolean).join(' · ')}</span>
      <button className="mini" onClick={() => setOpen(true)}>Edit details</button>
    </span>
  );
  return (
    <div className="col" style={{ gap: 12, flex: '1 1 100%', padding: 14, borderRadius: 12, background: 'var(--paper)' }}>
      <div className="row wrap" style={{ gap: 16 }}>
        <Field label="Checkpoint name"><input className="fld sm" value={stop.name} onChange={(e) => edit((s) => { s.name = e.target.value; })} /></Field>
        <Field label="Place name (players see it once they’re there)"><input className="fld sm" value={stop.location} onChange={(e) => edit((s) => { s.location = e.target.value; })} /></Field>
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        <Field label="Area (groups the list and setup routes)">
          <input className="fld sm" list="hunt-zones" value={stop.zone} placeholder="e.g. Ground floor" onChange={(e) => edit((s) => { s.zone = e.target.value.slice(0, 60); })} />
          <datalist id="hunt-zones">{[...new Set(hunt.stops.map((s) => s.zone).filter(Boolean))].map((z) => <option key={z} value={z} />)}</datalist>
        </Field>
        <Field label="Estimated minutes" flex="0 1 160px"><input className="fld sm" type="number" min={1} value={stop.estMin} onChange={(e) => edit((s) => { s.estMin = +e.target.value; })} /></Field>
        {f.phases && <Field label="Phase (when it’s open)">
          <select className="fld sm" value={stop.phaseId ?? ''} onChange={(e) => edit((s) => { s.phaseId = e.target.value || undefined; })}>
            <option value="">No phase: always active</option>
            {(hunt.phases ?? []).map((p) => <option key={p.id} value={p.id}>{p.name} · {E.describeSchedule(p)}</option>)}
          </select>
        </Field>}
      </div>
      <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(false)}>Done</button>
    </div>
  );
}

/** Getting there: the clue that leads players to this checkpoint. */
function ClueTab({ stop, edit }: { stop: Stop; edit: Edit }) {
  return (
    <>
      <span className="small muted">The clue that leads players here. How they prove they’ve arrived is on <b>Arrival</b>; what they do there is on <b>At the checkpoint</b>.</span>
      <Field label="Clue shown to players"><textarea className="fld" rows={5} value={stop.clue} onChange={(e) => edit((s) => { s.clue = e.target.value; })} /></Field>
      <div className="row wrap" style={{ gap: 8, fontSize: 13 }}>
        <span style={{ padding: '7px 12px', borderRadius: 999, background: 'var(--sand)' }}>{stop.type === 'Lockbox' ? 'Cryptex combination: digits in checkpoint order' : 'Clue card'}</span>
        <button onClick={() => alert('Media upload goes to the file store (compressed to ~100–200 KB). Not wired in this model.')} style={{ padding: '7px 12px', borderRadius: 999, border: '1px dashed #BDB6A6', background: 'transparent', fontSize: 13, color: 'var(--body)' }}>+ Add photo, video or audio</button>
      </div>
      {stop.notes.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <div className="spread"><b style={{ fontSize: 13 }}>Playtest notes</b><button className="mini" onClick={() => edit((s) => { s.notes = []; })}>Clear</button></div>
          {stop.notes.map((n, i) => <div key={i} className="note" style={{ background: 'var(--error-bg)', color: 'var(--error)' }}>{n}</div>)}
        </div>
      )}
    </>
  );
}

/** Arriving: how players prove they're at the checkpoint, and what that needs (a code to print, a photo, a view). */
function ArrivalTab({ stop, edit, hunt, changeType }: { stop: Stop; edit: Edit; hunt: Hunt; changeType: (type: StopType) => void }) {
  const a = arrivalOf(stop);
  if (a === 'finale') return <TriggerTab stop={stop} />;
  const choose = (v: Arrival) => changeType(v === 'none' ? (stop.challenge ? 'Mini-game' : 'Clue') : v);
  return (
    <>
      <div className="col" style={{ gap: 8 }}>
        <span className="lbl">How players prove they’re here</span>
        <div role="radiogroup" aria-label="How players prove they’re here" className="row wrap" style={{ gap: 8 }}>
          {ARRIVALS.map((x) => (
            <button key={x.value} role="radio" aria-checked={a === x.value} className={`chip ${a === x.value ? 'on' : ''}`} title={x.about} onClick={() => a !== x.value && choose(x.value)}>{x.label}</button>
          ))}
        </div>
        <span className="small muted">{ARRIVALS.find((x) => x.value === a)?.about} Choosing one also turns on its feature for this hunt.</span>
      </div>
      {(a === 'Live staff' || a === 'Hidden cache') && (
        <Field label={a === 'Live staff' ? 'Password the staff member gives' : 'Code inside the cache'}>
          <input className="fld sm" value={stop.code} style={{ letterSpacing: '.06em', maxWidth: 320 }} onChange={(e) => edit((s) => { s.code = e.target.value.toUpperCase(); })} />
          <span className="small muted">Players type this on their clue screen. Say how to get it in the clue.</span>
        </Field>
      )}
      {a === 'Photo' && <>
        {!stop.photo?.target && photoCovered(hunt, stop) && <div className="note"><span>Every team has its own photo here (its version), so a default isn’t needed. Add one only for teams you add later.</span></div>}
        <PhotoTab stop={stop} edit={edit} hunt={hunt} />
      </>}
      {a === 'Sight' && <>
        {!stop.sight?.refs.length && sightCovered(hunt, stop) && <div className="note"><span>Every team has its own view to recognise here (its version), so a default isn’t needed. Add one only for teams you add later.</span></div>}
        <SightTab stop={stop} hunt={hunt} />
      </>}
      {a === 'none'
        ? <div className="note"><span>Nothing to place or scan: players do this checkpoint on their phone, from the clue. Give them a question or a mini-game on <b>At the checkpoint</b>. Its code <b style={{ letterSpacing: '.06em' }}>{stop.code}</b> still works as a Games Master fallback.</span></div>
        : <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
            {a === 'Sight' || a === 'Photo' ? <h2 style={{ fontSize: 15, fontWeight: 600 }}>Backup code</h2> : null}
            <TriggerTab stop={stop} />
          </div>}
    </>
  );
}

/** A checkpoint's part in the mystery word: the letter it gives, or that it asks for the word. */
function MysteryWordHere({ stop, hunt, edit }: { stop: Stop; hunt: Hunt; edit: Edit }) {
  const O = useOrgLinks();
  const name = mysteryTitle(hunt);
  const asks = hunt.mysteryWord?.stopId === stop.id;
  const can = letterStops(hunt).some((s) => s.id === stop.id);
  if (!asks && !can && !stop.letter) return null;
  return <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
    {asks ? <span className="small"><b>{name}:</b> players unscramble their letters here, so its answer is the word. Change the word and letters on the <Link to={O.build('goal')}>Goal</Link> tab.</span> : <>
      <Field label={`${name}: letter this checkpoint gives`}>
        <input className="fld sm" maxLength={1} placeholder="None" value={stop.letter ?? ''} style={{ maxWidth: 120, textTransform: 'uppercase' }} onChange={(e) => edit((s) => { const v = mysteryLetters(e.target.value).slice(-1); if (v) s.letter = v; else delete s.letter; })} />
      </Field>
      <span className="small muted">{!can ? 'This checkpoint comes after the word is asked for, so its letter can’t be used: clear it.' : stop.letter ? `Players get ${stop.letter} here.` : 'Blank: no letter here.'} All the letters are on the <Link to={O.build('goal')}>Goal</Link> tab.</span>
    </>}
  </div>;
}

/** Whether the crew pack prints stickers for this checkpoint: on by default where there's a puzzle. */
function StickersHere({ stop, hunt }: { stop: Stop; hunt: Hunt }) {
  const O = useOrgLinks();
  const on = stickersOn(hunt, stop);
  const puzzle = puzzlesAt(hunt, stop.id).length > 0;
  const change = (next: boolean) => {
    const h = structuredClone(getDB().draft);
    setStickers(h, stop.id, next);
    saveDraft(h);
  };
  return (
    <div className="col" style={{ gap: 6 }}>
      <label className="row" style={{ fontSize: 14, fontWeight: 600 }}>
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
        Print stickers for this checkpoint
      </label>
      <span className="small muted">{puzzle
        ? 'One for each puzzle each team gets here, to put on its packed puzzle. On by default where there’s a puzzle.'
        : 'One for each team with its name and this checkpoint, for a bag, envelope or prop.'} Print them from <Link to={`${O.build('print')}?pack=crew`}>Print → Crew pack → Checkpoint stickers</Link>.</span>
    </div>
  );
}

/** Once there: the instruction, a mini-game, a question to answer, and the cryptex digit it gives. */
function ActivityTab({ stop, hunt, edit }: { stop: Stop; hunt: Hunt; edit: Edit }) {
  const O = useOrgLinks();
  const f = featuresOf(hunt);
  const finale = isFinale(hunt, stop);
  const digitNo = hunt.stops.slice(0, hunt.stops.findIndex((s) => s.id === stop.id) + 1).filter((s) => s.digit !== undefined).length;
  return (
    <>
      <span className="small muted">What players do once they’re here{arrivalOf(stop) === 'none' ? ' (from the clue: there’s no arrival check)' : ''}, and what it gives them.</span>
      {nothingToDo(stop, f) && <div className="err">With no arrival check, players need something to do here: ask a question or add a mini-game.</div>}
      {!finale && <CheckpointPuzzles stop={stop} />}
      <StickersHere stop={stop} hunt={hunt} />
      <Field label="Instruction for players (optional)">
        <input className="fld sm" value={stop.instruction ?? ''} placeholder="e.g. Shine your UV torch on the card" onChange={(e) => edit((s) => { s.instruction = e.target.value || undefined; })} />
        <span className="small muted">{instructionWhen(stop)}</span>
      </Field>
      {finale ? (
        <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600 }}>The goal</h2>
          <span className="small" style={{ lineHeight: 1.5 }}>{goalSummary(hunt).join(' ')}</span>
          <Link className="mini" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} to={O.build('goal')}>Change the lock and what opens it on the Goal tab</Link>
          {stop.challenge && <>
            <span className="small muted">The finale goes straight to the cryptex, so the {stop.challenge.title} set here is ignored.</span>
            <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => edit((s) => { s.challenge = undefined; })}>Remove the mini-game</button>
          </>}
        </div>
      ) : <>
        <div className="col" style={{ gap: 6 }}>
          <label className="row" style={{ fontSize: 14, fontWeight: 600 }}>
            <input type="checkbox" checked={!!stop.gmCheck} onChange={(e) => edit((s) => { s.gmCheck = e.target.checked || undefined; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
            The Games Master checks before the team moves on
          </label>
          <span className="small muted">{stop.gmCheck
            ? 'Once the team solves it, their phones wait. The Games Master sees “Waiting for you” and can Approve (the points and the next clue follow) or Send back (they finish it and solve it again). Use it where a team could guess the answer without doing the puzzle.'
            : 'For a puzzle that has to be finished properly, not guessed: the team shows the Games Master before getting the next clue.'}</span>
        </div>
        {(challengeKinds(f).length > 0 || stop.challenge) && <ChallengeEditor stop={stop} edit={edit} />}
        {f.answers && <div className="col" style={{ gap: 14, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
          <label className="row" style={{ fontSize: 14, fontWeight: 600 }}>
            <input type="checkbox" checked={!!stop.answer} onChange={(e) => edit((s) => { s.answer = e.target.checked ? { value: '', match: 'exact', prompt: 'What did you find?' } : undefined; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
            Players answer a question{stop.challenge ? ' after the mini-game' : ''}
          </label>
          {stop.answer && <>
            <Field label="Question"><input className="fld sm" value={stop.answer.prompt} onChange={(e) => edit((s) => { s.answer!.prompt = e.target.value; })} /></Field>
            <div className="row wrap" style={{ gap: 16 }}>
              <Field label={puzzleFor(hunt, stop.id, '') && !puzzleAnswerOptional(puzzleFor(hunt, stop.id, '')!) ? `Correct answer (${puzzleFor(hunt, stop.id, '')!.name} shows it)` : 'Correct answer'}><input className="fld sm" value={stop.answer.value} onChange={(e) => edit((s) => { s.answer!.value = e.target.value; })} /></Field>
              <Field label="How to match it">
                <select className="fld sm" value={stop.answer.match} onChange={(e) => edit((s) => { s.answer!.match = e.target.value as MatchRule; })}>
                  <option value="exact">Exact, ignore capitals</option>
                  <option value="list">Any from a list (comma-separated)</option>
                  <option value="number">Number only</option>
                </select>
              </Field>
            </div>
          </>}
        </div>}
        {f.cryptex && (!E.finaleOpensWithWord(hunt) || stop.digit !== undefined) && <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
          <Field label="Cryptex digit this checkpoint gives">
            <input className="fld sm" inputMode="numeric" maxLength={1} placeholder="None" value={stop.digit ?? ''} onChange={(e) => edit((s) => { const v = e.target.value.replace(/\D/g, ''); s.digit = v === '' ? undefined : +v; })} style={{ maxWidth: 120 }} />
          </Field>
          <span className="small muted">{stop.digit !== undefined ? `Players get ${stop.digit} here: the ${ordinal(digitNo)} digit of the combination (digits go in checkpoint order).` : 'Blank: no digit here.'}</span>
        </div>}
        {hunt.mysteryWord && <MysteryWordHere stop={stop} hunt={hunt} edit={edit} />}
      </>}
    </>
  );
}

function TriggerTab({ stop }: { stop: Stop }) {
  const [color, setColor] = useState<string>(QR_COLORS[0][1]);
  const [mono, setMono] = useState(true);
  const [writeQr, setWriteQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nfcMsg, setNfcMsg] = useState('');
  const game = useOpenGame();
  const url = tagUrl(game.slug, stop.code);
  const canWebNfc = 'NDEFReader' in window;
  const draft = useDB().draft;
  const f = featuresOf(draft);
  const finale = isFinale(draft, stop);
  // Nothing to scan: a mini-game is played from the clue, a staff password is typed, the finale opens from its clue.
  const mini = stop.type === 'Mini-game';
  const staff = stop.type === 'Live staff';
  const cache = stop.type === 'Hidden cache';
  const noTag = mini || staff || finale;

  const writeNfc = async () => {
    try {
      // @ts-expect-error Web NFC is Android Chrome only
      await new window.NDEFReader().write({ records: [{ recordType: 'url', data: url }] });
      setNfcMsg('Written. Tap the tag to test it.');
    } catch (e) {
      setNfcMsg(e instanceof Error ? e.message : 'Write failed.');
    }
  };

  return (
    <div className="row wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
      {staff && <div className="col" style={{ flex: '1 1 100%', gap: 8 }}><h2 style={{ fontSize: 15, fontWeight: 600 }}>Password</h2><span className="small muted" style={{ lineHeight: 1.45 }}>Brief the staff member with the password <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{stop.code}</b>. Players type it on their clue screen. There’s no QR code or tag to print. Change the password above.</span></div>}
      {finale && <div className="col" style={{ flex: '1 1 100%', gap: 8 }}><h2 style={{ fontSize: 15, fontWeight: 600 }}>Finale</h2><span className="small muted" style={{ lineHeight: 1.45 }}>Players open the lock from the final clue, once they’ve finished the other checkpoints: there’s nothing to scan and no tag to print. Its code <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{stop.code}</b> still works as a Games Master fallback.</span></div>}
      {f.qr && !noTag && (
      <div className="col" style={{ flex: '1 1 280px', gap: 14 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>{cache ? 'Card for inside the cache' : 'QR code'}</h2>
        {cache && <span className="small muted" style={{ lineHeight: 1.45 }}>Players type the code on their clue screen, or scan the QR on this card. Either works.</span>}
        <div className="row" style={{ gap: 16 }}>
          <Qr text={url} color={color} monogram={mono ? 'S' : ''} label={`QR for ${stop.code}`} />
          <div className="col" style={{ gap: 10 }}>
            <div className="row" style={{ gap: 6 }}>
              {QR_COLORS.map(([name, c]) => (
                <button key={c} aria-label={name} aria-pressed={color === c} onClick={() => setColor(c)} style={{ width: 28, height: 28, borderRadius: 14, background: c, border: color === c ? '2px solid var(--ink)' : '1px solid var(--border)', outline: color === c ? '2px solid #fff' : 'none', outlineOffset: -4 }} />
              ))}
            </div>
            <label className="row small muted"><input type="checkbox" checked={mono} onChange={(e) => setMono(e.target.checked)} />Monogram in centre · 4 cm</label>
            <span className="small muted">Prints with the code <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{stop.code}</b> beside it</span>
          </div>
        </div>
        <button className="ghost" style={{ alignSelf: 'flex-start' }} onClick={() => downloadText(`${stop.code}.svg`, printSheet(stop, url, color, mono))}>Download print file</button>
      </div>
      )}
      {f.nfc && !noTag && !cache && (
      <div className="col" style={{ flex: '1 1 280px', gap: 14 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>NFC tag {stop.type.includes('NFC') ? '' : <span className="muted" style={{ fontWeight: 400 }}>(backup)</span>}</h2>
        <label className="lbl">Tag link<input className="fld sm" readOnly value={url} onFocus={(e) => e.target.select()} /></label>
        <div className="row wrap">
          <button className="ghost" onClick={async () => { await navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy link'}</button>
          <button className="ghost" onClick={() => setWriteQr(!writeQr)}>{writeQr ? 'Hide write QR' : 'Show write QR'}</button>
          {canWebNfc && <button className="ghost" onClick={writeNfc}>Write tag now</button>}
          <a className="ghost" href={url} target="_blank" rel="noreferrer">Test link</a>
        </div>
        {writeQr && <div className="row"><Qr text={url} color="#1F2A24" size={140} label="Scan with your phone to open the link in NFC Tools" /><span className="small muted" style={{ lineHeight: 1.45 }}>Scan this on the phone that has NFC Tools, then “Write → Add a record → URL”.</span></div>}
        {nfcMsg && <span className="small">{nfcMsg}</span>}
        <span className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>Write it with a free app such as NFC Tools. Use NTAG213; on-metal tags for metal surfaces.</span>
      </div>
      )}
      {!f.qr && !f.nfc && !noTag && <div className="col" style={{ flex: '1 1 100%', gap: 8 }}><h2 style={{ fontSize: 15, fontWeight: 600 }}>Code</h2><span className="small muted">Players type <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{stop.code}</b> on the Scan screen, or open <b style={{ color: 'var(--ink)' }}>{url}</b>. Change the code in Placement.</span></div>}
    </div>
  );
}

/** What the QR / NFC link opens: straight to the clue, or a challenge to solve first. */
function ChallengeEditor({ stop, edit, locked }: { stop: Stop; edit: Edit; locked?: boolean }) {
  const O = useOrgLinks();
  const c = stop.challenge;
  const f = featuresOf(useDB().draft);
  const url = tagUrl(useOpenGame().slug, stop.code);
  const [preview, setPreview] = useState(0);
  const [solved, setSolved] = useState(false);
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(+v || lo)));
  return (
    <div className="col" style={{ flex: '1 1 100%', gap: 14, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
      <div className="spread"><h2 style={{ fontSize: 15, fontWeight: 600 }}>Mini-game</h2><Link to={O.build('minigames')} className="small">Try every mini-game</Link></div>
      <span className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>{stop.type === 'Mini-game' || stop.type === 'Clue' ? 'Players open it from their clue. Solving it completes the checkpoint' + (stop.answer ? ', then they answer.' : '.') : <>Once they’ve arrived, the checkpoint’s link (<b style={{ color: 'var(--ink)' }}>{url}</b>) opens this game: they solve it before the checkpoint counts{stop.answer ? ' and they can answer' : ''}.</>}</span>
      <div className="row wrap" style={{ gap: 8 }}>
        {!locked && <button className={`chip ${!c ? 'on' : ''}`} aria-pressed={!c} onClick={() => edit((s) => { s.challenge = undefined; })}>No mini-game</button>}
        {CHALLENGE_KINDS.filter((k) => challengeKinds(f).includes(k.kind as ChallengeKind) || c?.kind === k.kind).map((k) => (
          <button key={k.kind} className={`chip ${c?.kind === k.kind ? 'on' : ''}`} aria-pressed={c?.kind === k.kind} title={k.blurb} onClick={() => { setSolved(false); edit((s) => { s.challenge = defaultChallenge(k.kind as ChallengeKind); }); }}>{k.name}</button>
        ))}
      </div>
      {c && (
        <div className="row wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
          <div className="col" style={{ flex: '1 1 280px', gap: 12 }}>
            <span className="small muted">{CHALLENGE_KINDS.find((k) => k.kind === c.kind)?.blurb}</span>
            <Field label="Title"><input className="fld sm" value={c.title} onChange={(e) => edit((s) => { s.challenge!.title = e.target.value; })} /></Field>
            <Field label="Instructions shown to players"><textarea className="fld" rows={2} value={c.prompt} onChange={(e) => edit((s) => { s.challenge!.prompt = e.target.value; })} /></Field>
            {c.kind === 'button' && <Field label="Hold for (seconds)"><input className="fld sm" type="number" min={1} max={15} value={c.holdSec ?? 3} onChange={(e) => edit((s) => { s.challenge!.holdSec = num(e.target.value, 1, 15); })} /></Field>}
            {c.kind === 'switches' && <Field label="Number of switches (3–8)"><input className="fld sm" type="number" min={3} max={8} value={c.size ?? 5} onChange={(e) => edit((s) => { s.challenge!.size = num(e.target.value, 3, 8); })} /></Field>}
            {c.kind === 'jigsaw' && (
              <>
                <Field label="Grid (2–5 tiles a side)"><input className="fld sm" type="number" min={2} max={5} value={c.size ?? 3} onChange={(e) => edit((s) => { s.challenge!.size = num(e.target.value, 2, 5); })} /></Field>
                <PictureField flex="1 1 260px" label="Picture (blank for a generated one)" value={c.image} maxSide={1200} onChange={(url) => edit((s) => { s.challenge!.image = url; })} />
              </>
            )}
            {c.kind === 'sequence' && <Field label="Rounds (2–8)"><input className="fld sm" type="number" min={2} max={8} value={c.rounds ?? 4} onChange={(e) => edit((s) => { s.challenge!.rounds = num(e.target.value, 2, 8); })} /></Field>}
            {c.kind === 'marble' && (
              <>
                <Field label="Board size (4–7 a side)"><input className="fld sm" type="number" min={4} max={7} value={c.size ?? 5} onChange={(e) => edit((s) => { s.challenge!.size = num(e.target.value, 4, 7); })} /></Field>
                <Field label={`Ball speed — ${marbleSpeedLabel(c)}`}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="small muted">Slow</span>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={marbleSpeed(c)}
                      aria-label="Ball speed"
                      onChange={(e) => edit((s) => { s.challenge!.rollSpeed = num(e.target.value, 1, 5); })}
                      style={{ flex: 1, minWidth: 90, accentColor: 'var(--green)' }}
                    />
                    <span className="small muted">Fast</span>
                  </div>
                </Field>
                <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={c.allowTilt !== false} onChange={(e) => edit((s) => { s.challenge!.allowTilt = e.target.checked; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
                  Offer tilt controls when the phone supports them
                </label>
              </>
            )}
            <CipherDialFields c={c} seedKey={stop.code} edit={(fn) => edit((s) => fn(s.challenge!))} />
            <span className="small muted" style={{ lineHeight: 1.45 }}>The puzzle is generated from the code {stop.code}, so every team gets the same one. The server checks the player’s moves, so it can’t be skipped.</span>
          </div>
          <div className="col" style={{ flex: '0 1 320px', gap: 8, background: 'var(--paper)', borderRadius: 14, padding: 14 }}>
            <div className="spread"><b style={{ fontSize: 13 }}>Try it</b><button className="mini" onClick={() => { setPreview((p) => p + 1); setSolved(false); }}>Reset</button></div>
            <ChallengeWidget key={`${preview}:${JSON.stringify(c)}`} challenge={c} seedKey={stop.code} title={stop.name} onDone={() => setSolved(true)} />
            {solved && <span className="ok">Solved: this is where the checkpoint would proceed.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function printSheet(stop: Stop, url: string, color: string, mono: boolean) {
  const qr = qrSvg(url, color, mono ? 'S' : '', 151); // ~4 cm at 96 dpi
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="220" viewBox="0 0 200 220"><rect width="200" height="220" fill="#fff"/><g transform="translate(24 16)">${qr.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g><text x="100" y="196" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" font-weight="600" letter-spacing="1.5" fill="#1F2A24">${stop.code}</text></svg>`;
}

function HintsTab({ stop, edit, hunt }: { stop: Stop; edit: Edit; hunt: Hunt }) {
  const O = useOrgLinks();
  return (
    <div className="col" style={{ gap: 12 }}>
      {stop.hints.map((h, i) => (
        <div key={i} className="row" style={{ gap: 10 }}>
          <span style={{ width: 56, fontSize: 13, fontWeight: 600, flex: 'none' }}>Hint {i + 1}</span>
          <input className="fld sm grow" value={h} onChange={(e) => edit((s) => { s.hints[i] = e.target.value; })} />
          <span className="muted" style={{ width: 56, fontSize: 13, flex: 'none' }}>{hunt.scoring.hintCosts[i] ? `−${hunt.scoring.hintCosts[i]} pts` : 'Free'}</span>
        </div>
      ))}
      <span className="muted" style={{ fontSize: 13 }}>Point costs and cooldowns are set once for the whole hunt in <Link to={O.build('scoring')}>Settings → Scoring &amp; hints</Link>.</span>
    </div>
  );
}

/**
 * "Set on my phone": a QR code for this checkpoint's route walk page. Scan it, walk to the spot, set the
 * location there; this page checks the server every few seconds while the code is showing, so it
 * appears here when the phone saves it.
 */
function PhoneLocate({ stop }: { stop: Stop }) {
  const O = useOrgLinks();
  const game = useOpenGame();
  const [open, setOpen] = useState(false);
  const g = E.stopGps(stop);
  const mark = `${g?.lat},${g?.lng},${g?.at}`;
  const [shownFor, setShownFor] = useState(mark);
  const [got, setGot] = useState('');
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void syncCloud(game.id), 3000);
    return () => clearInterval(t);
  }, [open, game.id]);
  // The phone saved it: say so, and put the code away.
  if (open && mark !== shownFor && g && g.by === 'walk') {
    setShownFor(mark);
    setOpen(false);
    setGot(`Saved from your phone${g.acc !== undefined ? `: ±${Math.round(g.acc)} m` : ''}.`);
  }
  const url = `${location.origin}${O.build('walk')}?stop=${encodeURIComponent(stop.id)}`;
  if (!open) {
    return (
      <div className="col" style={{ gap: 4 }}>
        <button type="button" className="mini" onClick={() => { setShownFor(mark); setGot(''); setOpen(true); }} title="Show a QR code to set this location with your phone at the spot">📱 Set on my phone</button>
        {got && <span className="small ok" role="status">{got}</span>}
      </div>
    );
  }
  return (
    <div className="card r12 phone-locate" style={{ padding: 12, gap: 8, flex: '1 1 100%' }}>
      <div className="row" style={{ gap: 14, alignItems: 'center' }}>
        <Qr text={url} size={132} label={`Set ${stop.name}’s location on a phone`} />
        <div className="col small" style={{ gap: 6, lineHeight: 1.45 }}>
          <b>Set {stop.name}’s location on your phone</b>
          <span>1. Scan this with the phone’s camera (it needs to be signed in as you).</span>
          <span>2. At the hiding spot, tap <b>Set GPS location here</b> and keep still until it settles.</span>
          <span>3. Tap <b>Save this location</b>. It shows up here within a few seconds.</span>
          {!game.cloud && <span className="err">This game isn’t on the hunt server, so the phone can’t share it.</span>}
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="small muted" style={{ flex: 1 }}>Waiting for the phone… <button type="button" className="linklike" onClick={() => void navigator.clipboard?.writeText(url)}>Copy the link</button> to send it instead. <a className="phone-link" href={url} target="_blank" rel="noreferrer" hidden>{url}</a></span>
        <button type="button" className="mini" onClick={() => setOpen(false)}>Done</button>
      </div>
    </div>
  );
}

/** A pasted map link, coordinates or Plus Code, as the checkpoint's location. */
function PasteLocation({ stop }: { stop: Stop }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const use = (raw: string) => {
    if (!raw.trim()) return;
    // A short Plus Code needs a place nearby: the hunt's other checkpoints.
    const near = getDB().draft.stops.map((s) => E.stopGps(s)).find((g) => g);
    const r = parseLocation(raw, near && { lat: near.lat, lng: near.lng });
    if ('error' in r) return setMsg({ ok: false, text: r.error });
    setStopGps(stop.id, { ...r.at, at: Date.now(), by: 'manual' });
    setText('');
    setMsg({ ok: true, text: `Set from the ${r.from}: ${r.at.lat}, ${r.at.lng}.` });
  };
  return (
    <div className="col" style={{ gap: 4 }}>
      <form className="row wrap" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); use(text); }}>
        <input className="fld sm" style={{ flex: '1 1 260px' }} value={text} onChange={(e) => { setText(e.target.value); setMsg(null); }}
          onPaste={(e) => { const t = e.clipboardData.getData('text'); if (t) { e.preventDefault(); setText(t); use(t); } }}
          placeholder="Paste a Google or Apple Maps link, coordinates or a Plus Code" aria-label="Paste a location" />
        <button className="mini" type="submit">Use it</button>
      </form>
      {msg && <span className="small" role="status" style={{ color: msg.ok ? 'var(--green)' : 'var(--brass-text)' }}>{msg.text}</span>}
    </div>
  );
}

/** The stop's GPS location: on the map, pasted, typed, from a photo, or read on site (the route walk, setup). */
function GpsFields({ stop, hunt }: { stop: Stop; hunt: Hunt }) {
  const [mapPins] = usePinSize('builder');
  const O = useOrgLinks();
  const g = E.stopGps(stop);
  const [lat, setLat] = useState(g ? String(g.lat) : '');
  const [lng, setLng] = useState(g ? String(g.lng) : '');
  const [key, setKey] = useState(`${stop.id}:${g?.lat}:${g?.lng}`);
  const nowKey = `${stop.id}:${g?.lat}:${g?.lng}`;
  if (key !== nowKey) { setKey(nowKey); setLat(g ? String(g.lat) : ''); setLng(g ? String(g.lng) : ''); }
  const valid = (v: string, max: number) => v.trim() !== '' && Number.isFinite(+v) && Math.abs(+v) <= max;
  const commit = () => {
    if (!lat.trim() && !lng.trim()) return g && setStopGps(stop.id, undefined);
    if (valid(lat, 90) && valid(lng, 180) && (+lat !== g?.lat || +lng !== g?.lng)) setStopGps(stop.id, { lat: +lat, lng: +lng, by: 'manual', at: Date.now() });
  };
  const bad = (lat || lng) && !(valid(lat, 90) && valid(lng, 180));
  return (
    <div className="col" style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
      <div className="spread wrap">
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>GPS location</h2>
        <Link to={`${O.build('walk')}?stop=${stop.id}`} className="ghost">Set it on the route walk</Link>
      </div>
      <PhotoPlaceOffer stop={stop} />
      <Suspense fallback={<div className="location-map" style={{ height: 320 }} />}>
        <LocationMap hunt={hunt} selectedId={stop.id} height={320} pins={mapPins} />
      </Suspense>
      <div className="row wrap" style={{ gap: 8, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 260px' }}><PasteLocation stop={stop} /></div>
        <PhoneLocate stop={stop} />
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        <Field label="Latitude" flex="1 1 160px"><input className="fld sm" inputMode="decimal" value={lat} placeholder="Decimal degrees, north +" onChange={(e) => setLat(e.target.value)} onBlur={commit} /></Field>
        <Field label="Longitude" flex="1 1 160px"><input className="fld sm" inputMode="decimal" value={lng} placeholder="Decimal degrees, east +" onChange={(e) => setLng(e.target.value)} onBlur={commit} /></Field>
      </div>
      {bad && <div className="err">Enter a latitude (−90 to 90) and longitude (−180 to 180) in decimal degrees.</div>}
      <span className="small muted" style={{ lineHeight: 1.45 }}>
        {g ? <>{E.GPS_SOURCE[g.by]}{g.acc !== undefined ? ` · ±${Math.round(g.acc)} m` : ''}{g.at ? ` · ${new Date(g.at).toLocaleString()}` : ''}. <a href={mapsPointUrl(g)} target="_blank" rel="noreferrer">View in Google Maps</a>. </> : 'Not set. '}
        Walk the route with a phone to set locations at each hiding spot. On the day, the setup walkthrough confirms them, or asks crew to set any that are missing.
      </span>
    </div>
  );
}

function PlaceTab({ stop, edit, hunt }: { stop: Stop; edit: Edit; hunt: Hunt }) {
  const [builderPins] = usePinSize('builder');
  const mapStyle = E.venueMapStyle(hunt);
  const [floor, setFloor] = useState(() => E.floorOf(hunt, stop));
  const [floorFor, setFloorFor] = useState(stop.id);
  if (floorFor !== stop.id) { setFloorFor(stop.id); setFloor(E.floorOf(hunt, stop)); }
  const hc = stop.hotCold;
  return (
    <>
      <Field label="“Find me” description"><input className="fld sm" value={stop.findMe} onChange={(e) => edit((s) => { s.findMe = e.target.value; })} /></Field>
      <PictureField label="Photo of the spot (organisers only: players never see it)" value={stop.spotPhoto} allowUrl={false} maxSide={1280} onFile={(f) => void notePhotoPlace(stop.id, f, 'spot photo')} onChange={(url) => edit((s) => { if (url) s.spotPhoto = url; else delete s.spotPhoto; })} />
      <Field label="Backup spot"><input className="fld sm" value={stop.backupSpot} placeholder="If this spot is unavailable" onChange={(e) => edit((s) => { s.backupSpot = e.target.value; })} /></Field>
      <div className="row wrap"><Field label={stop.type === 'Live staff' ? 'Manual code (the staff password)' : 'Manual code'} flex="0 1 280px"><input className="fld sm" value={stop.code} style={{ letterSpacing: '.06em' }} onChange={(e) => edit((s) => { s.code = e.target.value.toUpperCase(); })} /></Field></div>
      {mapStyle !== 'gps' && <div className="col" style={{ gap: 8 }}>
        <span className="lbl">Pin on the site plan <span className="small muted" style={{ fontWeight: 400 }}>{!E.onPlan(stop) ? 'Not on the plan yet: click where it goes' : 'Click to move it'}</span></span>
        <FloorPlan hunt={hunt} floor={floor} onFloor={setFloor} selected={stop.id} pins={builderPins} height={220} onPick={(x, y) => edit((s) => { E.pinStop(hunt, s, floor, x, y); })} onMovePin={(_, x, y) => edit((s) => { E.pinStop(hunt, s, floor, x, y); })} draggable={[stop.id]} />
        {E.floorsOf(hunt).length > 1 && <span className="small muted">Pick a floor, then click where it goes on it.</span>}
      </div>}
      {mapStyle === 'plan'
        ? <details className="gps-optional" open={stop.hotCold.enabled || !!E.plannedGps(stop)}>
          <summary className="lbl">GPS location (optional for this venue{stop.hotCold.enabled ? ': needed here for hot or cold' : ''})</summary>
          <GpsFields stop={stop} hunt={hunt} />
        </details>
        : <GpsFields stop={stop} hunt={hunt} />}
      {featuresOf(hunt).hotCold && <div className="col" style={{ gap: 12, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>Hot or cold</h2>
        <div className="row wrap" style={{ gap: 16 }}>
          <Field label="Hot or cold for this checkpoint" flex="1 1 160px">
            <select className="fld sm" value={hc.enabled ? 'on' : 'off'} onChange={(e) => edit((s) => { s.hotCold.enabled = e.target.value === 'on'; })}>
              <option value="on">On (outdoor, GPS)</option>
              <option value="off">Off</option>
            </select>
          </Field>
          <Field label="Unlocks after (seconds at this checkpoint)" flex="1 1 160px"><input className="fld sm" type="number" min={0} step={5} value={Math.round(hc.unlockMin * 60)} onChange={(e) => edit((s) => { s.hotCold.unlockMin = Math.max(0, +e.target.value || 0) / 60; })} /></Field>
          <Field label="Target circle (m)" flex="1 1 160px"><input className="fld sm" type="number" min={5} value={hc.radiusM} onChange={(e) => edit((s) => { s.hotCold.radiusM = +e.target.value; })} /></Field>
        </div>
        {hc.enabled && (
          E.plannedGps(stop)
            ? <span className="ok" style={{ fontWeight: 500 }}>Target: this checkpoint’s GPS location above ({E.GPS_SOURCE[E.plannedGps(stop)!.by].toLowerCase()}).</span>
            : <div className="err">Hot or cold needs a real GPS location. Set it above or on the route walk{E.stopGps(stop) ? ' (the current one is only an estimate from the site plan)' : ''}.</div>
        )}
        <span className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>Pings are free and don’t cost points. {hunt.hotColdView === 'radar' ? `This game uses the radar: each ping shows the distance and direction, one every ${hunt.scoring.pingCooldownSec} s. The Games Master sees the zones:` : `Each shows for ${hunt.scoring.pingShowSec} s, then cools down for ${hunt.scoring.pingCooldownSec} s. Zones:`} Cold &gt; {hc.radiusM * 2} m, Warm ≤ {hc.radiusM * 2} m, Hot ≤ {hc.radiusM} m, In the area ≤ {Math.round(hc.radiusM / 2)} m. Pings are counted for the Games Master and can break ties.</span>
      </div>}
    </>
  );
}

/* ---------------- Other sections ---------------- */

function Section({ children }: { children: ReactNode }) {
  return <div className="col" style={{ padding: '24px 28px', maxWidth: 960, margin: '0 auto', gap: 16 }}>{children}</div>;
}

/* ---------------- Phases: time-based activation ---------------- */

export function PhaseStatus({ phase, now }: { phase: Phase; now: number }) {
  const state = E.phaseState(phase, now);
  const next = state === 'open' ? null : E.nextOpening(phase, now);
  const [bg, fg, text] =
    state === 'open' ? ['var(--tint)', 'var(--green-hover)', 'Open now']
    : state === 'after' ? ['var(--error-bg)', 'var(--error)', 'Closed for good']
    : ['var(--warn-bg)', 'var(--brass-text)', next !== null ? `Opens ${state === 'between' ? 'again ' : ''}${E.fmtWhen(next, now)}` : 'Closed'];
  return <span className="pill nowrap" style={{ background: bg, color: fg }}>{text}</span>;
}

function PhasesSection() {
  const { hunt, set } = useDraft();
  const now = useNow(15_000);
  const [open, setOpen] = useState<string | null>(null);
  if (!featuresOf(hunt).phases) return <Section><FeatureOff what="Phases" /></Section>;
  const phases = hunt.phases ?? [];
  const setPhase = (id: string, fn: (p: Phase) => void) => set((h) => { const p = h.phases?.find((x) => x.id === id); if (p) fn(p); });
  const add = () => {
    const id = uid('ph');
    set((h) => { h.phases = [...(h.phases ?? []), { id, name: `Phase ${(h.phases?.length ?? 0) + 1}`, beforeMsg: '', betweenMsg: '', afterMsg: '' }]; });
    setOpen(id);
  };
  const remove = (p: Phase) => {
    if (!confirm(`Delete “${p.name}”? Its checkpoints become always active.`)) return;
    set((h) => {
      h.phases = h.phases?.filter((x) => x.id !== p.id);
      h.stops.forEach((s) => { if (s.phaseId === p.id) s.phaseId = undefined; });
    });
  };
  const time = (v: string | undefined, fn: (p: Phase, v: string | undefined) => void, id: string, label: string) => (
    <Field label={label} flex="1 1 220px">
      <div className="row">
        <input className="fld sm grow" type="datetime-local" value={v ?? ''} onChange={(e) => setPhase(id, (p) => fn(p, e.target.value || undefined))} />
        {v && <button className="mini" onClick={() => setPhase(id, (p) => fn(p, undefined))} aria-label={`Clear ${label}`}>Clear</button>}
      </div>
    </Field>
  );

  const always = hunt.stops.filter((s) => !E.phaseOf(hunt, s));
  const assign = (stopId: string, phaseId: string | undefined) => set((h) => { const st = h.stops.find((x) => x.id === stopId); if (st) st.phaseId = phaseId; });

  return (
    <Section>
      <div className="col" style={{ gap: 4 }}>
        <h1 className="display" style={{ fontSize: 24 }}>Phases</h1>
        <span className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
          A phase opens and closes a group of checkpoints by time. While it’s closed, its checkpoints show a message instead. Checkpoints in no phase are always open; dry runs and playtests ignore phase times.
        </span>
      </div>
      {phases.map((p) => {
        const stops = hunt.stops.filter((s) => s.phaseId === p.id);
        const bad = E.phaseTime(p.start) !== null && E.phaseTime(p.end) !== null && E.phaseTime(p.end)! <= E.phaseTime(p.start)!;
        const editing = open === p.id;
        const msgs = [p.beforeMsg && 'before', p.daily?.length && p.betweenMsg && 'between', p.afterMsg && 'after'].filter(Boolean);
        return (
          <section key={p.id} className="card r16" style={{ gap: 12, padding: editing ? undefined : '14px 18px' }}>
            <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
              {editing
                ? <input className="fld sm" aria-label="Phase name" value={p.name} onChange={(e) => setPhase(p.id, (x) => { x.name = e.target.value; })} style={{ flex: '1 1 220px', fontWeight: 600 }} />
                : <span className="col grow" style={{ gap: 2, minWidth: 220 }}>
                    <b style={{ fontSize: 15 }}>{p.name}</b>
                    <span className="small muted">{E.describeSchedule(p)} · {stops.length} checkpoint{stops.length === 1 ? '' : 's'}</span>
                  </span>}
              <PhaseStatus phase={p} now={now} />
              {bad && !editing && <span className="small err">Ends before it starts</span>}
              <button className="mini" onClick={() => setOpen(editing ? null : p.id)} aria-expanded={editing}>{editing ? 'Done' : 'Edit'}</button>
              <button className="mini" style={{ color: 'var(--error)' }} onClick={() => remove(p)}>Delete</button>
            </div>
            {editing && <>
              <div className="row wrap" style={{ gap: 16 }}>
                {time(p.start, (x, v) => { x.start = v; }, p.id, 'Opens (blank: from the start)')}
                {time(p.end, (x, v) => { x.end = v; }, p.id, 'Closes (blank: never)')}
              </div>
              {bad && <div className="err">It closes before it opens, so this phase never opens.</div>}
              <div className="col" style={{ gap: 8 }}>
                <span className="lbl">Daily windows <span className="small muted" style={{ fontWeight: 400 }}>{p.daily?.length ? 'Open only during these times each day' : 'None: open all day between those times'}</span></span>
                {(p.daily ?? []).map((w, k) => (
                  <div key={k} className="row wrap" style={{ gap: 8 }}>
                    <input className="fld sm" type="time" aria-label={`Window ${k + 1} opens`} value={w.from} onChange={(e) => setPhase(p.id, (x) => { x.daily![k].from = e.target.value; })} style={{ width: 130 }} />
                    <span className="muted">to</span>
                    <input className="fld sm" type="time" aria-label={`Window ${k + 1} closes`} value={w.to} onChange={(e) => setPhase(p.id, (x) => { x.daily![k].to = e.target.value; })} style={{ width: 130 }} />
                    {w.to && w.from && w.to < w.from && <span className="small muted">runs past midnight</span>}
                    <button className="mini" onClick={() => setPhase(p.id, (x) => { x.daily!.splice(k, 1); if (!x.daily!.length) x.daily = undefined; })}>Remove</button>
                  </div>
                ))}
                <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => setPhase(p.id, (x) => { x.daily = [...(x.daily ?? []), { from: '18:00', to: '22:00' }]; })}>+ Add a daily window</button>
              </div>
              <div className="col" style={{ gap: 8 }}>
                <span className="lbl">Checkpoints in this phase</span>
                <div className="row wrap" style={{ gap: 6 }}>
                  {stops.map((st) => <span key={st.id} className="chip on" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{E.stopLabel(hunt, hunt.stops.indexOf(st))} · {st.name}<button className="mini" aria-label={`Take ${st.name} out of ${p.name}`} style={{ padding: '0 6px', height: 22 }} onClick={() => assign(st.id, undefined)}>✕</button></span>)}
                  {!stops.length && <span className="small muted">None yet.</span>}
                </div>
                <select className="fld sm" style={{ maxWidth: 360 }} value="" aria-label={`Add a checkpoint to ${p.name}`} onChange={(e) => e.target.value && assign(e.target.value, p.id)}>
                  <option value="">+ Add a checkpoint…</option>
                  {hunt.stops.map((st, i) => st.phaseId !== p.id && <option key={st.id} value={st.id}>{E.stopLabel(hunt, i)} · {st.name}{st.phaseId ? ` (now in ${phases.find((x) => x.id === st.phaseId)?.name ?? 'another phase'})` : ''}</option>)}
                </select>
              </div>
              <details>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>Messages while it’s closed <span className="small muted" style={{ fontWeight: 400 }}>{msgs.length ? `(${msgs.join(', ')} set)` : '(none set: players see a standard message)'}</span></summary>
                <div className="row wrap" style={{ gap: 16, marginTop: 12 }}>
                  <Field label="Before it opens" flex="1 1 240px"><textarea className="fld" rows={2} value={p.beforeMsg} placeholder="e.g. These checkpoints open at 7 pm." onChange={(e) => setPhase(p.id, (x) => { x.beforeMsg = e.target.value; })} /></Field>
                  {!!p.daily?.length && <Field label="Between daily windows" flex="1 1 240px"><textarea className="fld" rows={2} value={p.betweenMsg} placeholder="e.g. Closed for a break. Back soon!" onChange={(e) => setPhase(p.id, (x) => { x.betweenMsg = e.target.value; })} /></Field>}
                  <Field label="After it closes" flex="1 1 240px"><textarea className="fld" rows={2} value={p.afterMsg} placeholder="e.g. These checkpoints have closed for the night." onChange={(e) => setPhase(p.id, (x) => { x.afterMsg = e.target.value; })} /></Field>
                </div>
                <span className="small muted">The time it opens is added to each message automatically.</span>
              </details>
            </>}
          </section>
        );
      })}
      <button onClick={add} style={{ height: 44, borderRadius: 10, border: '1px dashed #BDB6A6', background: 'transparent', color: 'var(--body)', fontWeight: 600 }}>+ Add phase</button>
      {phases.length > 0 && <span className="small muted" style={{ lineHeight: 1.5 }}>
        <b>Always open ({always.length}):</b> {always.length ? always.map((s) => `${E.stopLabel(hunt, hunt.stops.indexOf(s))} · ${s.name}`).join(', ') : 'none'}. Changes apply to live play when you publish.
      </span>}
    </Section>
  );
}

function ScoringSection() {
  const { hunt, set } = useDraft();
  const f = featuresOf(hunt);
  const sc = hunt.scoring;
  const num = (label: string, v: number, fn: (h: Hunt, n: number) => void) => (
    <Field key={label} label={label} flex="1 1 200px"><input className="fld sm" type="number" value={v} onChange={(e) => set((h) => fn(h, +e.target.value))} /></Field>
  );
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Scoring</h2>
        <div className="row wrap" style={{ gap: 16 }}>
          {num('Points per checkpoint solved', sc.solvePts, (h, n) => { h.scoring.solvePts = n; })}
          {num('Wrong answer penalty', sc.wrongPenalty, (h, n) => { h.scoring.wrongPenalty = n; })}
          {num('Flag a team after (min at one checkpoint)', sc.flagAfterMin, (h, n) => { h.scoring.flagAfterMin = n; })}
        </div>
        <span className="small muted">Ranking: points, then fastest time, then fewest hot-or-cold pings.</span>
      </section>
      {f.hints && <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Hint costs</h2>
        <div className="row wrap" style={{ gap: 16 }}>
          {[0, 1, 2].map((i) => num(`Hint ${i + 1}`, sc.hintCosts[i], (h, n) => { h.scoring.hintCosts[i] = n; }))}
        </div>
        <span className="small muted">Hints are shared by the team and revealed in order. A Games Master grant is free.</span>
      </section>}
      {f.hotCold && <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Hot or cold</h2>
        <div className="segmented" role="group" aria-label="How players hunt outdoor checkpoints" style={{ alignSelf: 'flex-start' }}>
          <button aria-pressed={hunt.hotColdView !== 'radar'} onClick={() => set((h) => { delete h.hotColdView; })}>Hot or cold meter</button>
          <button aria-pressed={hunt.hotColdView === 'radar'} onClick={() => set((h) => { h.hotColdView = 'radar'; })}>Radar</button>
        </div>
        <span className="small muted" style={{ lineHeight: 1.45 }}>
          {hunt.hotColdView === 'radar'
            ? 'Radar: once started, it follows the player like a sat nav, showing the real distance and the direction to the checkpoint, heading-up with the phone’s compass. A wedge shows how sure the direction is. A reading is logged as a ping every “Time between pings”.'
            : 'Hot or cold meter: each ping shows only a band (cold, warm, hot, in the area), never the distance or direction. The reading fades, then the meter rests.'}
        </span>
        <div className="row wrap" style={{ gap: 16 }}>
          <UnlockAll hunt={hunt} set={set} />
          {hunt.hotColdView !== 'radar' && num('Reading shows for (s)', sc.pingShowSec, (h, n) => { h.scoring.pingShowSec = n; })}
          {num(hunt.hotColdView === 'radar' ? 'Time between pings (s)' : 'Cooldown between pings (s)', sc.pingCooldownSec, (h, n) => { h.scoring.pingCooldownSec = n; })}
        </div>
      </section>}
    </Section>
  );
}

/**
 * How long a team must be at a checkpoint before its meter or radar unlocks, set for
 * every checkpoint at once (each checkpoint's Placement tab can still change its own).
 */
function UnlockAll({ hunt, set }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void }) {
  const secs = [...new Set(hunt.stops.map((s) => Math.round(s.hotCold.unlockMin * 60)))];
  return (
    <Field label="Unlocks after (s at a checkpoint)" flex="0 1 220px">
      <input className="fld sm" type="number" min={0} step={5} value={secs.length === 1 ? secs[0] : ''} placeholder={secs.length > 1 ? 'Varies: type to set all' : undefined}
        onChange={(e) => set((h) => { const m = Math.max(0, +e.target.value || 0) / 60; h.stops.forEach((s) => { s.hotCold.unlockMin = m; }); })} />
      <span className="small muted">For every checkpoint. Change one on its Placement tab.</span>
    </Field>
  );
}

/** Shown on a Builder page whose feature the game has switched off. */
function FeatureOff({ what, note }: { what: string; note?: string }) {
  const O = useOrgLinks();
  return (
    <section className="card r16">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>{what} {what.endsWith('s') ? 'are' : 'is'} switched off for this game</h2>
      <span className="small muted">{note ?? 'Turn it on in Features to use it.'} <Link to={O.build('features')}>Open Features</Link></span>
    </section>
  );
}

/** Ready-made messages the Games Master can send with one tap (and still edit first). */
function MessagesSection() {
  const { hunt, set } = useDraft();
  const list = gameMessages(hunt.quickMessages);
  const site = useSiteMessages();
  const change = (id: string, fn: (m: QuickMessage) => void) => set((h) => { const m = h.quickMessages?.find((x) => x.id === id); if (m) fn(m); });
  const add = (f: QuickMessageFor) => set((h) => { h.quickMessages = [...(h.quickMessages ?? []), { id: uid('qm'), for: f, label: '', text: '' }]; });
  const remove = (id: string) => set((h) => { h.quickMessages = (h.quickMessages ?? []).filter((m) => m.id !== id); });
  const move = (id: string, d: -1 | 1) => set((h) => {
    const l = gameMessages(h.quickMessages);
    const i = l.findIndex((m) => m.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    h.quickMessages = [...(h.quickMessages ?? []).filter((m) => !l.some((x) => x.id === m.id)), ...l];
  });
  const group = (f: QuickMessageFor, title: string, blurb: string) => {
    const items = list.filter((m) => m.for === f);
    return (
      <section className="card r16">
        <div className="spread wrap"><h2 style={{ fontSize: 16, fontWeight: 600 }}>{title}</h2><button className="ghost" onClick={() => add(f)}>+ Add message</button></div>
        <span className="small muted" style={{ lineHeight: 1.45 }}>{blurb}</span>
        {items.length === 0 && <span className="small muted">None yet.</span>}
        {items.map((m) => (
          <div key={m.id} className="row wrap" style={{ gap: 10, alignItems: 'flex-start', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <Field label="Button label" flex="0 1 200px"><input className="fld sm" value={m.label} placeholder="e.g. You’re close" onChange={(e) => change(m.id, (x) => { x.label = e.target.value; })} /></Field>
            <Field label="Message" flex="1 1 320px"><textarea className="fld" rows={2} value={m.text} onChange={(e) => change(m.id, (x) => { x.text = e.target.value; })} style={{ height: 'auto', padding: '8px 12px', fontWeight: 400 }} /></Field>
            <div className="col" style={{ gap: 6, paddingTop: 22 }}>
              <select className="fld sm" style={{ width: 150, height: 34 }} aria-label="Used for" value={m.for} onChange={(e) => change(m.id, (x) => { x.for = e.target.value as QuickMessageFor; })}>
                <option value="team">To one team</option>
                <option value="all">To everyone</option>
              </select>
              <div className="row" style={{ gap: 4 }}>
                <button className="mini" aria-label="Move up" onClick={() => move(m.id, -1)}>↑</button>
                <button className="mini" aria-label="Move down" onClick={() => move(m.id, 1)}>↓</button>
                <button className="mini" style={{ color: 'var(--error)' }} onClick={() => remove(m.id)}>Delete</button>
              </div>
            </div>
            {f === 'all' && E.unfilledPlaceholders(m.text, {}).length > 0 && <span className="small" style={{ color: 'var(--brass-text)', flexBasis: '100%' }}>{'{team}'} and {'{checkpoint}'} only work in messages to one team.</span>}
          </div>
        ))}
      </section>
    );
  };
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Standard messages</h2>
        <span className="small muted">Every game has these in Games Master. They can be edited before sending or scheduling. Site administrators change them for every game under Site settings → Messages.</span>
        <div className="col small" style={{ gap: 6 }}>
          {(['team', 'all'] as const).map((f) => <div key={f}><b>{f === 'team' ? 'To one team' : 'Announcements'}</b>: {standardMessagesFor(f, site.standard).map((m) => m.label).join(' · ')}</div>)}
        </div>
      </section>
      {group('team', 'Messages to one team', 'Shown in the Games Master’s Message dialog for a team. {team} becomes the team’s name and {checkpoint} its current checkpoint. Picking one fills the message box, so it can still be edited before sending.')}
      {group('all', 'Announcements to everyone', 'Shown above the Games Master’s Announcement box, to send now or schedule.')}
      <span className="small muted">Game-specific changes reach the Games Master after you publish.</span>
    </Section>
  );
}

const FITS: [PlanFit, string, string][] = [['shape', 'Its own shape', 'The map takes the picture’s shape: no borders, nothing cut off'], ['fill', 'Fill the frame', 'Crops the picture’s edges to fill the map'], ['fit', 'Whole picture in the frame', 'Shows all of it, with borders where the shapes differ']];

/**
 * Line a plan up with the real map: click a spot on the plan, then the same spot on the map (a building's
 * corner, a gate, a tree), two or three times. Then pins on the plan give estimated GPS places, and real
 * places put missing pins on the plan.
 */
function AlignCard({ hunt, set }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void }) {
  const [floor, setFloor] = useState('');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [note, setNote] = useState('');
  const floors = E.floorsOf(hunt);
  const f = floors.find((x) => x.id === floor) ?? floors[0];
  const anchors = f.geo ?? [];
  const geo = planGeo(anchors);
  const letter = (i: number) => String.fromCharCode(65 + i);
  const setAnchors = (list: GeoAnchor[]) => set((h) => E.patchFloor(h, f.id, { geo: list.length ? list : undefined }));
  const here = hunt.stops.filter((s) => E.onPlan(s) && E.floorOf(hunt, s) === f.id);
  const ghosts: MapMark[] = geo ? here.map((s) => ({ ...geo.toMap(s.map.x, s.map.y), label: E.stopLabel(hunt, hunt.stops.indexOf(s)), title: `${s.name}: where the plan puts it`, ghost: true })) : [];
  const fill = () => {
    const r = E.fillFromPlan(structuredClone(hunt), f.id); // the counts, from a copy (the draft updates after)
    set((h) => { E.fillFromPlan(h, f.id); });
    setNote(`${r.estimated} checkpoint${r.estimated === 1 ? '' : 's'} got an estimated place from the plan; ${r.pinned} got a pin on the plan from its GPS location.`);
  };
  return (
    <section className="card r16">
      <div className="spread wrap">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Line the plan up with the map</h2>
        <button type="button" className="mini" onClick={() => setOpen(!open)}>{open ? 'Done' : geo ? 'Change' : 'Start'}</button>
      </div>
      <span className="small" style={{ lineHeight: 1.45 }}>
        {geo
          ? <><b className="ok">{f.name} is lined up</b> from {anchors.length} spots: the plan is about {Math.round(geo.metresPerUnit * 100)} m across{anchors.length > 2 ? `, worst miss ${geo.worstM} m` : ''}. Pins placed on it give an estimated GPS place (never used for hot or cold), and the map’s faint numbers show where the plan puts each checkpoint.</>
          : <span className="muted">Pick two or three spots you can see on both, far apart: a building’s corner, a gate, a path junction. Then pins on the plan give estimated GPS places, and GPS places can put pins on the plan.</span>}
      </span>
      {open && <>
        <FloorTabs hunt={hunt} floor={f.id} onFloor={(id) => { setFloor(id); setPending(null); }} count={false} />
        <div className="note small" role="status">{pending ? <>Now click the <b>same spot on the map</b> (right) for {letter(anchors.length)}.</> : <>Click a spot on the <b>plan</b> (left){anchors.length ? ' to add another' : ''}.</>}</div>
        <div className="align-grid">
          <SiteMap plan={f.plan} fit={f.fit} stops={[]} labels={[]} pins="off" height={380}
            marks={[...anchors.map((a, i) => ({ x: a.x, y: a.y, label: letter(i) })), ...(pending ? [{ ...pending, label: letter(anchors.length), ghost: true }] : [])]}
            onPick={(x, y) => setPending({ x, y })} />
          <Suspense fallback={<div className="location-map" style={{ height: 380 }} />}>
            <LocationMap hunt={hunt} editable={false} height={380} pins="xsmall" help={null}
              marks={[...anchors.map((a, i) => ({ lat: a.lat, lng: a.lng, label: letter(i) })), ...ghosts]}
              onPickPlace={(lat, lng) => { if (!pending) return; setAnchors([...anchors, { ...pending, lat: +lat.toFixed(7), lng: +lng.toFixed(7) }]); setPending(null); }} />
          </Suspense>
        </div>
        {anchors.length > 0 && (
          <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
            <span className="small" style={{ fontWeight: 600 }}>Spots:</span>
            {anchors.map((_, i) => <button key={i} type="button" className="mini" title="Remove this spot" onClick={() => setAnchors(anchors.filter((__, k) => k !== i))}>{letter(i)} ✕</button>)}
            <button type="button" className="mini" onClick={() => { setAnchors([]); setPending(null); }}>Clear all</button>
          </div>
        )}
      </>}
      {geo && (
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <button type="button" className="mini" onClick={fill}>Fill in from the alignment</button>
          <span className="small muted">Estimates places for checkpoints on the plan with no real GPS, and pins checkpoints with GPS that aren’t on the plan.</span>
        </div>
      )}
      {note && <span className="small ok" role="status">{note}</span>}
    </section>
  );
}

/** The site plan editor: its floors (each a picture), room names, and the checkpoints' pins. */
function PlanCard({ hunt, set, sel, setSel, picker }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void; sel: string; setSel: (id: string) => void; picker: ReactNode }) {
  const [builderPins] = usePinSize('builder');
  const chosen = hunt.stops.find((s) => s.id === sel);
  const [floor, setFloor] = useState(() => (chosen ? E.floorOf(hunt, chosen) : ''));
  const [rooms, setRooms] = useState(false);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const floors = E.floorsOf(hunt);
  const f = floors.find((x) => x.id === floor) ?? floors[0];
  // Pins picked to tidy: only ones on this floor's plan (switching floor, or a pin leaving the plan, drops them).
  const onThis = hunt.stops.filter((s) => E.onPlan(s) && E.floorOf(hunt, s) === f.id);
  const tidy = onThis.filter((s) => picked.includes(s.id));
  const pickPins = (ids: string[], mode: 'toggle' | 'add') => setPicked((now) => {
    const keep = now.filter((id) => onThis.some((s) => s.id === id));
    if (mode === 'add') return [...new Set([...keep, ...ids])];
    return ids.reduce((acc, id) => (acc.includes(id) ? acc.filter((x) => x !== id) : [...acc, id]), keep);
  });
  const movePins = (moves: PinAt[]) => set((h) => E.movePins(h, moves));
  const at = tidy.map((s) => ({ id: s.id, x: s.map.x, y: s.map.y }));
  // Picking a checkpoint on another floor: show that floor.
  const [seen, setSeen] = useState(sel);
  if (seen !== sel) { setSeen(sel); if (chosen && E.onPlan(chosen)) setFloor(E.floorOf(hunt, chosen)); }
  const place = (id: string, x: number, y: number) => {
    const s = hunt.stops.find((t) => t.id === id);
    const near = E.roomAt(f, x, y);
    // What placing it does to its location, worked out on a copy (the draft updates after).
    const took = s && E.pinStop(hunt, { ...s, map: { ...s.map } }, f.id, x, y);
    set((h) => { E.placeOnPlan(h, id, f.id, x, y); });
    setNote(took ? `In the ${took}: set as ${s!.name}’s location.` : near && s ? `In the ${near.name}. ${s.name}’s location stays “${s.location}”.` : '');
  };
  const addFloor = () => {
    const name = prompt('Name the new floor or area (e.g. First floor, Garden):', floors.length === 1 ? 'First floor' : '')?.trim();
    if (!name) return;
    const id = uid('floor');
    set((h) => { if (!h.sitePlanName) h.sitePlanName = 'Ground floor'; h.moreFloors = [...(h.moreFloors ?? []), { id, name }]; });
    setFloor(id);
  };
  const removeFloor = () => {
    const n = hunt.stops.filter((s) => E.floorOf(hunt, s) === f.id).length;
    if (!confirm(`Remove ${f.name}?${n ? ` Its ${n} checkpoint${n === 1 ? '' : 's'} go back to the tray, to place again.` : ''}`)) return;
    set((h) => {
      h.moreFloors = (h.moreFloors ?? []).filter((x) => x.id !== f.id);
      if (!h.moreFloors.length) { delete h.moreFloors; delete h.sitePlanName; }
      h.stops.forEach((s) => { if (s.map.floor === f.id) s.map = { x: 50, y: 35, unplaced: true }; });
    });
    setFloor('');
  };
  const onRoomClick = (i: number) => {
    const r = f.rooms![i];
    const name = prompt(`Rename “${r.name}” (clear it to remove the room):`, r.name);
    if (name === null) return;
    set((h) => { const list = [...(E.floorsOf(h).find((x) => x.id === f.id)?.rooms ?? [])]; if (name.trim()) list[i] = { ...r, name: name.trim().slice(0, 40) }; else list.splice(i, 1); E.patchFloor(h, f.id, { rooms: list }); });
  };
  return (
    <section className="card r16">
      <div className="spread wrap">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Site plan</h2>
        {picker}
      </div>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <FloorTabs hunt={hunt} floor={f.id} onFloor={setFloor} />
        <button type="button" className="mini" onClick={addFloor}>+ Add a floor</button>
      </div>
      {floors.length > 1 && (
        <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
          <Field label="Floor name" flex="0 1 240px"><input className="fld sm" value={f.name} onChange={(e) => set((h) => E.patchFloor(h, f.id, { name: e.target.value }))} /></Field>
          {f.id && <button type="button" className="mini" style={{ color: 'var(--error)' }} onClick={removeFloor}>Remove this floor</button>}
        </div>
      )}
      <PictureField key={f.id || 'main'} label={`${floors.length > 1 ? `${f.name}: plan picture` : 'Site plan picture'}: the venue’s map, a floor plan (an SVG drawing is fine) or a photo of it`} value={f.plan} allowUrl={false} maxSide={2400} onChange={(url) => set((h) => E.patchFloor(h, f.id, { plan: url }))} />
      {f.plan && (
        <div className="row wrap" role="radiogroup" aria-label="How the picture fills the map" style={{ gap: '6px 16px', alignItems: 'center' }}>
          <span className="small" style={{ fontWeight: 600 }}>Picture:</span>
          {FITS.map(([v, label, tip]) => (
            <label key={v} className="row small" style={{ gap: 6 }} title={tip}>
              <input type="radio" name={`plan-fit-${f.id || 'main'}`} checked={(f.fit ?? 'shape') === v} onChange={() => set((h) => E.patchFloor(h, f.id, { fit: v }))} />{label}
            </label>
          ))}
        </div>
      )}
      <PlaceTray hunt={hunt} stops={E.offPlan(hunt)} sel={sel} onPick={setSel} what="plan" />
      <div className="row wrap" style={{ gap: 14, alignItems: 'center' }}>
        <PinSizePicker view="builder" />
        <label className="row small" style={{ gap: 6 }} title="Click the plan to name a room there; placing a pin near a named room makes it the checkpoint’s location">
          <input type="checkbox" checked={rooms} onChange={(e) => setRooms(e.target.checked)} />Name rooms{f.rooms?.length ? ` (${f.rooms.length})` : ''}
        </label>
      </div>
      {rooms && <div className="note small">Naming rooms: click the plan where a room is and type its name; click a name to change or remove it. Untick <b>Name rooms</b> to place checkpoints again. A pin placed near a named room takes the room as its location.</div>}
      {!rooms && onThis.length > 1 && <div className="row wrap pin-tidy" role="toolbar" aria-label="Line up and space the picked pins">
        <span className="small" style={{ fontWeight: 600 }}>{tidy.length ? `${tidy.length} picked` : 'Tidy pins'}</span>
        {tidy.length < 2
          ? <span className="small muted">Shift-click pins, or Shift-drag a box round them, to line them up or space them evenly.</span>
          : <>
            {([['left', 'Left', '⇤'], ['centre', 'Centre', '↔'], ['right', 'Right', '⇥']] as const).map(([how, label, icon]) =>
              <button key={how} type="button" className="mini" title={`Line them up: their ${label.toLowerCase()} on one line`} onClick={() => movePins(alignPins(at, how))}><span aria-hidden>{icon}</span> {label}</button>)}
            {([['top', 'Top', '⤒'], ['middle', 'Middle', '↕'], ['bottom', 'Bottom', '⤓']] as const).map(([how, label, icon]) =>
              <button key={how} type="button" className="mini" title={`Line them up: their ${label.toLowerCase()} on one line`} onClick={() => movePins(alignPins(at, how))}><span aria-hidden>{icon}</span> {label}</button>)}
            <button type="button" className="mini" disabled={tidy.length < 3} title={tidy.length < 3 ? 'Pick three or more' : 'Equal gaps across, between the two end pins'} onClick={() => movePins(spacePins(at, 'x'))}>Space evenly across</button>
            <button type="button" className="mini" disabled={tidy.length < 3} title={tidy.length < 3 ? 'Pick three or more' : 'Equal gaps down, between the top and bottom pins'} onClick={() => movePins(spacePins(at, 'y'))}>Space evenly down</button>
          </>}
        {tidy.length > 0 && <button type="button" className="mini" onClick={() => setPicked([])}>Clear</button>}
        {tidy.length < onThis.length && <button type="button" className="mini" onClick={() => setPicked(onThis.map((s) => s.id))}>Pick all</button>}
      </div>}
      <FloorPlan hunt={hunt} floor={f.id} onFloor={setFloor} tabs={false} showRooms selected={sel} pins={builderPins} height={460}
        picked={rooms ? [] : tidy.map((s) => s.id)} onPickPins={rooms ? undefined : pickPins} onMoveMany={rooms ? undefined : movePins}
        onRoom={rooms ? onRoomClick : undefined}
        onPick={(x, y) => {
          if (rooms) {
            const name = prompt('Room name:')?.trim();
            if (name) set((h) => E.patchFloor(h, f.id, { rooms: [...(E.floorsOf(h).find((z) => z.id === f.id)?.rooms ?? []), { name: name.slice(0, 40), x, y }] }));
            return;
          }
          place(sel, x, y);
        }}
        onMovePin={rooms ? undefined : (id, x, y) => { setSel(id); place(id, x, y); }} onSelect={setSel} />
      {note && <span className="small ok" role="status">{note}</span>}
      <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={!!hunt.playerPlan} onChange={(e) => set((h) => { if (e.target.checked) h.playerPlan = true; else delete h.playerPlan; })} style={{ marginTop: 3 }} />
        <span><b>Players can open the plan</b> <span className="muted">(the pictures and room names only: never the checkpoint pins). Handy in a big house; leave it off if the plan gives spots away.</span></span>
      </label>
      <span className="small muted">Drag a pin to move it: it snaps into line with other pins, and to their spacing (hold Alt not to). Or click a pin to select it and then click the plan where it goes. Arrow keys nudge the selected or picked pins (Shift: further). The Games Master sees everything. Pins stay where they are on the plan when you change the picture.</span>
    </section>
  );
}

/** Checkpoints not placed yet, as buttons: pick one, then click the map or plan to put it there. */
function PlaceTray({ hunt, stops, sel, onPick, what }: { hunt: Hunt; stops: Stop[]; sel: string; onPick: (id: string) => void; what: string }) {
  if (!stops.length) return <span className="small ok">Every checkpoint is on the {what}.</span>;
  return (
    <div className="map-tray" role="group" aria-label={`Checkpoints not on the ${what} yet`}>
      <span className="small" style={{ fontWeight: 600 }}>Not on the {what} yet ({stops.length}):</span>
      {stops.map((s) => <button key={s.id} type="button" className={`mini${s.id === sel ? ' on' : ''}`} aria-pressed={s.id === sel} onClick={() => onPick(s.id)}>{E.stopLabel(hunt, hunt.stops.indexOf(s))} · {s.name}</button>)}
      <span className="small muted">Pick one, then click the {what} where it goes.</span>
    </div>
  );
}

function MapSection() {
  const O = useOrgLinks();
  const { hunt, set } = useDraft();
  const [mapPins] = usePinSize('builder');
  const [sel, setSel] = useState(hunt.stops[0].id);
  const idx = hunt.stops.findIndex((s) => s.id === sel);
  const style = E.venueMapStyle(hunt);
  const picker = (
    <select className="fld sm" style={{ width: 280 }} value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Checkpoint to place">
      {hunt.stops.map((s, i) => <option key={s.id} value={s.id}>{E.stopLabel(hunt, i)} · {s.name}</option>)}
    </select>
  );
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>How is this venue mapped?</h2>
        <div className="row wrap" role="radiogroup" aria-label="How this venue is mapped" style={{ gap: 10 }}>
          {E.VENUE_MAP_STYLES.map(([v, label, tip]) => (
            <label key={v} className={`choice-card${style === v ? ' on' : ''}`}>
              <input type="radio" name="venue-map" checked={style === v} onChange={() => set((h) => { h.venueMap = v; })} />
              <span><b>{label}</b><span className="small muted">{tip}</span></span>
            </label>
          ))}
        </div>
        <span className="small muted">The Games Master’s map and each checkpoint’s Placement tab follow this.{hunt.venueMap ? '' : ' (Chosen from what this hunt has: pick one to keep it.)'}</span>
      </section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Players’ screens</h2>
        <div className="row wrap" role="radiogroup" aria-label="How players’ phones look" style={{ gap: 10 }}>
          {E.PLAYER_THEMES.map(([v, label, tip]) => (
            <label key={v} className={`choice-card${E.playerThemeOf(hunt) === v ? ' on' : ''}`}>
              <input type="radio" name="player-theme" checked={E.playerThemeOf(hunt) === v} onChange={() => set((h) => { h.playerTheme = v; })} />
              <span><b>{label}</b><span className="small muted">{tip}</span></span>
            </label>
          ))}
        </div>
        <span className="small muted">Puzzles, mini-games and the finale keep their own colours. Players can change it for their own phone on the About tab.{hunt.playerTheme ? '' : ' (Chosen from the venue: outdoor for GPS, indoor otherwise. Pick one to keep it.)'}</span>
      </section>
      {style !== 'plan' && <section className="card r16">
        <div className="spread wrap">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Checkpoints on the map</h2>
          {picker}
        </div>
        <PlaceTray hunt={hunt} stops={E.offMap(hunt)} sel={sel} onPick={setSel} what="map" />
        <PinSizePicker view="builder" />
        <Suspense fallback={<div className="location-map" style={{ height: 460 }} />}>
          <LocationMap hunt={hunt} selectedId={sel} onSelect={setSel} height={460} pins={mapPins} />
        </Suspense>
        <div className="spread wrap" style={{ background: 'var(--paper)', borderRadius: 10, padding: '10px 12px' }}>
          <span style={{ fontSize: 14 }}><b style={{ fontWeight: 600 }}>GPS locations:</b> {hunt.stops.filter((s) => E.plannedGps(s)).length} of {hunt.stops.length} set{hunt.stops.some((s) => s.hotCold.enabled && !E.plannedGps(s)) ? ` · ${hunt.stops.filter((s) => s.hotCold.enabled && !E.plannedGps(s)).length} hot-or-cold checkpoints still need one` : ''}</span>
          <Link to={O.build('walk')} className="primary-sm">Walk the route</Link>
        </div>
        <GoogleMapsPanel hunt={hunt} />
        <span className="small muted">Each checkpoint’s Placement tab can also take a pasted map link, the place its photo was taken, or a reading from your phone at the spot.</span>
        <label className="row small" style={{ gap: 8, alignItems: 'flex-start', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <input type="checkbox" checked={!!hunt.trackTeams} onChange={(e) => set((h) => { if (e.target.checked) h.trackTeams = true; else delete h.trackTeams; })} style={{ marginTop: 3 }} />
          <span><b>Show where teams are on the Games Master’s map</b> <span className="muted">(off by default). For big outdoor trails: while a team plays, its phones share their location about once a minute, only with the Games Master. Players are told when they join and see a note while it’s on.</span></span>
        </label>
      </section>}
      {style === 'both' && <AlignCard hunt={hunt} set={set} />}
      {style !== 'gps' && <PlanCard hunt={hunt} set={set} sel={sel} setSel={setSel} picker={style === 'plan' ? picker : <span className="small muted">Placing {E.stopLabel(hunt, idx)} · {hunt.stops[idx]?.name}</span>} />}
    </Section>
  );
}

/** Optional rotated routes (routes.ts): each team starts at a different checkpoint on the same loop. */
function RoutesCard({ hunt, set }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void }) {
  const r = hunt.routes;
  const on = !!r?.rotate;
  const box = { width: 18, height: 18, accentColor: 'var(--green)' };
  const opt = (key: 'fixedFirst' | 'alternate', checked: boolean) => set((h) => {
    const next = { ...(h.routes ?? { rotate: true }) };
    if (checked) next[key] = true;
    else delete next[key];
    h.routes = next;
  });
  const loop = loopIndices(hunt);
  const lengths = on ? routeLengths(hunt) : null;
  const phased = on ? loop.filter((i) => hunt.stops[i].phaseId).map((i) => hunt.stops[i].name) : [];
  const fmt = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
  return (
    <section className="card r16">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Routes</h2>
      <label className="row" style={{ fontSize: 14, fontWeight: 600 }}>
        <input type="checkbox" checked={on} onChange={(e) => set((h) => { if (e.target.checked) h.routes = { ...(h.routes ?? {}), rotate: true }; else delete h.routes; })} style={box} />
        Start each team at a different checkpoint
      </label>
      <span className="small muted" style={{ lineHeight: 1.45 }}>
        Every team walks the same loop of checkpoints, in your list order, but joins it at a different point, so teams don’t follow each other or crowd one checkpoint. Each route is the same loop, so none is much longer than another.
        {' '}The finale stays last. Starts are shared out when the Games Master starts each wave; a team that joins later takes the least-used start.
      </span>
      {on && (
        <>
          <label className="row" style={{ fontSize: 14 }}>
            <input type="checkbox" checked={!!r?.fixedFirst} onChange={(e) => opt('fixedFirst', e.target.checked)} style={box} />
            Everyone starts at checkpoint 1 (e.g. a briefing point), then joins the loop
          </label>
          <label className="row" style={{ fontSize: 14 }}>
            <input type="checkbox" checked={!!r?.alternate} onChange={(e) => opt('alternate', e.target.checked)} style={box} />
            Send every other team round the loop the other way
          </label>
          <span className="small muted" style={{ lineHeight: 1.45 }}>
            {loop.length < 2 ? 'Add at least two checkpoints to the loop for routes to differ.'
              : !lengths ? `${loop.length} checkpoints in the loop. Set GPS on every checkpoint, or pins on a site plan, to compare route lengths.`
              : lengths.by === 'gps' ? `${loop.length} checkpoints in the loop. Routes run from ${fmt(lengths.shortest)} to ${fmt(lengths.longest)} as the crow flies${lengths.shortest ? ` (the longest is ${Math.round((lengths.longest / lengths.shortest - 1) * 100)}% longer)` : ''}. Order the list as a tidy loop to keep them close.`
              : `${loop.length} checkpoints in the loop. By the site-plan pins, the longest route is ${lengths.shortest ? Math.round((lengths.longest / lengths.shortest - 1) * 100) : 0}% longer than the shortest. Order the list as a tidy loop to keep them close.`}
          </span>
          <span className="small muted" style={{ lineHeight: 1.45 }}>
            Write each clue so it stands alone: teams reach the checkpoints in different orders, so no “after the last one”. Cryptex digits go on the wheels in your list order (Digit #1, #2, …), whichever order a team finds them in.
          </span>
          {phased.length > 0 && <span className="small" style={{ color: 'var(--brass-text)' }}>Check the phases: {phased.join(', ')} {phased.length === 1 ? 'has' : 'have'} opening times, and teams reach {phased.length === 1 ? 'it' : 'them'} at different times on a rotated route.</span>}
        </>
      )}
    </section>
  );
}

/** This game's settings pages (Builder → Settings), with the side menu's labels. */
const SETTINGS = [['settings', 'General'], ['features', 'Features'], ['scoring', 'Scoring & hints'], ['sharing', 'Sharing'], ['files', 'Files & versions']] as const;

function SettingsLayout({ children }: { children: ReactNode }) {
  const O = useOrgLinks();
  const hints = featuresOf(useDB().draft).hints;
  return (
    <div className="row" style={{ maxWidth: 1240, margin: '0 auto', alignItems: 'flex-start', gap: 0, flexWrap: 'wrap' }}>
      <nav aria-label="This game’s settings" className="col" style={{ flex: '0 0 210px', padding: '28px 0 0 28px', gap: 2 }}>
        <span className="eyebrow" style={{ marginBottom: 6 }}>This game’s settings</span>
        {SETTINGS.map(([k, label]) => (
          <NavLink key={k} to={O.build(k)} style={({ isActive }) => ({ padding: '8px 12px', borderRadius: 9, fontSize: 14, fontWeight: isActive ? 600 : 500, textDecoration: 'none', color: isActive ? 'var(--ink)' : 'var(--body)', background: isActive ? 'var(--tint)' : 'transparent' })}>
            {k === 'scoring' && !hints ? 'Scoring' : label}
          </NavLink>
        ))}
      </nav>
      <div style={{ flex: '1 1 600px', minWidth: 0 }}>{children}</div>
    </div>
  );
}

function useSettingField() {
  const { db, hunt, set } = useDraft();
  const txt = (label: string, v: string, fn: (h: Hunt, s: string) => void, flex?: string, placeholder?: string) => (
    <Field label={label} flex={flex}><input className="fld sm" value={v} placeholder={placeholder} onChange={(e) => set((h) => fn(h, e.target.value))} /></Field>
  );
  return { db, hunt, set, txt };
}

/** The hunt itself: what it's called, where, how players get in, the prize, and routes. */
function GeneralSettings() {
  const { hunt, set, txt } = useSettingField();
  const O = useOrgLinks();
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>General</h2>
        <div className="row wrap" style={{ gap: 16 }}>
          {txt('Title', hunt.title, (h, s) => { h.title = s; })}
          {txt('Venue', hunt.venue, (h, s) => { h.venue = s; })}
        </div>
        {txt('Prize message', hunt.prize, (h, s) => { h.prize = s; }, undefined, 'Shown when a team opens the cryptex')}
        <span className="small muted">Hosts, date, the hunt window and length are set on the day, in <Link to={O.gm('day')}>Games Master → Event day</Link>: no publish needed.</span>
        {featuresOf(hunt).starterKey && <div className="row wrap" style={{ gap: 16 }}>{txt('Starter key (4 letters)', hunt.starterKey, (h, s) => { h.starterKey = s.toUpperCase().slice(0, 4); }, '0 1 220px')}</div>}
        {featuresOf(hunt).starterKey && <StarterCard hunt={hunt} />}
      </section>
      <RoutesCard hunt={hunt} set={set} />
    </Section>
  );
}

/** How people get to this game: its link and QR, and who can open it (co-organisers). */
function SharingSettings() {
  return <Section><GameLinkCard /><PeopleCard /></Section>;
}

/** Hunt files in and out, and the published versions. */
function FilesSettings() {
  const { db } = useSettingField();
  const files = useHuntFiles();
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Import &amp; export</h2>
        <span className="small muted" style={{ lineHeight: 1.45 }}>A hunt file (JSON) contains the hunt design: checkpoints, clues, answers, hints, codes, challenges, scoring, phases, messages, site plan, pictures, setup plan and kit list. It never includes teams, players, scores, progress or scheduled announcements. Use it to back up, share with a co-organiser, or start a new game from it (Games → New game → A hunt file). Importing here replaces the draft, and optionally the setup plan and kit list; publish to make it live.</span>
        <div className="row wrap">
          <button className="ghost" disabled={files.exporting} onClick={() => void files.exportJson(true)}>Export whole game</button>
          <button className="ghost" disabled={files.exporting} onClick={() => void files.exportJson(false)}>Export hunt only</button>
          <button className="ghost" onClick={files.exportCsv}>Export checkpoints as CSV</button>
          <button className="primary-sm" onClick={files.pick}>Import hunt file…</button>
        </div>
        {files.ui}
      </section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Published versions</h2>
        {!db.versions.length && <span className="small muted">Not published yet.</span>}
        {db.versions.slice().reverse().map((v) => (
          <div key={v.version} className="spread" style={{ fontSize: 14 }}><span>v{v.version} · {v.hunt.title} · {v.hunt.stops.length} checkpoints</span><span className="muted">{new Date(v.publishedAt).toLocaleString()}</span></div>
        ))}
        <span className="small muted">Live play always runs against the latest published version. Versions never change once published.</span>
      </section>
    </Section>
  );
}

/**
 * The starter card: a QR of the join link with the key in it, so a phone's own
 * camera opens the hunt with the key filled in, and the in-game scanner reads it too.
 */
function StarterCard({ hunt }: { hunt: Hunt }) {
  const game = useOpenGame();
  const [note, setNote] = useState('');
  const db = useDB();
  const key = hunt.starterKey.toUpperCase();
  const url = `${location.origin}${starterPath(joinPath(game.slug), key)}`;
  const liveKey = db.versions.at(-1)?.hunt.starterKey.toUpperCase();
  if (key.length !== 4) return <span className="small muted">Set a 4-letter starter key to print a starter card.</span>;
  return (
    <div className="col" style={{ gap: 6 }}>
      {liveKey !== undefined && liveKey !== key && <span className="small err" role="alert">Players still need the published key <b>{liveKey || '(none)'}</b>. Publish to make {key} the key, before printing this card.</span>}
      <span className="small muted">Starter card: a QR that opens the hunt with the key <b style={{ color: 'var(--ink)', letterSpacing: '.08em' }}>{key}</b> already filled in. The printed key works too, scanned or typed.</span>
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="ghost" onClick={() => { if (!printQrCard({ title: hunt.title, url, lead: 'Scan to start the hunt', foot: `Or open the link and type the starter key ${key}.` })) setNote('Allow pop-ups to print the starter card.'); }}>Print starter card</button>
        <button className="ghost" onClick={() => void qrPngDataUrl(url, '#2F6B4F').then((d) => downloadDataUrl(`${game.slug}-starter-qr.png`, d), () => setNote('Could not make the PNG.'))}>Download PNG</button>
      </div>
      {note && <span className="small muted">{note}</span>}
    </div>
  );
}

/**
 * Undo and redo edits to the draft (also Ctrl/⌘+Z, Ctrl+Y / ⇧⌘Z outside text boxes), and a Reset menu:
 * throw away unpublished changes, or start this device's copy again from the hunt server.
 */
/**
 * Edits save as you go: this says so, beside Publish. "Saving…" while the draft is on its way to the
 * server, "Saved" (bold for a moment after each edit), or why it isn't.
 */
function SaveStatus({ savedAt, cloud }: { savedAt: number; cloud: ReturnType<typeof useCloudStatus> }) {
  const [fresh, setFresh] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 2000);
    return () => clearTimeout(t);
  }, [savedAt]);
  const [text, tone] = !cloud.cloud ? ['Saved on this device', 'ok']
    : cloud.signedOut ? ['Not saved: sign in again', 'warn']
    : cloud.conflict ? ['Not saved: someone else changed the draft', 'warn']
    : cloud.waiting && cloud.error ? ['Not saved yet: retrying', 'warn']
    : cloud.waiting ? ['Saving…', 'busy']
    : ['Saved', 'ok'];
  return (
    <span role="status" aria-live="polite" className="small" title={cloud.error ?? (cloud.lastSync ? `Saved to the server at ${new Date(cloud.lastSync).toLocaleTimeString()}. Edits save as you go; Publish makes them live.` : 'Edits save as you go; Publish makes them live.')}
      style={{ alignSelf: 'center', fontWeight: fresh || tone === 'warn' ? 650 : 500, color: tone === 'warn' ? 'var(--brass-text)' : tone === 'ok' ? 'var(--green)' : 'var(--muted)' }}>
      {tone === 'ok' ? '✓ ' : ''}{text}
    </span>
  );
}

function DraftUndo({ live, dirty, cloud }: { live: boolean; dirty: boolean; cloud: boolean }) {
  const h = useDraftHistory();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return; // their own undo
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoDraft(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoDraft(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const reload = async () => {
    if (!confirm('Reload this game from the hunt server? Its draft, versions, teams and setup come down fresh, and any changes on this device that haven’t reached the server yet are lost.')) return;
    setOpen(false);
    setBusy(true);
    const err = await reloadFromServer();
    setBusy(false);
    if (err) alert(`Couldn’t reload: ${err}`);
  };
  return (
    <span ref={box} className="row" style={{ gap: 4, position: 'relative' }}>
      <button className="mini" onClick={undoDraft} disabled={!h.undo} title="Undo the last change to the draft (Ctrl+Z)" aria-label="Undo">↶ Undo</button>
      <button className="mini" onClick={redoDraft} disabled={!h.redo} title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
      {(live || cloud) && <button className="mini" aria-expanded={open} aria-haspopup="menu" disabled={busy} onClick={() => setOpen(!open)}>{busy ? 'Reloading…' : 'Reset ▾'}</button>}
      {open && (
        <div role="menu" className="card r12 col" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, zIndex: 20, padding: 8, gap: 4, width: 300, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
          {live && <button role="menuitem" className="menu-item" disabled={!dirty} onClick={() => { if (confirm('Throw away every change since the last publish? You can undo this.')) { discardUnpublished(); setOpen(false); } }}>
            <b>Discard unpublished changes</b><span className="small muted">Back to the live version{dirty ? '' : ' (no changes)'}. Undo brings them back.</span>
          </button>}
          {cloud && <button role="menuitem" className="menu-item" onClick={reload}>
            <b>Reload from the hunt server</b><span className="small muted">Start this device’s copy again from the server, dropping anything not sent yet.</span>
          </button>}
        </div>
      )}
    </span>
  );
}

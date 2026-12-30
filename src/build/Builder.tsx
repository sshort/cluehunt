import { sameJson } from '../shared/sameJson';
import { GameHeader } from '../components/GameHeader';
import { SideTabs } from '../components/SideTabs';
import { buildStatus, saveState } from '../shared/headerStatus';
import { DeviceOnlyNote } from '../components/CloudStatus';
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { downloadDataUrl, printQrCard, qrPngDataUrl } from '../components/Qr';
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

import { useHuntFiles } from './ImportExport';
import { FeaturesSection, GameLinkCard } from './Games';
import { MiniGamesSection } from './MiniGames';
import { PuzzlesSection } from './Puzzles';
import { GoalSection } from './Goal';
import { IssuesSection } from './Issues';
import { huntIssues } from '../shared/issues';
import { PeopleCard } from './People';
import { PrintStudio } from './Print';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { discardUnpublished, getDB, liveHunt, redoDraft, reloadFromServer, undoDraft, useDraftHistory, publish, syncCloud, useCloudStatus, uid, useDB, useNow, useOpenGame } from '../shared/store';
import { api } from '../shared/api';

const LocationMap = lazy(() => import('./LocationMap'));
import { gameMessages, standardMessagesFor } from '../shared/messages';
import { useSiteMessages } from '../shared/siteMessages';
import { loopIndices, routeLengths } from '../shared/routes';
import { GoogleMapsPanel } from '../components/GoogleMapsPanel';
import { arrivalShort, Field } from './CheckpointFields';
import { StopsSection, usePhoneCheckpoint } from './CheckpointEditor';
import { listOf, TEAM_PARTS, teamPartsAt } from '../shared/teamParts';
import { useDraft } from './useDraft';
import { joinCodePrefix, MAX_CLUE_SETS, MAX_JOIN_CODES, newJoinCode, TEAM_SYMBOLS } from '../shared/clueSets';
import { storePicture } from '../shared/pictures';
import { TeamBadge } from '../components/TeamBadge';
import { JoinCodesTable } from './JoinCodes';
import type { ClueSet, Hunt, Phase, QuickMessage, QuickMessageFor, Stop, GeoAnchor } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

export function BuildHeader() {
  const O = useOrgLinks();
  const section = useParams().section ?? 'stops';
  const db = useDB();
  const live = db.versions[db.versions.length - 1];
  // Key order aside: the server stores the published version with its keys reordered.
  const dirty = useMemo(() => !live || !sameJson(live.hunt, db.draft), [db.draft, live]);
  const [flash, setFlash] = useState('');
  const f = featuresOf(db.draft);
  const issueCount = useMemo(() => huntIssues(db.draft, { setup: db.setup, slug: O.slug }).length, [db.draft, db.setup, O.slug]);
  const [publishing, setPublishing] = useState(false);
  const cloud = useCloudStatus();
  const demo = !!useOpenGame().cloud?.demo;
  // Only owners and editors open the Builder; the server refuses changes from anyone else.
  const canEdit = !cloud.cloud || cloud.role === 'owner' || cloud.role === 'editor';
  useUndoKeys(canEdit);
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
    <GameHeader
      app="build"
      issues={issueCount}
      status={flash ? [{ text: flash, tone: 'ok' }] : buildStatus(cloud, live?.version, dirty, demo)}
      statusTitle={saveTitle(cloud)}
      tools={<>
        {canEdit && <DraftUndo live={!!live} dirty={dirty} cloud={cloud.cloud} />}
        <Link to={O.build('playtest')} className="ghost">Preview</Link>
      </>}
      primary={canEdit && <button className="primary-sm" onClick={doPublish} disabled={!dirty || publishing} title={dirty ? 'Publish an immutable version for live play' : 'Nothing new to publish'}>Publish</button>}
      tabs={<SideTabs label="Hunt sections" className="tabs">
        {/* Mini-games opens from a checkpoint, and goes back there. */}
        <NavLink end to={O.build()} className={({ isActive }) => (isActive || section === 'minigames' ? 'active' : '')}>Checkpoints</NavLink>
        <NavLink to={O.build('goal')}>Goal</NavLink>
        <NavLink to={O.build('teams')}>Teams</NavLink>
        <NavLink to={O.build('puzzles')}>Puzzles</NavLink>
        {f.phases && <NavLink to={O.build('phases')}>Phases</NavLink>}
        <NavLink to={O.build('messages')}>Messages</NavLink>
        <NavLink to={O.build('map')}>Venue map</NavLink>
        <NavLink to={O.build('print')}>Print</NavLink>
        {issueCount > 0 && <NavLink to={O.build('issues')} className={({ isActive }) => `issues-tab${isActive ? ' active' : ''}`}>Issues · {issueCount}</NavLink>}
        <NavLink to={O.build('settings')} className={() => (SETTINGS.some(([k]) => k === section) ? 'active' : '')}>Settings</NavLink>
      </SideTabs>}
    />
    <StorageFullNote />
    <DeviceOnlyNote />
    </>
  );
}

export function Builder({ section: forced }: { section?: string } = {}) {
  const params = useParams();
  const O = useOrgLinks();
  const section = forced ?? params.section ?? 'stops';
  const db = useDB();
  const cloud = useCloudStatus();
  // One checkpoint on a phone takes the whole page, with its own bar.
  const phone = usePhoneCheckpoint() && section === 'stops';
  return (
    <div className="desk">
      {!phone && <BuildHeader />}
      {section === 'stops' && <StopsSection status={<SaveStatus savedAt={db.draftSavedAt} cloud={cloud} />} />}
      {section === 'quick' && <Navigate to={O.build()} replace />}
      {section === 'phases' && <PhasesSection />}
      {section === 'messages' && <MessagesSection />}
      {section === 'map' && <MapSection />}
      {section === 'event' && <Navigate to={O.gm('day')} replace />}
      {SETTINGS.some(([k]) => k === section) && <SettingsLayout section={section}>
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
 * sees differently is set on the checkpoint itself (CheckpointEditor.tsx). The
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
    <p className="muted" style={{ lineHeight: 1.5 }}>A team here is a version of the hunt plus the <b>join code</b> on its table card. Red and Blue can have their own clues, answers, physical puzzles, jigsaw pictures or photos to find: open a checkpoint, pick the team and give it its own part; anything else follows the default. Guests who scan Red’s card join Red together and play Red’s clues. No players here; they appear in the Games Master on the day.</p>
    <section className="card flush r16" aria-label="Builder teams">
      {!sets.length && <span className="small muted" style={{ display: 'block', padding: '16px 16px 4px' }}>No teams yet: everyone plays the same clues.</span>}
      {sets.length > 0 && <div className="scroll-x">
        <table>
          <thead><tr><th style={{ width: 56 }} /><th>Team</th><th>Own content</th><th>Join cards</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{sets.map((team) => {
            const custom = hunt.stops.filter((s) => teamPartsAt(s, team).length).length;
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
                const what = listOf(teamPartsAt(st, t).map((p) => TEAM_PARTS.find((x) => x.part === p)!.name));
                const missing = need && !(need === 'photo' ? t.overrides[st.id]?.photo?.target : t.overrides[st.id]?.sight?.refs.length);
                return <td key={t.id}><Link to={O.build()} onClick={() => openAt(t.id, st.id)} aria-label={`${t.name}’s version of ${st.name}`} style={{ textDecoration: 'none', color: missing ? 'var(--error)' : what ? 'var(--green-hover)' : 'var(--muted)', fontWeight: what || missing ? 600 : 400 }}>{missing ? `⚠ needs a ${need}` : what || '—'}</Link></td>;
              })}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>}
    {sets.length > 0 && <div className="note small" style={{ lineHeight: 1.5 }}>
      <span><b>What each team prints:</b> <Link to={`${O.build('print')}?tab=downloads`}>Print → Puzzle files</Link> (pick a team to see its pack). Your puzzles go to teams with <b>Made for</b> on <Link to={O.build('puzzles')}>Puzzles</Link>; the Christmas kit’s files are given to a team on their cards in Downloads.</span>
    </div>}
  </div>;
}

/** Venue map: the target circle of each checkpoint with hot or cold on, one at a time (drawn on the map as it changes). */
function TargetCircles({ hunt, set, sel, setSel }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void; sel: string; setSel: (id: string) => void }) {
  if (!featuresOf(hunt).hotCold) return null;
  const on = hunt.stops.filter((s) => s.hotCold.enabled);
  if (!on.length) return null;
  const stop = on.find((s) => s.id === sel);
  const m = stop?.hotCold.radiusM ?? 0;
  const change = (v: number) => set((h) => { const s = h.stops.find((x) => x.id === sel); if (s) s.hotCold.radiusM = v; });
  return (
    <div className="col" role="group" aria-label="Hot or cold target circles" style={{ gap: 10 }}>
      <b style={{ fontSize: 14, fontWeight: 600 }}>Hot or cold target circles</b>
      <div className="row wrap" style={{ gap: 6 }}>
        {on.map((s) => <button key={s.id} type="button" className={`chip${s.id === sel ? ' on' : ''}`} aria-pressed={s.id === sel} onClick={() => setSel(s.id)}>{E.stopLabel(hunt, hunt.stops.indexOf(s))} · {s.name}: {s.hotCold.radiusM} m{E.plannedGps(s) ? '' : ' ⚠'}</button>)}
      </div>
      {stop ? <>
        <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
          <input type="range" min={5} max={Math.max(150, m)} step={5} value={m} aria-label={`Target circle for ${stop.name}, metres`} onChange={(e) => change(+e.target.value)} style={{ flex: '1 1 200px', maxWidth: 420, accentColor: 'var(--green)' }} />
          <label className="row small" style={{ gap: 6 }}><input className="fld sm" type="number" min={5} max={500} aria-label="Metres" value={m || ''} onChange={(e) => change(Math.min(500, Math.max(0, Math.round(+e.target.value || 0))))} onBlur={() => { if (m < 5) change(5); }} style={{ width: 84 }} /> m</label>
        </div>
        <span className="small muted">{stop.name}: Cold over {m * 2} m, Warm within {m * 2} m, Hot within {m} m, In the area within {Math.round(m / 2)} m.</span>
        {!E.plannedGps(stop) && <span className="small err">{stop.name} has no real GPS location yet, so there’s no circle to draw and hot or cold can’t work there.</span>}
      </> : <span className="small muted">Pick one to change its circle.</span>}
    </div>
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
          A phase opens and closes a group of checkpoints by time. While it’s closed, its checkpoints show a message instead. Checkpoints in no phase are always open; Preview and test runs ignore phase times.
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
 * every checkpoint at once. An older hunt may still have different times: they stay until one is typed here.
 */
function UnlockAll({ hunt, set }: { hunt: Hunt; set: (fn: (h: Hunt) => void) => void }) {
  const on = hunt.stops.filter((s) => s.hotCold.enabled);
  const secs = [...new Set((on.length ? on : hunt.stops).map((s) => Math.round(s.hotCold.unlockMin * 60)))];
  return (
    <Field label="Unlocks after (s at a checkpoint)" flex="0 1 220px">
      <input className="fld sm" type="number" min={0} step={5} value={secs.length === 1 ? secs[0] : ''} placeholder={secs.length > 1 ? 'Varies: type to set all' : undefined}
        onChange={(e) => set((h) => { const m = Math.max(0, +e.target.value || 0) / 60; h.stops.forEach((s) => { s.hotCold.unlockMin = m; }); })} />
      <span className="small muted">For every checkpoint{secs.length > 1 ? `: now ${secs.sort((a, b) => a - b).join(', ')} s at different ones` : ''}.</span>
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
  // Starts at the checkpoint last open in the Builder.
  const [sel, setSel] = useState(() => hunt.stops.find((s) => s.id === sessionStorage.getItem('cluehunt.build.sel'))?.id ?? hunt.stops[0].id);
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
        <TargetCircles hunt={hunt} set={set} sel={sel} setSel={setSel} />
        <GoogleMapsPanel hunt={hunt} />
        <span className="small muted">Each checkpoint’s Placement tab can also take a pasted map link, the place its photo was taken, or a reading from your phone at the spot.</span>
        <label className="row small" style={{ gap: 8, alignItems: 'flex-start', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <input type="checkbox" checked={!!hunt.trackTeams} onChange={(e) => set((h) => { if (e.target.checked) h.trackTeams = true; else delete h.trackTeams; })} style={{ marginTop: 3 }} />
          <span><b>Show where teams are on the Games Master’s map</b> <span className="muted">(off by default). For big outdoor trails: while a team plays, its phones share their location about once a minute, only with the Games Master. Players are told when they join and see a note while it’s on.</span></span>
        </label>
        <WhereAllowed on={!!hunt.trackTeams} />
      </section>}
      {style === 'plan' && featuresOf(hunt).hotCold && hunt.stops.some((s) => s.hotCold.enabled) && <section className="card r16"><TargetCircles hunt={hunt} set={set} sel={sel} setSel={setSel} /></section>}
      {style === 'both' && <AlignCard hunt={hunt} set={set} />}
      {style !== 'gps' && <PlanCard hunt={hunt} set={set} sel={sel} setSel={setSel} picker={style === 'plan' ? picker : <span className="small muted">Placing {E.stopLabel(hunt, idx)} · {hunt.stops[idx]?.name}</span>} />}
    </Section>
  );
}

/** The young people setting: phones share where they are only once an organisation admin has said why. */
function WhereAllowed({ on }: { on: boolean }) {
  const game = useOpenGame();
  const young = game.cloud?.young;
  const [error, setError] = useState('');
  if (!young || (!on && young.whereOk === null)) return null;
  const set = (reason: string | null) => void api.allowWhere(game.slug, reason).then(() => { setError(''); return syncCloud(game.id); }, (e) => setError((e as Error).message));
  const ask = () => {
    const reason = prompt('Why does this hunt need to share where young people are? The organisation’s Activity will show it.');
    if (reason !== null) set(reason);
  };
  return <div className="note small col" style={{ gap: 8, lineHeight: 1.45 }} role="note">
    {young.whereOk === null
      ? <span>Phones <b>won’t share</b> where they are yet. Your organisation has the young people setting on, so {young.admin ? 'allow it here and say why' : 'one of its admins must allow it here first'}.</span>
      : <span>Allowed by an organisation admin: “{young.whereOk}”</span>}
    {young.admin && <button type="button" className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => (young.whereOk === null ? ask() : set(null))}>{young.whereOk === null ? 'Allow location sharing' : 'Stop allowing it'}</button>}
    {error && <span className="err" role="alert">{error}</span>}
  </div>;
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

/** When a settings page's changes reach players (Files & versions says so itself). */
const SETTINGS_WHEN: Record<string, string> = {
  settings: 'Players get changes on this page when you publish.',
  features: 'Players get changes on this page when you publish.',
  scoring: 'Players get changes on this page when you publish.',
  sharing: 'Changes on this page happen straight away, without publishing.',
};

function SettingsLayout({ section, children }: { section: string; children: ReactNode }) {
  const when = SETTINGS_WHEN[section];
  const O = useOrgLinks();
  const hints = featuresOf(useDB().draft).hints;
  return (
    <div className="settings-layout">
      <SideTabs label="This game’s settings" className="settings-nav">
        <span className="eyebrow">This game’s settings</span>
        {SETTINGS.map(([k, label]) => (
          <NavLink key={k} to={O.build(k)}>
            {k === 'scoring' && !hints ? 'Scoring' : label}
          </NavLink>
        ))}
      </SideTabs>
      <div className="settings-page">
        {when && <p className="settings-when">{when}</p>}
        {children}
      </div>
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
  return (
    <Section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>General</h2>
        <div className="row wrap" style={{ gap: 16 }}>
          {txt('Title', hunt.title, (h, s) => { h.title = s; })}
          {txt('Venue', hunt.venue, (h, s) => { h.venue = s; })}
        </div>
        {txt('Prize message', hunt.prize, (h, s) => { h.prize = s; }, undefined, 'Shown when a team opens the cryptex')}
        {featuresOf(hunt).starterKey && <div className="row wrap" style={{ gap: 16 }}>{txt('Starter key (4 letters)', hunt.starterKey, (h, s) => { h.starterKey = s.toUpperCase().slice(0, 4); }, '0 1 220px')}</div>}
        {featuresOf(hunt).starterKey && <StarterCard hunt={hunt} />}
      </section>
      <SetElsewhere />
      <RoutesCard hunt={hunt} set={set} />
    </Section>
  );
}

/** This game's settings that live on other pages, so Settings is the one place to start looking. */
function SetElsewhere() {
  const O = useOrgLinks();
  const db = useDB();
  const game = useOpenGame();
  const f = featuresOf(db.draft);
  const rows: { to: string; label: string; what: string; now?: string }[] = [
    { to: O.gm('day'), label: 'Event day', what: 'Hosts, date, start and end times, hunt length, waves, and when the top three are hidden. Players get these straight away, without publishing.', now: E.daySummary(E.eventDay(liveHunt(db), db.events)) },
    { to: O.build('goal'), label: 'Goal', what: 'How the game ends: the lock, its digits, or a word to collect.' },
    { to: O.build('teams'), label: 'Teams', what: 'Team names, symbols and join codes.' },
    ...(f.phases ? [{ to: O.build('phases'), label: 'Phases', what: 'When groups of checkpoints open and close.' }] : []),
    { to: O.build('messages'), label: 'Messages', what: 'Ready-made messages for the Games Master to send.' },
    ...(f.hotCold ? [{ to: O.build('map'), label: 'Venue map', what: 'The size of each hot-or-cold circle.' }] : []),
    ...(game.cloud ? [{ to: `/games/${encodeURIComponent(game.slug)}`, label: 'Game page', what: 'Tags for finding this game in your list. Owners can delete it there.' }] : []),
  ];
  return (
    <section className="card r16" aria-label="Set on other pages">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Set on other pages</h2>
      <div className="col" style={{ gap: 0 }}>
        {rows.map((r, i) => (
          <Link key={r.label} to={r.to} className="set-elsewhere" style={{ borderTop: i ? '1px solid var(--line)' : 0 }}>
            <b>{r.label}</b>
            <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
              <span>{r.what}</span>
              {r.now && <span className="small muted">Now: {r.now}</span>}
            </span>
            <span aria-hidden>→</span>
          </Link>
        ))}
      </div>
    </section>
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
const saveTitle = (cloud: ReturnType<typeof useCloudStatus>) =>
  cloud.error ?? `${cloud.lastSync ? `Saved to the server at ${new Date(cloud.lastSync).toLocaleTimeString()}. ` : ''}Edits save as you go; Publish makes them live.`;

function SaveStatus({ savedAt, cloud }: { savedAt: number; cloud: ReturnType<typeof useCloudStatus> }) {
  const [fresh, setFresh] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 2000);
    return () => clearTimeout(t);
  }, [savedAt]);
  const { text, tone } = saveState(cloud);
  const trouble = tone === 'warn' || tone === 'bad';
  return (
    <span role="status" aria-live="polite" className="small" title={saveTitle(cloud)}
      style={{ alignSelf: 'center', fontWeight: fresh || trouble ? 650 : 500, color: trouble ? 'var(--brass-text)' : tone === 'ok' ? 'var(--green)' : 'var(--muted)' }}>
      {tone === 'ok' ? '✓ ' : ''}{text}
    </span>
  );
}

/** Ctrl/⌘+Z and Ctrl+Y / ⇧⌘Z step through edits to the draft, outside text boxes (which have their own undo). */
function useUndoKeys(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoDraft(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoDraft(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [on]);
}

function DraftUndo({ live, dirty, cloud }: { live: boolean; dirty: boolean; cloud: boolean }) {
  const h = useDraftHistory();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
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
        <div role="menu" className="card r12 col draft-reset" style={{ position: 'absolute', top: '100%', marginTop: 6, zIndex: 20, padding: 8, gap: 4, width: 300, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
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

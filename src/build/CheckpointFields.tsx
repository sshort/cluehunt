// The checkpoint editor's own fields: name and place, code, tags, mini-game, GPS and hot or cold. The
// page that lays them out as steps, and each team's version, are in CheckpointEditor.tsx.
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FloorPlan } from '../components/FloorPlan';
import { Qr, tagUrl } from '../components/Qr';
import { usePinSize } from '../components/SiteMap';
import { ChallengeWidget } from '../play/Challenge';
import { useOrgLinks } from '../play/GameRoutes';
import { CHALLENGE_KINDS, challengeName, defaultChallenge, marbleSpeed, marbleSpeedLabel } from '../shared/challenges';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { mapsPointUrl } from '../shared/gmaps';
import { parseLocation } from '../shared/locate';
import { lockType } from '../shared/locks';
import { getDB, setStopGps, syncCloud, useDB, useOpenGame } from '../shared/store';
import { canTag, madeTag, needsTag, sameCode, tagKinds } from '../shared/tags';
import type { Hunt, Stop, StopType } from '../shared/types';
import { CipherDialFields } from './ChallengeFields';
import { GamePicker } from './GamePicker';
import { notePhotoPlace, PhotoPlaceOffer } from './photoPlace';
import { PictureField } from './PictureField';

const LocationMap = lazy(() => import('./LocationMap'));

export type Edit = (fn: (s: Stop) => void) => void;

export function Field({ label, children, flex }: { label: string; children: ReactNode; flex?: string }) {
  return <label className="lbl" style={flex ? { flex } : undefined}>{label}{children}</label>;
}

/** When players see a checkpoint's instruction, so organisers write it for that moment. */
export function instructionWhen(stop: Stop): string {
  if (stop.type === 'Lockbox') return stop.lock ? `Shown above the button to their ${stop.opensWith === 'word' ? 'letters' : 'digits'} for the ${lockType(stop.lock).name}.` : 'Shown above the Open the cryptex button.';
  const before = stop.type === 'Live staff' ? 'Shown with the clue, so say how to get the password, and again ' : stop.type === 'Hidden cache' ? 'Shown with the clue, so say how to get at the code, and again ' : 'Shown ';
  return stop.answer || stop.challenge
    ? `${before}once they’ve found it${stop.challenge ? ' and solved the puzzle' : ''}${stop.answer ? ', above the answer box' : ''}.`
    : `${before}on the Found message: finding this checkpoint solves it.`;
}

export const isFinale = (hunt: Hunt, stop: Stop) => hunt.stops[E.finaleIndex(hunt)]?.id === stop.id;
export const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** How players prove they're at the checkpoint. "none": nothing to check, it's done on the phone (Clue and Mini-game types). */
export type Arrival = Exclude<StopType, 'Clue' | 'Mini-game' | 'Lockbox'> | 'none';
export const ARRIVALS: { value: Arrival; label: string; about: string }[] = [
  { value: 'QR', label: 'Scan a QR code', about: 'A printed QR card at the spot.' },
  { value: 'NFC', label: 'Tap an NFC tag', about: 'A tag hidden in the decor; phones tap it.' },
  { value: 'QR + NFC', label: 'QR code or NFC tag', about: 'Either works: a QR plaque with a tag behind it.' },
  { value: 'Live staff', label: 'Password from staff', about: 'A briefed person gives a password; players type it.' },
  { value: 'Hidden cache', label: 'Code in a hidden cache', about: 'A container with a code (or QR card) inside.' },
  { value: 'Photo', label: 'Find a photo', about: 'Point the camera at the right picture among decoys.' },
  { value: 'Sight', label: 'Recognise a real thing', about: 'Point the camera at a sculpture, building, tree or sign.' },
  { value: 'none', label: 'No check', about: 'Nothing at the spot: it’s all done on the phone, from the clue.' },
];
export const arrivalOf = (stop: Stop): Arrival | 'finale' => (stop.type === 'Lockbox' ? 'finale' : stop.type === 'Clue' || stop.type === 'Mini-game' ? 'none' : stop.type);
export function arrivalShort(stop: Stop): string {
  const a = arrivalOf(stop);
  return a === 'finale' ? 'Finale' : a === 'none' ? 'No check' : { QR: 'QR scan', NFC: 'NFC tap', 'QR + NFC': 'QR or NFC', 'Live staff': 'Staff password', 'Hidden cache': 'Hidden cache', Photo: 'Photo', Sight: 'Sight' }[a];
}

/** Name, place, area and minutes (and its phase, set on Phases): one line that opens to edit. Shared by every team's version. */
export function BasicsStrip({ stop, hunt, edit }: { stop: Stop; hunt: Hunt; edit: Edit }) {
  const O = useOrgLinks();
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
      </div>
      {f.phases && <span className="small muted">{phase ? <>Phase: <b>{phase.name}</b> ({E.describeSchedule(phase)}).</> : 'In no phase: always active.'} Change it on <Link to={O.build('phases')}>Phases</Link>.</span>}
      <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(false)}>Done</button>
    </div>
  );
}

/** The checkpoint's code: what players type, what its QR code and NFC tag open, and the Games Master's fallback. */
export function CodeField({ stop, edit, hunt }: { stop: Stop; edit: Edit; hunt: Hunt }) {
  const twin = sameCode(hunt, stop);
  const a = arrivalOf(stop);
  const typed = a === 'Live staff' || a === 'Hidden cache';
  return (
    <Field label={a === 'Live staff' ? 'Password the staff member gives' : a === 'Hidden cache' ? 'Code inside the cache' : 'Manual code'}>
      <input className="fld sm" value={stop.code} style={{ letterSpacing: '.06em', maxWidth: 320 }} onChange={(e) => edit((s) => { s.code = e.target.value.toUpperCase(); })} />
      {twin && <span className="small err" role="alert">{twin.name} has this code too. Each checkpoint needs its own: a scan only opens the first.</span>}
      {!stop.code.trim() && <span className="small err" role="alert">Every checkpoint needs a code.</span>}
      <span className="small muted">{typed ? 'Players type this on their clue screen. Say how to get it in the clue.'
        : a === 'none' || a === 'finale' ? 'Not needed here: only a Games Master fallback.'
        : 'Players can type this if scanning fails. It’s also in the QR code and tag link, so changing it means printing and writing them again.'}</span>
    </Field>
  );
}

/** Where a checkpoint's QR card and NFC tag come from, and whether they're made; or why it has none. */
export function TagsHere({ stop }: { stop: Stop }) {
  const O = useOrgLinks();
  const slug = useOpenGame().slug;
  const db = useDB();
  const kinds = tagKinds(db.draft).filter((k) => canTag(db.draft, stop, k));
  const say = (text: ReactNode) => <span className="small muted" style={{ lineHeight: 1.45 }}>{text}</span>;
  if (isFinale(db.draft, stop)) return say('Players open the lock from the final clue, once they’ve finished the other checkpoints: there’s nothing to scan and no tag to print.');
  if (stop.type === 'Live staff') return say('Brief the staff member with this password. There’s no QR code or tag to print.');
  if (!kinds.length) return say(<>Players type the code on the Scan screen, or open <b style={{ color: 'var(--ink)' }}>{tagUrl(slug, stop.code)}</b>.</>);
  return (
    <div className="note" style={{ alignItems: 'center' }}>
      <span className="grow col" style={{ gap: 2 }}>
        {kinds.map((k) => {
          const made = madeTag(db.setup, slug, stop, k);
          const what = k === 'qr' ? 'QR card' : 'NFC tag';
          return <span key={k}><b>{what}:</b> {!made ? (needsTag(db.draft, stop, k) ? `not marked as ${k === 'qr' ? 'printed' : 'written'} yet` : 'optional here, as a backup')
            : made.old ? <span className="err">made with an old code, so it won’t work: {k === 'qr' ? 'print' : 'write'} it again</span>
            : `${k === 'qr' ? 'printed' : 'written'} ${new Date(made.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}</span>;
        })}
      </span>
      <Link className="ghost sm" to={`${O.build('print')}?tab=tags`}>Print → Tags</Link>
    </div>
  );
}

/** A checkpoint's mini-game: which one, its settings, and a copy to try. */
/** `onNone`: it was removed, or none was chosen. `locked`: a team's own, which it can change but not remove. */
export function ChallengeEditor({ stop, edit, locked, whose, onNone }: { stop: Stop; edit: Edit; locked?: boolean; whose?: ReactNode; onNone?: () => void }) {
  const c = stop.challenge;
  const [picking, setPicking] = useState(!c);
  const picked = useRef(!!c);
  const [preview, setPreview] = useState(0);
  const [solved, setSolved] = useState(false);
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(+v || lo)));
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="cp-part-head"><h3>{c ? challengeName(c.kind) : 'Mini-game'}</h3><span className="cp-whose">{whose}
        <button type="button" className="linklike cp-link" onClick={() => setPicking(true)}>{c ? 'Change game' : 'Choose a mini-game'}</button>
        {c && !locked && <button type="button" className="linklike cp-link" onClick={() => { edit((s) => { s.challenge = undefined; }); onNone?.(); }}>Remove</button>}
      </span></div>
      {picking && <GamePicker now={c?.kind} seedKey={stop.code} title={stop.name} onClose={() => { setPicking(false); if (!picked.current) onNone?.(); }}
        onPick={(kind) => { picked.current = true; setSolved(false); edit((s) => { s.challenge = defaultChallenge(kind); }); }} />}
      <span className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>{stop.type === 'Mini-game' || stop.type === 'Clue' ? 'Players open it from their clue. Solving it completes the checkpoint' + (stop.answer ? ', then they answer.' : '.') : `It opens once they’ve arrived. They solve it before the checkpoint counts${stop.answer ? ' and they can answer' : ''}.`}</span>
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
                <PictureField label="Picture (blank for a generated one)" value={c.image} maxSide={1200} onChange={(url) => edit((s) => { s.challenge!.image = url; })} />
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

/** Hot or cold on or off for this checkpoint, and what it's set to: the unlock time is on Scoring, the circle on Venue map. */
function HotColdHere({ stop, hunt, edit }: { stop: Stop; hunt: Hunt; edit: Edit }) {
  const O = useOrgLinks();
  const hc = stop.hotCold;
  return (
    <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
      <label className="row" style={{ fontSize: 14, fontWeight: 600 }}>
        <input type="checkbox" checked={hc.enabled} onChange={(e) => edit((s) => { s.hotCold.enabled = e.target.checked; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
        Hot or cold for this checkpoint
      </label>
      {hc.enabled
        ? <span className="small muted">Unlocks after {unlockText(stop)} here (<Link to={O.build('scoring')}>change for every checkpoint</Link>), with a {hc.radiusM} m target circle (<Link to={O.build('map')}>change on the map</Link>).</span>
        : <span className="small muted">A GPS {hunt.hotColdView === 'radar' ? 'radar' : 'meter'} that helps players close in on the spot. For outdoor checkpoints.</span>}
      {hc.enabled && !E.plannedGps(stop) && <div className="err">Hot or cold needs a real GPS location. Set it above or on the route walk{E.stopGps(stop) ? ' (the current one is only an estimate from the site plan)' : ''}.</div>}
    </div>
  );
}

const unlockText = (stop: Stop) => { const s = Math.round(stop.hotCold.unlockMin * 60); return s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`; };

/** Where it's hidden, for whoever sets it up and the Games Master. */
export function SpotFields({ stop, edit }: { stop: Stop; edit: Edit }) {
  return (
    <>
      <Field label="“Find me” description"><input className="fld sm" value={stop.findMe} onChange={(e) => edit((s) => { s.findMe = e.target.value; })} /></Field>
      <PictureField label="Photo of the spot (organisers only: players never see it)" value={stop.spotPhoto} allowUrl={false} maxSide={1280} onFile={(f) => void notePhotoPlace(stop.id, f, 'spot photo')} onChange={(url) => edit((s) => { if (url) s.spotPhoto = url; else delete s.spotPhoto; })} />
      <Field label="Backup spot"><input className="fld sm" value={stop.backupSpot} placeholder="If this spot is unavailable" onChange={(e) => edit((s) => { s.backupSpot = e.target.value; })} /></Field>
    </>
  );
}

/** Where it is: its pin on the site plan, its GPS location, and hot or cold. */
export function MapFields({ stop, edit, hunt }: { stop: Stop; edit: Edit; hunt: Hunt }) {
  const [builderPins] = usePinSize('builder');
  const mapStyle = E.venueMapStyle(hunt);
  const [floor, setFloor] = useState(() => E.floorOf(hunt, stop));
  const [floorFor, setFloorFor] = useState(stop.id);
  if (floorFor !== stop.id) { setFloorFor(stop.id); setFloor(E.floorOf(hunt, stop)); }
  return (
    <>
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
      {featuresOf(hunt).hotCold && <HotColdHere stop={stop} hunt={hunt} edit={edit} />}
    </>
  );
}

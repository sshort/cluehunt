// Builder → checkpoint → Sight: the reference views the camera must recognise (1–4,
// ideally from different sides, taken where players will stand), the ghost outline, how
// strict the match is, how near players must be, and a live "Try it" meter for tuning on
// site. Reference photos stay with organisers; players' phones get only the fingerprints.
import { useRef, useState } from 'react';
import { getEmbedder, loadImage } from '../components/embedder';
import { SightScanner } from '../components/SightScanner';
import { plannedGps } from '../shared/engine';
import { storePicture } from '../shared/pictures';
import { encodeEmbedding, SIGHT_DEFAULTS, SIGHT_FP } from '../shared/sight';
import { traceGhost } from '../components/ghost';
import { withRivals } from '../shared/clueSets';
import { puzzleFor } from '../shared/puzzles';
import { puzzlePicture } from '../shared/sightPuzzle';
import { PictureTest } from './PictureTest';
import { notePhotoPlace, PhotoPlaceOffer } from './photoPlace';
import { referenceViews } from '../components/sightViews';
import { api } from '../shared/api';
import { getDB, openGame, saveDraft } from '../shared/store';
import type { Hunt, SightRef, SightStop, Stop } from '../shared/types';

/**
 * A reference photo, ready to fingerprint. A web picture whose site doesn't let the browser read it
 * (no CORS header) is fetched by the hunt server and stored as one of the game's own pictures, so
 * `photo` comes back as the address to keep.
 */
async function readablePhoto(photo: string): Promise<{ img: HTMLImageElement; photo: string }> {
  try {
    return { img: await loadImage(photo), photo };
  } catch {
    // fall through: say why, or fetch it another way
  }
  if (photo.startsWith('/api/media/')) throw new Error('This photo isn’t on the hunt server (it may have come from a hunt file made on another server). Remove the view and add the photo again.');
  if (!/^https?:\/\//.test(photo)) throw new Error('Couldn’t load that picture.');
  const meta = openGame();
  if (!meta.cloud) throw new Error('That picture’s site doesn’t let the Builder read it. Save the picture and upload it instead.');
  let blob: Blob;
  try {
    blob = await api.webPicture(meta.slug, photo);
  } catch (e) {
    throw new Error(`Couldn’t fetch the picture from its site: ${e instanceof Error ? e.message : 'unknown error'} Save it and upload it instead.`);
  }
  const stored = await storePicture(blob, 1280);
  return { img: await loadImage(stored), photo: stored };
}

/** A reference photo's fingerprints: the photo as it is, then its other views. */
async function fingerprint(img: HTMLImageElement): Promise<Pick<SightRef, 'emb' | 'zoom' | 'fp'>> {
  const embedder = await getEmbedder();
  return { emb: encodeEmbedding(embedder.embed(img)), zoom: referenceViews(img).map((c) => encodeEmbedding(embedder.embed(c))), fp: SIGHT_FP };
}

/**
 * Reference photos fingerprinted again where they're older than SIGHT_FP. Each on its own: one photo
 * that can't be read doesn't stop the others (`failed` says which, by view number).
 */
export async function freshFingerprints(refs: SightRef[]): Promise<{ refs: SightRef[]; failed: string[] }> {
  const done = new Map<string, Awaited<ReturnType<typeof fingerprint>> & { photo: string }>();
  const failed: string[] = [];
  for (const [i, r] of refs.entries()) {
    if (!r.photo || r.fp === SIGHT_FP || done.has(r.photo)) continue;
    try {
      const { img, photo } = await readablePhoto(r.photo);
      done.set(r.photo, { ...(await fingerprint(img)), photo });
    } catch (e) {
      failed.push(`View ${i + 1}: ${e instanceof Error ? e.message : 'couldn’t load it.'}`);
    }
  }
  return { refs: refs.map((r) => (r.photo && done.has(r.photo) ? { ...r, ...done.get(r.photo)! } : r)), failed };
}

/** A reference view from a picture: its fingerprints and the photo to keep, and its outline (for a first view). */
export async function viewFromPicture(url: string): Promise<{ ref: Pick<SightRef, 'emb' | 'zoom' | 'fp' | 'photo'>; ghost: string }> {
  const { img, photo } = await readablePhoto(url);
  return { ref: { ...(await fingerprint(img)), photo }, ghost: traceGhost(img) };
}

const MAX_REFS = 4;
const EMPTY: SightStop = { refs: [], showGhost: true, threshold: SIGHT_DEFAULTS.threshold, radiusM: SIGHT_DEFAULTS.radiusM };

/** `teamId`: edit that Builder team's own sight for this checkpoint instead of the default. */
export function SightTab({ stop, hunt, teamId }: { stop: Stop; hunt: Hunt; teamId?: string }) {
  const sight = stop.sight ?? EMPTY;
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [trying, setTrying] = useState(false);
  const [seen, setSeen] = useState(0);
  // Read the latest draft: an upload or fingerprint lands later and mustn't undo other edits.
  const setSight = (fn: (s: SightStop) => void) => {
    const next = structuredClone(getDB().draft);
    const s = teamId ? next.clueSets?.find((x) => x.id === teamId)?.overrides[stop.id] : next.stops.find((x) => x.id === stop.id);
    if (!s) return;
    s.sight = structuredClone(s.sight ?? EMPTY);
    fn(s.sight);
    saveDraft(next);
  };

  /** Add a view from a picture: store the photo (organisers only), fingerprint it, and trace the ghost from the first. */
  const addFrom = async (photoUrl: string, fromPuzzle?: SightRef['fromPuzzle']) => {
    setBusy('Recognising the picture… (the first time loads about 8 MB)');
    try {
      const { img, photo } = await readablePhoto(photoUrl);
      const fp = await fingerprint(img);
      const d = getDB().draft;
      const first = !(teamId ? d.clueSets?.find((x) => x.id === teamId)?.overrides[stop.id] : d.stops.find((x) => x.id === stop.id))?.sight?.ghost;
      const ghost = first ? traceGhost(img) : undefined;
      setSight((s) => {
        if (s.refs.length >= MAX_REFS) return;
        s.refs.push({ ...fp, photo, ...(fromPuzzle ? { fromPuzzle } : {}) });
        if (ghost) s.ghost = ghost;
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t use that picture.');
    } finally {
      setBusy('');
    }
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    void notePhotoPlace(stop.id, f, 'reference photo');
    setErr('');
    setBusy('Saving the photo…');
    try {
      await addFrom(await storePicture(f, 1280));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t add that photo.');
      setBusy('');
    } finally {
      if (file.current) file.current.value = '';
    }
  };
  const remove = (i: number) => setSight((s) => {
    s.refs.splice(i, 1);
    if (i === 0) delete s.ghost; // the outline was traced from this one
  });
  const retrace = async () => {
    const first = sight.refs[0]?.photo;
    if (!first) return;
    try {
      const ghost = traceGhost((await readablePhoto(first)).img);
      setSight((s) => { s.ghost = ghost; });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t trace the outline.');
    }
  };
  // Views fingerprinted before the square views (SIGHT_FP) match tilted or distant views less well.
  const stale = sight.refs.filter((r) => r.photo && r.fp !== SIGHT_FP).length;
  const refresh = async () => {
    setErr('');
    setBusy('Updating the fingerprints… (the first time loads about 8 MB)');
    try {
      const { refs, failed } = await freshFingerprints(sight.refs);
      setSight((s) => { s.refs = refs; });
      if (failed.length) setErr(failed.join(' '));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t update the fingerprints.');
    } finally {
      setBusy('');
    }
  };
  const spotUsed = !!stop.spotPhoto && sight.refs.some((r) => r.photo === stop.spotPhoto);
  // The picture puzzle this version plays here (a jigsaw, or a tangram with a picture): once assembled, its picture is what the camera sees.
  const puzzle = puzzleFor(hunt, stop.id, teamId ?? '');
  const picture = puzzlePicture(puzzle);
  const pictureUsed = !!picture && sight.refs.some((r) => r.fromPuzzle?.id === puzzle!.id && r.fromPuzzle.picture === picture);
  const baseStop = hunt.stops.find((s) => s.id === stop.id) ?? stop;

  return (
    <>
      <span className="small muted" style={{ lineHeight: 1.5 }}>
        Players find this checkpoint by pointing their camera at it: a sculpture, building, tree or sign. Take 1–4 reference photos <b>from where players will stand</b>, ideally from different sides. The photos stay with organisers; players’ phones get only a fingerprint of each, and an outline of the first to line their view up with.
      </span>

      <div className="row wrap" style={{ gap: 12 }}>
        {sight.refs.map((r, i) => (
          <figure key={i} className="col" style={{ gap: 6, margin: 0, width: 150 }}>
            {r.photo ? <img src={r.photo} alt={`Reference view ${i + 1}`} style={{ width: 150, height: 112, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)' }} />
              : <div style={{ width: 150, height: 112, borderRadius: 10, background: 'var(--paper)' }} />}
            <figcaption className="small muted">View {i + 1}{i === 0 && sight.ghost ? ' · outline' : ''}{r.fromPuzzle ? ` · ${r.fromPuzzle.id === puzzle?.id && r.fromPuzzle.picture === picture ? `${puzzle!.name}’s picture` : 'an older puzzle picture'}` : ''}</figcaption>
            <button className="mini" style={{ color: 'var(--error)', alignSelf: 'flex-start' }} onClick={() => remove(i)}>Remove</button>
          </figure>
        ))}
        {sight.ghost && (
          <figure className="col" style={{ gap: 6, margin: 0, width: 150 }}>
            <img src={sight.ghost} alt="Outline players see" style={{ width: 150, height: 112, objectFit: 'cover', borderRadius: 10, background: '#2B302D' }} />
            <figcaption className="small muted">The outline players see</figcaption>
            <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => void retrace()}>Trace again</button>
          </figure>
        )}
      </div>

      {stale > 0 && (
        <div className="note" role="status">
          <span><b>Recognition has improved.</b> Update {stale === 1 ? 'this view’s fingerprint so the camera matches it when it’s' : `these ${stale} views’ fingerprints so the camera matches them when they’re`} tilted, further away or a different shape, then publish.</span>
          <button className="mini" disabled={!!busy} onClick={() => void refresh()}>Update fingerprints</button>
        </div>
      )}

      <PhotoPlaceOffer stop={stop} />
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="ghost" disabled={!!busy || sight.refs.length >= MAX_REFS} onClick={() => file.current?.click()}>{sight.refs.length ? '+ Take another view' : '+ Take a reference photo'}</button>
        {picture && !pictureUsed && sight.refs.length < MAX_REFS && <button className="ghost" disabled={!!busy} title="Its assembled picture is what players point the camera at. If its picture changes, Builder → Issues says so and updates this view." onClick={() => { setErr(''); void addFrom(picture, { id: puzzle!.id, picture }); }}>Use {puzzle!.name}’s picture</button>}
        {stop.spotPhoto && !spotUsed && sight.refs.length < MAX_REFS && <button className="ghost" disabled={!!busy} onClick={() => { setErr(''); void addFrom(stop.spotPhoto!); }}>Use the spot photo</button>}
        {sight.refs.length > 0 && <button className="ghost" onClick={() => setTrying((t) => !t)}>{trying ? 'Stop trying it' : 'Try it with the camera'}</button>}
      </div>
      {busy && <span className="small" role="status">{busy}</span>}
      {err && <span className="small err" role="alert">{err}</span>}

      {trying && sight.refs.length > 0 && (
        <div className="col" style={{ gap: 6, maxWidth: 480 }}>
          <SightScanner test hunt={hunt} stop={{ ...stop, sight: { ...sight, rivals: withRivals(hunt, baseStop, teamId ?? '').sight?.rivals } }} onMatch={() => setSeen((n) => n + 1)} height={280} />
          {seen > 0 && <span className="small ok">Recognised ✓ (players would have found it here)</span>}
          <span className="small muted">Point it at the real thing from where players stand, and at things nearby that it shouldn’t accept. Set “How strict” between the two scores.</span>
        </div>
      )}

      <div className="row wrap" style={{ gap: 18, alignItems: 'flex-end' }}>
        <label className="col" style={{ gap: 6, flex: '1 1 220px' }}>
          <span className="lbl">How strict: {sight.threshold.toFixed(2)} <span className="small muted" style={{ fontWeight: 400 }}>(lower for trees and changing scenes; higher for buildings)</span></span>
          <input type="range" min={0.35} max={0.85} step={0.01} value={sight.threshold} onChange={(e) => setSight((s) => { s.threshold = +e.target.value; })} />
        </label>
        <label className="col" style={{ gap: 6, flex: '0 1 200px' }}>
          <span className="lbl">Camera opens within (m)</span>
          <input className="fld sm" type="number" min={5} max={500} value={sight.radiusM} onChange={(e) => setSight((s) => { s.radiusM = Math.max(5, Math.min(500, Math.round(+e.target.value || SIGHT_DEFAULTS.radiusM))); })} />
        </label>
        <label className="row" style={{ gap: 8, fontSize: 14 }}>
          <input type="checkbox" checked={sight.showGhost} onChange={(e) => setSight((s) => { s.showGhost = e.target.checked; })} />
          Show players the outline
        </label>
      </div>
      {sight.refs.length > 0 && <PictureTest kind="sight" hunt={hunt} stop={baseStop} teamId={teamId ?? ''} />}
      {!plannedGps(stop) && <span className="small muted">This checkpoint has no GPS location, so the camera opens anywhere. Set one on Hiding and printing (or with Set GPS here on a phone) to open it only nearby.</span>}
    </>
  );
}

// Builder → stop → Photo: the photo players must find, decoys, strictness, and a
// live camera meter for checking at the venue.
import { useRef, useState } from 'react';
import { traceGhost } from '../components/ghost';
import { photoCandidates, photoFromFile, PhotoScanner } from '../components/PhotoScanner';
import { withRivals } from '../shared/clueSets';
import { THRESHOLDS, type Strictness } from '../shared/photomatch';
import type { Hunt, PhotoRef, PhotoStop, Stop } from '../shared/types';
import { PictureTest } from './PictureTest';import { notePhotoPlace, PhotoPlaceOffer } from './photoPlace';


/** An outline of an image file (or a data URL), for the frame players fit the photo in. */
async function ghostOf(src: File | string): Promise<string> {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  const bmp = await createImageBitmap(blob);
  try {
    return traceGhost(bmp);
  } finally {
    bmp.close();
  }
}

type Edit = (fn: (s: Stop) => void) => void;

const EMPTY: PhotoStop = { decoys: [], strictness: 'normal' };

function Thumb({ p, label, onRemove, onReplace }: { p: PhotoRef; label: string; onRemove?: () => void; onReplace?: () => void }) {
  return (
    <figure className="col" style={{ gap: 6, margin: 0, width: 150 }}>
      <img src={p.thumb} alt={label} style={{ width: 150, height: 112, objectFit: 'contain', background: 'var(--paper)', borderRadius: 10, border: '1px solid var(--border)' }} />
      <figcaption className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.label}>{label}</figcaption>
      <div className="row" style={{ gap: 6 }}>
        {onReplace && <button className="mini" onClick={onReplace}>Replace</button>}
        {onRemove && <button className="mini" style={{ color: 'var(--error)' }} onClick={onRemove}>Remove</button>}
      </div>
    </figure>
  );
}

/** `hunt` and `teamId` ('' the default): to try it, and test pictures, against the checkpoint's other teams' photos too. */
export function PhotoTab({ stop, edit, hunt, teamId = '' }: { stop: Stop; edit: Edit; hunt: Hunt; teamId?: string }) {
  const p = stop.photo ?? EMPTY;
  const baseStop = hunt.stops.find((s) => s.id === stop.id) ?? stop;
  // The photos the camera checks: this one's, its decoys, and (worked out) the other teams' versions.
  const live = { ...p, rivals: withRivals(hunt, baseStop, teamId).photo?.rivals };
  const file = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<'target' | 'decoy'>('target');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [meter, setMeter] = useState(false);
  const [scores, setScores] = useState<Map<string, number>>(new Map());
  const [lastMatch, setLastMatch] = useState('');
  const [big, setBig] = useState<PhotoRef | null>(null);
  const setPhoto = (fn: (ph: PhotoStop) => void) => edit((s) => { s.photo = structuredClone(s.photo ?? EMPTY); fn(s.photo); });

  const pick = (what: 'target' | 'decoy') => {
    setAdding(what);
    setErr('');
    file.current?.click();
  };
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (adding === 'target') void notePhotoPlace(stop.id, files[0], 'photo');
    setBusy(true);
    try {
      const refs = await Promise.all([...files].map(photoFromFile));
      const ghost = adding === 'target' ? await ghostOf(files[0]).catch(() => undefined) : undefined;
      setPhoto((ph) => {
        if (adding === 'target') { ph.target = refs[0]; if (ghost) ph.ghost = ghost; else delete ph.ghost; }
        else ph.decoys.push(...refs.slice(0, Math.max(0, 12 - ph.decoys.length)));
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t read that image.');
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };

  const t = THRESHOLDS[p.strictness];
  const name = (id: string) => (id === 't' ? 'Target photo' : id.startsWith('r') ? `Another team’s photo ${+id.slice(1) + 1}` : `Decoy ${+id.slice(1) + 1}`);
  return (
    <div className="col" style={{ gap: 18 }}>
      <PhotoPlaceOffer stop={stop} />
      <input ref={file} type="file" accept="image/*" multiple={adding === 'decoy'} hidden onChange={(e) => onFiles(e.target.files)} />
      <span className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>
        Players find this checkpoint by pointing their camera at the right photo, fitted inside an on-screen frame. Upload the original image file, or a straight-on picture cropped to the photo. Add the other photos nearby as decoys: recognising one counts as a wrong guess. The code <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{stop.code}</b> still works as a fallback (put it on the back of the frame).
      </span>

      <div className="row wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
        <div className="col" style={{ gap: 8 }}>
          <span className="lbl">Photo to find</span>
          {p.target
            ? <Thumb p={p.target} label={p.target.label ?? 'Target photo'} onReplace={() => pick('target')} onRemove={() => setPhoto((ph) => { delete ph.target; delete ph.ghost; })} />
            : <button className="primary-sm" onClick={() => pick('target')} disabled={busy}>{busy && adding === 'target' ? 'Reading…' : 'Upload the photo'}</button>}
        </div>
        <div className="col grow" style={{ gap: 8, minWidth: 260 }}>
          <span className="lbl">Decoys <span className="small muted" style={{ fontWeight: 400 }}>{p.decoys.length}/12 · optional</span></span>
          <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
            {p.decoys.map((d, i) => <Thumb key={i} p={d} label={d.label ?? `Decoy ${i + 1}`} onRemove={() => setPhoto((ph) => { ph.decoys.splice(i, 1); })} />)}
            {p.decoys.length < 12 && <button className="ghost" onClick={() => pick('decoy')} disabled={busy}>{busy && adding === 'decoy' ? 'Reading…' : '+ Add decoys'}</button>}
          </div>
        </div>
      </div>
      {err && <div className="err">{err}</div>}

      {p.target && <div className="row wrap" style={{ gap: 14, alignItems: 'center' }}>
        {p.ghost && <img src={p.ghost} alt="Outline players see" style={{ width: 120, height: 90, objectFit: 'contain', borderRadius: 8, background: '#2B302D' }} />}
        <label className="row" style={{ gap: 8, fontSize: 14 }}>
          <input type="checkbox" checked={p.showGhost !== false} disabled={!p.ghost} onChange={(e) => setPhoto((ph) => { if (e.target.checked) delete ph.showGhost; else ph.showGhost = false; })} />
          Show players the outline in the frame
        </label>
        <button className="mini" disabled={busy} onClick={() => { setErr(''); void ghostOf(p.target!.thumb!).then((g) => setPhoto((ph) => { ph.ghost = g; })).catch(() => setErr('Couldn’t trace the outline.')); }}>{p.ghost ? 'Trace again' : 'Trace the outline'}</button>
        {!p.ghost && <span className="small muted">Photos added before outlines: trace it from the preview (or replace the photo for a sharper one).</span>}
      </div>}

      <label className="lbl" style={{ maxWidth: 320 }}>How sure the match must be
        <select className="fld sm" value={p.strictness} onChange={(e) => setPhoto((ph) => { ph.strictness = e.target.value as Strictness; })}>
          <option value="relaxed">Relaxed: matches sooner, in poor light</option>
          <option value="normal">Normal</option>
          <option value="strict">Strict: for decoys that look alike</option>
        </select>
      </label>

      {p.target && (
        <div className="col" style={{ gap: 12, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
          <div className="spread wrap">
            <h2 style={{ fontSize: 15, fontWeight: 600 }}>Try it with the camera</h2>
            <span className="row" style={{ gap: 8 }}>
              <button className="ghost" onClick={() => setBig(p.target!)} title="Show the photo full screen, to test with a phone">Open full screen</button>
              <button className="ghost" onClick={() => { setMeter((m) => !m); setScores(new Map()); setLastMatch(''); }}>{meter ? 'Stop' : 'Start the meter'}</button>
            </span>
          </div>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Use it at the venue, in the real light, with a phone open on this page. A match needs the target at {Math.round(t.score * 100)}% or more, {Math.round(t.margin * 100)} points ahead of every decoy, for {t.frames} readings in a row. If a decoy gets close, make the match stricter or swap the decoy.</span>
          {meter && (
            <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
              <div style={{ flex: '1 1 300px', maxWidth: 420 }}>
                <PhotoScanner candidates={photoCandidates(live)} aspect={p.target.aspect} strictness={p.strictness} hint="Fit the photo inside the frame" height={300} ghost={p.showGhost !== false ? p.ghost : undefined}
                  onScores={setScores} onMatch={(m) => setLastMatch(`${name(m.id)} · ${new Date().toLocaleTimeString()}`)} />
              </div>
              <div className="col" style={{ flex: '1 1 220px', gap: 8 }}>
                {photoCandidates(live).map((c) => {
                  const v = scores.get(c.id) ?? 0;
                  return (
                    <div key={c.id} className="col" style={{ gap: 3 }}>
                      <div className="spread small"><span>{name(c.id)}</span><b>{Math.round(Math.max(0, v) * 100)}%</b></div>
                      <div style={{ height: 8, borderRadius: 4, background: 'var(--sand)', position: 'relative', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%`, height: '100%', background: c.id === 't' ? (v >= t.score ? 'var(--green)' : '#9FD6B8') : v >= t.score ? 'var(--error)' : '#E3B3A6' }} />
                        <span style={{ position: 'absolute', left: `${t.score * 100}%`, top: 0, bottom: 0, width: 2, background: 'var(--ink)' }} />
                      </div>
                    </div>
                  );
                })}
                <span className="small" style={{ marginTop: 4 }}>Last match: <b>{lastMatch || 'none yet'}</b></span>
              </div>
            </div>
          )}
        </div>
      )}

      {p.target && <PictureTest kind="photo" hunt={hunt} stop={baseStop} teamId={teamId} />}

      {big && (
        <div role="dialog" aria-label="Photo, full screen" onClick={() => setBig(null)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}>
          <img src={big.thumb} alt="Target photo" style={{ maxWidth: '92vw', maxHeight: '92vh', imageRendering: 'auto' }} />
          <span style={{ position: 'absolute', bottom: 16, color: '#bbb', fontSize: 13 }}>Click to close. This is the small preview, so test with the real photo when you can.</span>
        </div>
      )}
    </div>
  );
}

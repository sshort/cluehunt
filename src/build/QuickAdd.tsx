// Quick add: build a hunt's checkpoints on a phone while walking the venue. One tap
// adds the next checkpoint with a ready-made name; naming it, describing the spot and
// taking a photo are all optional. The phone's GPS position is saved with each new
// checkpoint when it has one (indoors it often doesn't; that's fine). The photo is for
// organisers only: players' phones never receive it (sealHunt drops it).
import { useState } from 'react';
import * as E from '../shared/engine';
import { sampleGps } from '../shared/hotcold';
import { mapsPointUrl } from '../shared/gmaps';
import { Link } from 'react-router-dom';
import { PictureField } from './PictureField';
import { insertStop, nextStopName } from '../shared/games';
import { getDB, saveDraft, setStopGps, useCloudStatus, useDB } from '../shared/store';
import type { Hunt, Stop } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

const PLACEHOLDER = /^\[.*\]$/;

export function QuickAdd() {
  const O = useOrgLinks();
  const db = useDB();
  const hunt = db.draft;
  const cloud = useCloudStatus();
  const canEdit = !cloud.cloud || cloud.role === 'owner' || cloud.role === 'editor';
  const [openId, setOpenId] = useState<string | null>(null);
  const [gpsNote, setGpsNote] = useState<Record<string, string>>({});
  // Edits read the latest draft, not this render's: a photo upload or GPS reading
  // finishes later, and mustn't undo what was typed meanwhile.
  const set = (fn: (h: Hunt) => void) => {
    const next = structuredClone(getDB().draft);
    fn(next);
    saveDraft(next);
  };
  const add = () => {
    let id = '';
    set((h) => { id = insertStop(h, { name: nextStopName(h), findMe: '' }); });
    setOpenId(id);
    void readGps(id);
  };
  /** Save where the phone is now as the checkpoint's location, if the phone knows. */
  const readGps = async (id: string) => {
    const note = (text: string) => setGpsNote((n) => ({ ...n, [id]: text }));
    note('Reading GPS…');
    try {
      const f = await sampleGps(3000);
      if (!getDB().draft.stops.some((s) => s.id === id)) return;
      setStopGps(id, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), acc: f.acc, at: Date.now(), by: 'walk' });
      note(`GPS saved (±${Math.round(f.acc)} m)`);
    } catch (e) {
      note(`No GPS saved: ${e instanceof Error ? e.message : 'no reading'}`);
    }
  };
  const remove = (id: string) => {
    const s = getDB().draft.stops.find((x) => x.id === id);
    if (!s || !confirm(`Delete “${s.name}”? Its name, description, photo and GPS go with it.`)) return;
    set((h) => { h.stops = h.stops.filter((x) => x.id !== id); });
    setOpenId(null);
  };
  const editStop = (id: string, fn: (s: Stop) => void) => set((h) => { const s = h.stops.find((x) => x.id === id); if (s) fn(s); });
  // Every checkpoint but the finale, newest first.
  const stops = hunt.stops.slice(0, -1).map((s, i) => ({ s, n: i + 1 })).reverse();
  const open = stops.find(({ s }) => s.id === openId);

  if (!canEdit) return <div className="col" style={{ maxWidth: 560, margin: '24px auto', padding: '0 16px' }}><div className="note">Only the game’s owner and editors can add checkpoints.</div></div>;
  return (
    <div className="col" style={{ maxWidth: 560, margin: '0 auto', padding: '18px 16px 40px', gap: 14 }}>
      <div className="col" style={{ gap: 4 }}>
        <h1 className="display" style={{ fontSize: 24 }}>Quick add</h1>
        <span className="small muted">Walk the venue and tap <b>Add checkpoint</b> at each spot. Name, description and photo are optional; add clues later on <Link to={O.build()}>Checkpoints</Link>. The finale stays last.</span>
      </div>

      <button className="btn big" onClick={add}>+ Add checkpoint</button>

      {open && (
        <section className="card r16" aria-label={`Edit ${open.s.name}`} style={{ padding: 16, gap: 12 }}>
          <div className="spread" style={{ alignItems: 'baseline' }}>
            <span className="small muted" style={{ fontWeight: 600 }}>Checkpoint {open.n}</span>
            <button className="mini" onClick={() => setOpenId(null)}>Done</button>
          </div>
          <label className="col" style={{ gap: 6 }}>
            <span className="small muted">Name</span>
            <input className="fld" value={open.s.name} onFocus={(e) => e.target.select()} onChange={(e) => editStop(open.s.id, (s) => { s.name = e.target.value; })} />
          </label>
          <label className="col" style={{ gap: 6 }}>
            <span className="small muted">Description of the spot (optional)</span>
            <textarea className="fld" rows={3} value={PLACEHOLDER.test(open.s.findMe) ? '' : open.s.findMe} placeholder="e.g. Behind the clock on the library mantelpiece" onChange={(e) => editStop(open.s.id, (s) => { s.findMe = e.target.value; })} />
          </label>
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="small grow" role="status">
              {gpsNote[open.s.id] ?? (E.plannedGps(open.s) ? `GPS: ${E.GPS_SOURCE[E.plannedGps(open.s)!.by]}${E.plannedGps(open.s)!.acc !== undefined ? ` (±${Math.round(E.plannedGps(open.s)!.acc!)} m)` : ''}` : 'No GPS location')}
              {E.plannedGps(open.s) && <> · <a href={mapsPointUrl(E.plannedGps(open.s)!)} target="_blank" rel="noreferrer">Google Maps</a></>}
            </span>
            <button className="mini" disabled={gpsNote[open.s.id] === 'Reading GPS…'} onClick={() => void readGps(open.s.id)}>{E.plannedGps(open.s) ? 'Set GPS again here' : 'Set GPS here'}</button>
          </div>
          <PictureField label="Photo of the spot (optional · organisers only)" value={open.s.spotPhoto} allowUrl={false} maxSide={1280} onChange={(url) => editStop(open.s.id, (s) => { if (url) s.spotPhoto = url; else delete s.spotPhoto; })} />
          <button className="mini" style={{ alignSelf: 'flex-start', color: 'var(--error)' }} onClick={() => remove(open.s.id)}>Delete this checkpoint</button>
        </section>
      )}

      {stops.length > 0 && (
        <section className="col" aria-label="Checkpoints so far" style={{ gap: 6 }}>
          <span className="small muted" style={{ fontWeight: 600 }}>{stops.length} checkpoint{stops.length === 1 ? '' : 's'} before the finale · tap one to edit</span>
          {stops.map(({ s, n }) => (
            <button key={s.id} className={`listbtn ${s.id === openId ? 'sel' : ''}`} onClick={() => setOpenId(s.id)}>
              <span className="dot">{n}</span>
              <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{s.name}{E.plannedGps(s) && <span className="small muted" style={{ fontWeight: 400 }}> · 📍</span>}</span>
                {s.findMe && !PLACEHOLDER.test(s.findMe) && <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.findMe}</span>}
              </span>
              {s.spotPhoto && <img src={s.spotPhoto} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6, flex: 'none' }} />}
            </button>
          ))}
        </section>
      )}
    </div>
  );
}

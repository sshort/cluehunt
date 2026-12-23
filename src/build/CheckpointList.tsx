// The Builder's checkpoint list: the hunt's checkpoints in order, with one tap to add the
// next (named for you, GPS saved on a phone), drag-to-reorder and a quick card for the
// spot (name, description, photo, GPS). On a large screen it sits beside the full
// checkpoint editor; on a phone it's the whole page, and "Edit all details" opens the
// editor. The finale is always last. Spot photos are for organisers only: players'
// phones never receive them (sealHunt drops them).
import { useEffect, useRef, useState } from 'react';
import * as E from '../shared/engine';
import { huntGoal } from '../shared/goal';
import { sampleGps } from '../shared/hotcold';
import { mapsPointUrl } from '../shared/gmaps';
import { PictureField } from './PictureField';
import { checkpointNeeds, checkpointSummary } from '../shared/checkpointInfo';
import { teamName, teamPartsAt } from '../shared/teamParts';
import { insertStop, moveStop, nextStopName } from '../shared/games';
import { getDB, saveDraft, setStopGps } from '../shared/store';
import type { ClueSet, Hunt, Stop } from '../shared/types';

const PLACEHOLDER = /^\[.*\]$/;
/** A reading vaguer than this isn't saved: a laptop's Wi-Fi guess can be hundreds of metres out. */
export const GPS_MAX_ACC_M = 100;

/** A phone or tablet: something carried to the spot, whose GPS is worth reading when adding. */
const carried = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Edits read the latest draft, not a render's: a photo or GPS reading that lands late mustn't undo typing. */
function setHunt(fn: (h: Hunt) => void) {
  const next = structuredClone(getDB().draft);
  fn(next);
  saveDraft(next);
}

export function CheckpointList({ hunt, selectedId, onSelect, wide, onEditAll, canEdit, team }: {
  hunt: Hunt;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  wide: boolean;
  onEditAll: (id: string) => void;
  canEdit: boolean;
  /** The Builder team whose version is showing: marks the checkpoints where it has its own. */
  team?: ClueSet;
}) {
  const [gpsNote, setGpsNote] = useState<Record<string, string>>({});
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const scrollTo = useRef<string | null>(null);
  const labels = hunt.stops.map((_, i) => E.stopLabel(hunt, i));
  const last = hunt.stops.length - 1;
  const goal = huntGoal(hunt);

  useEffect(() => {
    if (!scrollTo.current) return;
    const i = hunt.stops.findIndex((s) => s.id === scrollTo.current);
    rows.current[i]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    scrollTo.current = null;
  });

  const readGps = async (id: string) => {
    const note = (text: string) => setGpsNote((n) => ({ ...n, [id]: text }));
    note('Reading GPS…');
    try {
      const f = await sampleGps(3000);
      if (!getDB().draft.stops.some((s) => s.id === id)) return;
      if (f.acc > GPS_MAX_ACC_M) return note(`Not saved: ±${Math.round(f.acc)} m is too vague. Tap Set GPS here at the spot, outdoors if you can.`);
      setStopGps(id, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), acc: f.acc, at: Date.now(), by: 'walk' });
      note(`GPS saved (±${Math.round(f.acc)} m)`);
    } catch (e) {
      note(`No GPS saved: ${e instanceof Error ? e.message : 'no reading'}`);
    }
  };
  const add = () => {
    let id = '';
    setHunt((h) => { id = insertStop(h, { name: nextStopName(h), findMe: '' }); });
    scrollTo.current = id;
    onSelect(id);
    if (carried()) void readGps(id);
  };
  const move = (from: number, to: number) => setHunt((h) => { moveStop(h, from, to); });
  const remove = (id: string) => {
    const s = getDB().draft.stops.find((x) => x.id === id);
    if (!s || !confirm(`Delete “${s.name}”? Its clue, description, photo and GPS go with it.`)) return;
    const i = getDB().draft.stops.findIndex((x) => x.id === id);
    setHunt((h) => { h.stops = h.stops.filter((x) => x.id !== id); });
    onSelect(wide ? getDB().draft.stops[Math.max(0, i - 1)]?.id ?? null : null);
  };
  const editStop = (id: string, fn: (s: Stop) => void) => setHunt((h) => { const s = h.stops.find((x) => x.id === id); if (s) fn(s); });

  /** Drag by the handle (mouse or finger): the row follows, and drops where the pointer is. */
  const startDrag = (from: number) => (e: React.PointerEvent) => {
    if (from === last || !canEdit) return;
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const mids = rows.current.slice(0, last).map((r) => { const b = r?.getBoundingClientRect(); return b ? b.top + b.height / 2 : 0; });
    let state = { from, to: from, dy: 0 };
    setDrag(state);
    const onMove = (ev: PointerEvent) => {
      const y = mids[from] + (ev.clientY - y0);
      let to = mids.filter((m, k) => k !== from && m < y).length;
      to = Math.max(0, Math.min(to, last - 1));
      state = { from, to, dy: ev.clientY - y0 };
      setDrag(state);
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setDrag(null);
      if (state.to !== state.from) move(state.from, state.to);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  /** Where teams differ: for one team's version, only where it has its own. */
  const teamNote = (s: Stop) => {
    if (team) return teamPartsAt(s, team).length ? `${teamName(team)} differ` : '';
    const own = (hunt.clueSets ?? []).filter((t) => teamPartsAt(s, t).length);
    return own.length > 1 ? 'Different for each team' : own.length ? `${teamName(own[0])} differ` : '';
  };
  const needs = (s: Stop) => checkpointNeeds(hunt, s, team?.id).map((n, i) => (i ? n.text.toLowerCase().replace('gps', 'GPS') : n.text)).join(', ');

  const quickCard = (s: Stop, i: number) => {
    const g = E.plannedGps(s);
    const isFinale = i === last;
    return (
      <section className="card r16" aria-label={`Edit ${s.name}`} style={{ padding: 14, gap: 12, margin: '4px 0 10px' }}>
        <label className="col" style={{ gap: 6 }}>
          <span className="small muted">Name</span>
          <input className="fld" value={s.name} onFocus={(e) => { if (/^Checkpoint \d+$/.test(s.name)) e.target.select(); }} onChange={(e) => editStop(s.id, (x) => { x.name = e.target.value; })} />
        </label>
        <label className="col" style={{ gap: 6 }}>
          <span className="small muted">Description of the spot (optional)</span>
          <textarea className="fld" rows={3} value={PLACEHOLDER.test(s.findMe) ? '' : s.findMe} placeholder="e.g. Behind the clock on the library mantelpiece" onChange={(e) => editStop(s.id, (x) => { x.findMe = e.target.value; })} />
        </label>
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <span className="small grow" role="status">
            {gpsNote[s.id] ?? (g ? `GPS: ${E.GPS_SOURCE[g.by]}${g.acc !== undefined ? ` (±${Math.round(g.acc)} m)` : ''}` : 'No GPS location')}
            {g && <> · <a href={mapsPointUrl(g)} target="_blank" rel="noreferrer">Google Maps</a></>}
          </span>
          <button className="mini" disabled={gpsNote[s.id] === 'Reading GPS…'} onClick={() => void readGps(s.id)}>{g ? 'Set GPS again here' : 'Set GPS here'}</button>
        </div>
        <PictureField label="Photo of the spot (optional · organisers only)" value={s.spotPhoto} allowUrl={false} maxSide={1280} onChange={(url) => editStop(s.id, (x) => { if (url) x.spotPhoto = url; else delete x.spotPhoto; })} />
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="primary-sm" onClick={() => onEditAll(s.id)}>Edit all details</button>
          {!isFinale && <button className="mini" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>▲</button>}
          {!isFinale && <button className="mini" aria-label="Move down" disabled={i >= last - 1} onClick={() => move(i, i + 1)}>▼</button>}
          {!isFinale && <button className="mini" style={{ color: 'var(--error)', marginLeft: 'auto' }} onClick={() => remove(s.id)}>Delete</button>}
          <button className="mini" onClick={() => onSelect(null)} style={isFinale ? { marginLeft: 'auto' } : undefined}>Done</button>
        </div>
      </section>
    );
  };

  const addButton = canEdit && (
    <button className={wide ? 'ghost' : 'btn big'} onClick={add} style={wide ? { width: '100%', justifyContent: 'center', borderStyle: 'dashed' } : undefined}>+ Add checkpoint</button>
  );

  return (
    <section aria-label="Checkpoints" className="col" style={{ gap: 4, ...(wide ? {} : { paddingBottom: 84 }) }}>
      {wide && addButton}
      <span className="small muted" style={{ margin: wide ? '8px 0 0' : '0 0 4px' }}>
        {hunt.stops.length} checkpoints · drag ⠿ to reorder{wide ? '' : ' · tap one to edit'}. The finale stays last.
      </span>
      {hunt.stops.map((s, i) => {
        const g = E.plannedGps(s);
        const dragging = drag?.from === i;
        const showLineBefore = drag && drag.to !== drag.from && i === (drag.to > drag.from ? drag.to + 1 : drag.to);
        return (
          <div key={s.id} ref={(el) => { rows.current[i] = el; }}>
            {(i === 0 || hunt.stops[i - 1].zone !== s.zone) && <div className="small muted" style={{ fontWeight: 600, margin: '10px 0 4px' }}>{s.zone || 'No zone'}</div>}
            {showLineBefore && <div aria-hidden style={{ height: 3, borderRadius: 2, background: 'var(--green)', margin: '1px 0' }} />}
            <div className="row" style={{ gap: 0, alignItems: 'stretch', position: 'relative', zIndex: dragging ? 2 : undefined, transform: dragging ? `translateY(${drag!.dy}px)` : undefined, boxShadow: dragging ? '0 6px 18px rgba(0,0,0,.18)' : undefined, borderRadius: 10, background: dragging ? 'var(--card, #fff)' : undefined }}>
              {canEdit && i !== last ? (
                <span role="button" tabIndex={-1} aria-label={`Drag to reorder ${s.name}`} onPointerDown={startDrag(i)} style={{ touchAction: 'none', cursor: 'grab', display: 'flex', alignItems: 'center', padding: '0 4px 0 2px', color: 'var(--muted)', fontSize: 18, userSelect: 'none' }}>⠿</span>
              ) : <span style={{ width: 20, flex: 'none' }} />}
              <button className={`listbtn ${s.id === selectedId ? 'sel' : ''}`} style={{ flex: 1, minWidth: 0, width: 'auto' }} onClick={() => onSelect(!wide && s.id === selectedId ? null : s.id)}>
                <span className="dot">{labels[i]}</span>
                <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                  <span className="row" style={{ gap: 6, minWidth: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}{g && <span className="small muted" style={{ fontWeight: 400 }}> · 📍</span>}</span>
                    {/* What it gives towards the goal: a digit, a letter, or (the finale) what opens it. */}
                    {s.digit !== undefined && <span className="piece-badge" title={`Gives digit ${s.digit} of the code`}>{s.digit}</span>}
                    {s.letter && <span className="piece-badge letter" title={`Gives the letter ${s.letter}`}>{s.letter}</span>}
                    {goal.kind === 'lock' && i === goal.finale.index && <span className="piece-badge lock" title={`Opens with ${goal.code || 'nothing yet'}`}>🔒 {goal.code || '?'}</span>}
                    {goal.word && i === goal.word.index && <span className="piece-badge letter" title={`Asks for the ${goal.word.title}`}>? word</span>}
                  </span>
                  <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {checkpointSummary(hunt, s)}{!wide && s.findMe && !PLACEHOLDER.test(s.findMe) ? ` · ${s.findMe}` : ''}
                  </span>
                  {teamNote(s) && <span className="small" style={{ fontWeight: 600, color: 'var(--green-hover)' }}>{teamNote(s)}</span>}
                  {needs(s) && <span className="small" style={{ fontWeight: 600, color: 'var(--brass-text)' }}>{needs(s)}</span>}
                </span>
                {s.spotPhoto && <img src={s.spotPhoto} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6, flex: 'none' }} />}
              </button>
            </div>
            {!wide && s.id === selectedId && canEdit && quickCard(s, i)}
          </div>
        );
      })}
      {!wide && addButton && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: '10px 16px calc(10px + env(safe-area-inset-bottom))', background: 'var(--bg, #F4F1EA)', borderTop: '1px solid var(--line)', zIndex: 20 }}>
          {addButton}
        </div>
      )}
    </section>
  );
}

/** The spot at a glance, on the Overview: photo, description and GPS (edited on Placement). */
export function SpotSummary({ stop, onPlace }: { stop: Stop; onPlace?: () => void }) {
  const g = E.plannedGps(stop);
  const desc = stop.findMe && !PLACEHOLDER.test(stop.findMe) ? stop.findMe : '';
  if (!stop.spotPhoto && !desc && !g) return null;
  return (
    <div className="row" style={{ gap: 12, alignItems: 'center', background: 'var(--paper)', borderRadius: 10, padding: '8px 10px' }}>
      {stop.spotPhoto && <img src={stop.spotPhoto} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flex: 'none' }} />}
      <span className="grow col small" style={{ gap: 2, minWidth: 0 }}>
        {desc && <span>{desc}</span>}
        <span className="muted">{g ? <>📍 {E.GPS_SOURCE[g.by]}{g.acc !== undefined ? ` (±${Math.round(g.acc)} m)` : ''} · <a href={mapsPointUrl(g)} target="_blank" rel="noreferrer">Google Maps</a></> : 'No GPS location'}</span>
      </span>
      {onPlace && <button className="ghost sm" onClick={onPlace}>Open placement</button>}
    </div>
  );
}

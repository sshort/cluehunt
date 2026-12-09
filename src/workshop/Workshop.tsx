// The Workshop (/workshop): make and test puzzles to print and cut before any hunt needs them, and
// keep them for any hunt. Kept on the hunt server against your account; the puzzles of people you
// share a game with are listed too (use or copy them; only their owner changes them). A hunt uses
// one by copying it in, from its checkpoint or its Puzzles tab.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountLinks, useOrganiser } from '../build/Games';
import { PictureUploadTo } from '../build/PictureField';
import { KINDS, PuzzleCard, type EditFn } from '../build/Puzzles';
import { api } from '../shared/api';
import { blankHunt } from '../shared/games';
import type { MadePuzzle } from '../shared/puzzles';
import { addToWorkshop, editWorkshopPuzzle, flushWorkshop, removeFromWorkshop, useWorkshop } from './workshopStore';

const upload = (type: string, data: string) => api.uploadWorkshopMedia(type, data);

export function Workshop() {
  const { who } = useOrganiser();
  const signedIn = !!who && who !== 'offline';
  return (
    <div className="desk">
      <header className="desk-header">
        <Link to="/workshop" className="desk-title">Workshop</Link>
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>Puzzles to make, for any hunt</span>
        <span className="row small" style={{ gap: 8, marginLeft: 'auto' }}>
          <Link to="/build" className="mini">Builder</Link>
          <Link to="/gm" className="mini">Games Master</Link>
          <AccountLinks />
        </span>
      </header>
      <div className="desk-main" style={{ maxWidth: 1100 }}>
        {who === undefined ? <span className="muted">Loading…</span>
          : who === 'offline' ? <section className="card r16"><span>The hunt server can’t be reached from here. Check the connection and reload.</span></section>
          : !signedIn ? <section className="card r16 col" style={{ gap: 8, maxWidth: 480 }}><b>Sign in first</b><span className="small muted">The Workshop keeps your puzzles on the hunt server.</span><Link to="/build" className="btn" style={{ alignSelf: 'flex-start' }}>Sign in on the Builder</Link></section>
          : <PictureUploadTo.Provider value={upload}><WorkshopBody /></PictureUploadTo.Provider>}
      </div>
    </div>
  );
}

function WorkshopBody() {
  const { puzzles, error, saving } = useWorkshop();
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  // No hunt yet: no checkpoints and no Builder teams, so one variant, "Every team".
  const hunt = useMemo(() => ({ ...blankHunt('Workshop'), stops: [] }), []);
  useEffect(() => {
    window.addEventListener('beforeunload', flushWorkshop);
    return () => { window.removeEventListener('beforeunload', flushWorkshop); flushWorkshop(); };
  }, []);
  const add = async (make: (id: string) => MadePuzzle) => {
    setBusy(true);
    try {
      const item = await addToWorkshop(make('new'));
      setOpen(item.id);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Couldn’t add it.');
    } finally {
      setBusy(false);
    }
  };
  const mine = (puzzles ?? []).filter((x) => x.mine);
  const shared = (puzzles ?? []).filter((x) => !x.mine);
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12, alignItems: 'baseline' }}>
        <h1 className="display">Your puzzles</h1>
        <span className="small muted" role="status">{saving ? 'Saving…' : puzzles ? 'All changes saved' : ''}</span>
      </div>
      <p className="muted" style={{ lineHeight: 1.5, margin: 0 }}>
        Make and test physical puzzles here before any hunt needs them: preview them, download the print and Cricut files, and try them out. To use one in a hunt, pick it on a checkpoint’s <b>At the checkpoint</b> tab (or the hunt’s Puzzles tab): the hunt gets its own copy, so changing it here later doesn’t change a hunt you’ve already printed for. The hunt offers to update instead.
      </p>
      {error && <div className="err small" role="alert">{error}</div>}
      {puzzles === null ? <span className="muted">Loading…</span> : <>
        {mine.map((w) => (
          <PuzzleCard key={w.id} p={w.puzzle} hunt={hunt} workshop open={open === w.id} onToggle={() => setOpen(open === w.id ? '' : w.id)}
            edit={((fn) => editWorkshopPuzzle(w.id, fn)) as EditFn<MadePuzzle>}
            onRemove={() => confirm(`Remove ${w.puzzle.name} from the Workshop? Hunts that use it keep their copies.`) && void removeFromWorkshop(w.id).catch((e) => alert(e instanceof Error ? e.message : 'Couldn’t remove it.'))} />
        ))}
        {!mine.length && <span className="small muted">No puzzles yet. Add one below.</span>}
        <div className="puzzle-kinds">
          {KINDS.map((k) => (
            <div key={k.kind} className="card r12 col" style={{ gap: 8, padding: 14 }}>
              <button className="ghost" disabled={busy} onClick={() => void add(k.make)}>+ {k.label}</button>
              <span className="small muted" style={{ lineHeight: 1.45 }}>{k.blurb}</span>
            </div>
          ))}
        </div>
        {shared.length > 0 && <>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginTop: 12 }}>Shared with you</h2>
          <span className="small muted">Puzzles of people you share a game with. Use them in your hunts, or copy one to change it.</span>
          {shared.map((w) => (
            <PuzzleCard key={w.id} p={w.puzzle} hunt={hunt} workshop readOnly open={open === w.id} onToggle={() => setOpen(open === w.id ? '' : w.id)} edit={() => {}}
              actions={<>
                <span className="small muted">{w.ownerName}’s</span>
                <button className="mini" disabled={busy} onClick={() => void add(() => ({ ...structuredClone(w.puzzle), name: `${w.puzzle.name} (copy)` }))}>Copy to mine</button>
              </>} />
          ))}
        </>}
      </>}
    </div>
  );
}

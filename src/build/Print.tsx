// The print studio: the player, organiser and crew packs (src/shared/print.ts), a live
// preview of exactly what prints, and the browser's Print (or Save as PDF). The Builder
// prints the draft; the Games Master prints the published hunt. Settings are kept per
// game on this device, never in the hunt.
import { sameJson } from '../shared/sameJson';
import * as E from '../shared/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { doorKey, joinUrl, qrSvg } from '../components/Qr';
import { effectiveHunt } from '../shared/features';
import { plannedKit, plannedSetup } from '../shared/io';
import { isKitFile, printablesForHunt, storedPrintableFiles } from '../shared/printableCatalog';
import { puzzleFiles, puzzleName, puzzlesWithoutFiles } from '../shared/puzzles';
import { huntForClueSet, joinCodeCards } from '../shared/clueSets';
import { JoinCardsSummary } from './JoinCodes';
import { DEFAULT_OPTIONS, fileSheets, packHtml, sheetOn, SHEETS, type PackKind, type PrintOptions } from '../shared/print';
import { TagsForm } from './TagsForm';
import { StickerForm } from './StickerForm';
import { AddPrintable } from './AddPrintable';
import { getDB, liveHunt, saveDraft, useDB, useOpenGame } from '../shared/store';
import { useOrgLinks } from '../play/GameRoutes';
import type { Hunt, PrintableFile } from '../shared/types';
import { PrintableDownloads } from './PrintableDownloads';
import { usePictureData } from './Puzzles';

const PACKS: { kind: PackKind; label: string; who: string }[] = [
  { kind: 'player', label: 'Player pack', who: 'For players: no answers' },
  { kind: 'crew', label: 'Crew pack', who: 'For whoever sets up and packs up' },
  { kind: 'organiser', label: 'Organiser pack', who: 'Answers and the combination: keep it hidden' },
];

function loadOptions(slug: string): PrintOptions {
  try {
    return { ...DEFAULT_OPTIONS, ...JSON.parse(localStorage.getItem(`cluehunt.print.${slug}`) ?? '{}') };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

/** Puzzle files: which of the hunt's puzzles have no files yet and why, and where files come from when there are none. */
function NoFilesYet({ hunt, empty, draft }: { hunt: Hunt; empty: boolean; draft: boolean }) {
  const O = useOrgLinks();
  const { unplaced, unready } = puzzlesWithoutFiles(hunt);
  const names = (ps: typeof unplaced) => ps.map(puzzleName).join(', ');
  const puzzles = draft ? <Link to={O.build('puzzles')}>Puzzles</Link> : <b>Builder → Puzzles</b>;
  const why = <>
    {unplaced.length > 0 && <span><b>Not at a checkpoint yet:</b> {names(unplaced)}. Pick {unplaced.length === 1 ? 'one for it' : 'one for each'} on {puzzles} to get {unplaced.length === 1 ? 'its' : 'their'} files here.</span>}
    {unready.length > 0 && <span><b>Not ready:</b> {names(unready)}. {unready.length === 1 ? 'Its checkpoint needs' : 'Their checkpoints need'} an answer, or no team plays {unready.length === 1 ? 'it' : 'them'} there{draft ? <>: see <Link to={O.build('issues')}>Issues</Link></> : ''}.</span>}
  </>;
  if (!empty) return unplaced.length || unready.length ? <div className="note small" style={{ margin: '0 0 12px' }}><span className="col" style={{ gap: 4 }}>{why}</span></div> : null;
  return (
    <section className="card r16 col" style={{ gap: 10, maxWidth: 680 }} aria-label="No files yet">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>No files yet</h2>
      {unplaced.length || unready.length ? why : <span>This hunt has no puzzles to print and cut. Make one on {puzzles} and put it at a checkpoint, and its files show here.</span>}
      <span className="small muted">Files you upload are listed here too: add one on the <b>Print</b> tab{draft ? '' : ' in the Builder'}, under Sheets.</span>
    </section>
  );
}

export function PrintStudio({ source, organiser = true }: { source: 'draft' | 'live'; organiser?: boolean }) {
  const db = useDB();
  const game = useOpenGame();
  const [params, setParams] = useSearchParams();
  const [opt, setOpt] = useState<PrintOptions>(() => loadOptions(game.slug));
  const [clueSetId, setClueSetId] = useState('');
  const asked = params.get('pack') as PackKind | null;
  const pack: PackKind = asked && SHEETS[asked] && (asked !== 'organiser' || organiser) ? asked : opt.pack === 'organiser' && !organiser ? 'player' : opt.pack;
  const o = { ...opt, pack };
  const frame = useRef<HTMLIFrameElement>(null);
  const [note, setNote] = useState('');
  useEffect(() => localStorage.setItem(`cluehunt.print.${game.slug}`, JSON.stringify(o)), [JSON.stringify(o), game.slug]);

  const baseHunt = source === 'draft' ? db.draft : liveHunt(db);
  const chosenSet = baseHunt.clueSets?.find((s) => s.id === clueSetId);
  const hunt = effectiveHunt(chosenSet ? huntForClueSet(baseHunt, { id: '', name: '', code: '', wave: 1, session: 'live', clueSetId: chosenSet.id }) : baseHunt);
  const puzzlePictures = usePictureData((baseHunt.puzzles ?? []).map((p) => (p.kind === 'jigsaw' || p.kind === 'tangram' ? p.picture : undefined)));
  const printables = [...printablesForHunt(baseHunt), ...puzzleFiles(baseHunt, puzzlePictures)];
  const O = useOrgLinks();
  // "Not needed" on a kit or uploaded file: kept in the draft's list, marked hidden (published with the rest).
  const changeFile = (file: PrintableFile, fn: (stored: PrintableFile) => void) => {
    const next = structuredClone(getDB().draft);
    next.printables ??= storedPrintableFiles(next).map((f) => ({ ...f }));
    const stored = next.printables.find((f) => f.path === file.path);
    if (!stored) return;
    fn(stored);
    saveDraft(next);
  };
  const hideFile = (file: PrintableFile, hide: boolean) => changeFile(file, (f) => {
    if (hide) f.hidden = true;
    else {
      delete f.hidden;
      if (isKitFile(f.path) && f.checkpointId === '') delete f.checkpointId; // back to its own checkpoint
    }
  });
  // A kit or uploaded file's team ('' shared: an explicit choice, so a bundled "Team A" file stays shared) and checkpoint.
  const assignFile = (file: PrintableFile, change: { teamPack?: string; checkpointId?: string; pack?: PackKind; perTeam?: boolean }) => changeFile(file, (f) => {
    if (change.teamPack !== undefined) f.teamPack = change.teamPack;
    if (change.checkpointId !== undefined) f.checkpointId = change.checkpointId;
    if (change.pack !== undefined) f.pack = change.pack;
    if (change.perTeam !== undefined) { if (change.perTeam) f.perTeam = true; else delete f.perTeam; }
  });
  // A file made elsewhere, added to the draft's list (an older Christmas copy's bundled files kept with it).
  const addFile = (file: PrintableFile) => {
    const next = structuredClone(getDB().draft);
    next.printables = [...(next.printables ?? storedPrintableFiles(next).map((f) => ({ ...f }))), file];
    saveDraft(next);
  };
  // An uploaded file's pages, by full address: a pack opened in a new tab (a blob: page) can't resolve /api/media/….
  const printFiles = useMemo(() => printables.map((f) => (f.pages ? { ...f, pages: f.pages.map((pg) => ({ ...pg, src: new URL(pg.src, window.location.href).href })) } : f)), [JSON.stringify(printables.map((f) => [f.path, f.pages, f.pack, f.perTeam, f.hidden, f.label]))]);
  const ownSheets = fileSheets(printFiles, pack);
  const view = params.get('tab') === 'stickers' ? 'stickers' : params.get('tab') === 'tags' ? 'tags' : params.get('tab') === 'downloads' ? 'downloads' : 'print';
  const live = db.versions.at(-1)?.hunt;
  const unpublished = source === 'draft' && (!live || !sameJson(live, db.draft));
  // Players join the published hunt, so join links carry its key, not the draft's. With
  // nothing published yet the draft's key prints (the warning below says to publish first),
  // so the key never silently drops off the cards.
  const draftKey = doorKey(hunt);
  const key = live ? doorKey(effectiveHunt(live)) : draftKey;
  const keyMismatch = !!live && source === 'draft' && draftKey !== key;
  // The Builder prints its printed join codes; the Games Master prints its live teams' codes.
  const teams = source === 'live' ? (chosenSet ? db.teams.filter((team) => team.clueSetId === chosenSet.id) : db.teams) : joinCodeCards(baseHunt).filter((t) => !chosenSet || t.clueSetId === chosenSet.id);
  const setup = source === 'live' ? db.setup : plannedSetup(db.setup);
  const kit = source === 'live' ? db.kit : plannedKit(db.kit);
  const day = E.eventDay(liveHunt(db), db.events);
  const html = useMemo(() => packHtml({
    hunt, teams, setup, kit, starterKey: key, day,
    ...(chosenSet ? { forTeam: { name: chosenSet.name, mark: { ...(chosenSet.symbol ? { symbol: chosenSet.symbol } : {}), ...(chosenSet.logo ? { logo: chosenSet.logo } : {}) } } } : {}),
    joinUrl: joinUrl(game.slug, key), qr: (t) => qrSvg(t, '#111', '', 300),
    files: printFiles,
  }, o), [hunt, chosenSet, teams, setup, kit, game.slug, JSON.stringify(day), JSON.stringify(o), printFiles]);

  const set = (p: Partial<PrintOptions>) => setOpt((x) => ({ ...x, ...p }));
  const choosePack = (k: PackKind) => {
    set({ pack: k });
    setParams((p) => { p.set('pack', k); return p; }, { replace: true });
  };
  const chooseView = (next: 'print' | 'stickers' | 'tags' | 'downloads') => {
    setParams((p) => { if (next !== 'print') p.set('tab', next); else p.delete('tab'); return p; }, { replace: true });
  };
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const openTab = () => {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    if (!window.open(url, '_blank')) setNote('Allow pop-ups to open the pack in a new tab.');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <>
      <div role="tablist" aria-label="Print studio" className="tabs print-studio-tabs">
        <button type="button" role="tab" id="print-studio-print-tab" aria-controls="print-studio-print" aria-selected={view === 'print'} className={view === 'print' ? 'active' : ''} onClick={() => chooseView('print')}>Print</button>
        <button type="button" role="tab" id="print-studio-stickers-tab" aria-controls="print-studio-stickers" aria-selected={view === 'stickers'} className={view === 'stickers' ? 'active' : ''} onClick={() => chooseView('stickers')}>Stickers</button>
        <button type="button" role="tab" id="print-studio-tags-tab" aria-controls="print-studio-tags" aria-selected={view === 'tags'} className={view === 'tags' ? 'active' : ''} onClick={() => chooseView('tags')}>Tags</button>
        <button type="button" role="tab" id="print-studio-downloads-tab" aria-controls="print-studio-downloads" aria-selected={view === 'downloads'} className={view === 'downloads' ? 'active' : ''} onClick={() => chooseView('downloads')}>Puzzle files{printables.filter((f) => !f.unused && !f.hidden).length ? ` (${printables.filter((f) => !f.unused && !f.hidden).length})` : ''}</button>
      </div>
      <div id="print-studio-print" role="tabpanel" aria-labelledby="print-studio-print-tab" hidden={view !== 'print'} className="split" style={{ alignItems: 'flex-start' }}>
        <aside className="side col" style={{ gap: 14, flex: '0 1 340px' }}>
          <section className="card col" style={{ gap: 8 }} aria-label="Pack">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Which pack</h2>
            {PACKS.filter((p) => organiser || p.kind !== 'organiser').map((p) => (
              <label key={p.kind} className="row" style={{ gap: 10, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, background: pack === p.kind ? 'var(--tint)' : 'transparent', cursor: 'pointer' }}>
                <input type="radio" name="pack" checked={pack === p.kind} onChange={() => choosePack(p.kind)} style={{ marginTop: 3 }} />
                <span className="col" style={{ gap: 1 }}><b style={{ fontWeight: 600, fontSize: 14 }}>{p.label}</b><span className="small muted">{p.who}</span></span>
              </label>
            ))}
          </section>
          {source === 'draft' && pack === 'player' && o.sheets.join !== false && <JoinCardsSummary clueSetId={chosenSet?.id} />}
          {!!baseHunt.clueSets?.length && <section className="card col" style={{ gap: 8 }} aria-label="Builder team for printed cards">
            <label htmlFor="print-clue-set" style={{ fontWeight: 600, fontSize: 14 }}>Clue cards for team</label>
            <select id="print-clue-set" className="fld sm" value={chosenSet?.id ?? ''} onChange={(e) => setClueSetId(e.target.value)}>
              <option value="">{pack === 'organiser' ? 'Every team (each team’s own versions)' : 'Default clues and answers'}</option>
              {baseHunt.clueSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <span className="small muted">{source === 'live' ? 'Pick a Builder team to print its clue and answer cards, with join cards for the live teams playing it.' : 'Pick a Builder team to print its clue and answer cards, with join cards for its team join codes.'}</span>
          </section>}
          <section className="card col" style={{ gap: 8 }} aria-label="Sheets">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Sheets</h2>
            {SHEETS[pack].map((s) => (
              <label key={s.kind} className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
                <input type="checkbox" checked={sheetOn(o, s.kind)} onChange={(e) => set({ sheets: { ...o.sheets, [s.kind]: e.target.checked } })} style={{ marginTop: 3 }} />
                <span className="col" style={{ gap: 1 }}><span style={{ fontWeight: 600 }}>{s.label}</span><span className="small muted">{s.about}</span></span>
              </label>
            ))}
            {pack === 'player' && o.sheets.scorecards !== false && (
              <label className="row" style={{ gap: 8, fontSize: 14 }}>
                <span className="grow">Blank scorecards (besides one per team)</span>
                <input className="fld sm" type="number" min={0} max={50} value={o.blankScorecards} onChange={(e) => set({ blankScorecards: Math.max(0, Math.min(50, Math.round(+e.target.value || 0))) })} style={{ width: 72 }} />
              </label>
            )}
            {ownSheets.map((s) => (
              <label key={s.kind} className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
                <input type="checkbox" checked={o.sheets[s.kind] !== false} onChange={(e) => set({ sheets: { ...o.sheets, [s.kind]: e.target.checked } })} style={{ marginTop: 3 }} />
                <span className="col" style={{ gap: 1 }}><span style={{ fontWeight: 600 }}>{s.label}</span><span className="small muted">{s.about}{source === 'draft' && <> · <button type="button" className="linklike" onClick={() => chooseView('downloads')}>change</button></>}</span></span>
              </label>
            ))}
            {source === 'draft' && <AddPrintable pack={pack} onAdd={addFile} />}
          </section>
          <section className="card col" style={{ gap: 8 }} aria-label="Paper">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Paper</h2>
            <div className="row" style={{ gap: 14, fontSize: 14 }}>
              {(['A4', 'Letter'] as const).map((p) => <label key={p} className="row" style={{ gap: 6 }}><input type="radio" name="paper" checked={o.paper === p} onChange={() => set({ paper: p })} />{p}</label>)}
            </div>
            <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={o.inkSaver} onChange={(e) => set({ inkSaver: e.target.checked })} />Ink saver (black only, no tints)</label>
            <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={o.largePrint} onChange={(e) => set({ largePrint: e.target.checked })} />Large print (16 pt, one clue per page)</label>
          </section>
          <div className="col" style={{ gap: 8 }}>
            <button className="primary-sm" style={{ height: 44 }} onClick={print}>Print or save as PDF</button>
            <button className="ghost" onClick={openTab}>Open in a new tab</button>
            {note && <span className="small err">{note}</span>}
            <span className="small muted" style={{ lineHeight: 1.45 }}>Print at 100% scale (“Actual size”) so QR codes stay at least 20 mm. Test one tag with a phone before printing them all. Card stock or laminating helps outdoors.</span>
            {!live && <span className="small err" style={{ lineHeight: 1.45 }}>This game isn’t published yet, so its join link and QR codes won’t let anyone in. Publish it before printing.</span>}
            {keyMismatch && <span className="small err" style={{ lineHeight: 1.45 }}>The draft’s starter key ({draftKey ?? 'none'}) isn’t the published one ({key ?? 'none'}). Join cards use the published key, which is what players need; publish to switch to the new one.</span>}
            {live && unpublished && !keyMismatch && <span className="small" style={{ color: 'var(--brass-text)', lineHeight: 1.45 }}>This prints the draft, which has unpublished changes. Publish before printing tags so the codes match the live game.</span>}
            {pack === 'organiser' && <span className="small" style={{ color: 'var(--error)', lineHeight: 1.45 }}>Contains every answer and the final combination. Every page says ORGANISER ONLY.</span>}
          </div>
        </aside>
        <section className="main card flush" aria-label="Preview" style={{ overflow: 'hidden' }}>
          <iframe ref={frame} title="Print preview" srcDoc={html} style={{ width: '100%', height: 'min(80vh, 1100px)', border: 0, display: 'block', background: '#E8E4DA' }} />
        </section>
      </div>
      {view === 'tags' && (
        <div id="print-studio-tags" role="tabpanel" aria-labelledby="print-studio-tags-tab">
          <TagsForm key={game.slug} hunt={effectiveHunt(baseHunt)} live={live} setup={db.setup} slug={game.slug} options={o} onOptions={set} />
        </div>
      )}
      {view === 'stickers' && (
        <div id="print-studio-stickers" role="tabpanel" aria-labelledby="print-studio-stickers-tab">
          <StickerForm key={game.slug} hunt={effectiveHunt(baseHunt)} teams={source === 'live' ? db.teams : joinCodeCards(baseHunt)} inkSaver={o.inkSaver} onInkSaver={(inkSaver) => set({ inkSaver })} />
        </div>
      )}
      <div id="print-studio-downloads" role="tabpanel" aria-labelledby="print-studio-downloads-tab" hidden={view !== 'downloads'}>
        <NoFilesYet hunt={baseHunt} empty={!printables.some((f) => !f.unused)} draft={source === 'draft'} />
        {printables.some((f) => !f.unused) && <PrintableDownloads key={game.slug} files={printables} slug={game.slug} puzzles={baseHunt.puzzles ?? []}
          onHide={source === 'draft' ? hideFile : undefined} puzzlesHref={source === 'draft' ? O.build('puzzles') : undefined}
          onAssign={source === 'draft' ? assignFile : undefined}
          teams={(baseHunt.clueSets ?? []).map((t) => ({ id: t.id, name: t.name }))}
          checkpoints={baseHunt.stops.map((st, i) => ({ id: st.id, label: `${i + 1}. ${st.name}` }))} />}
      </div>
    </>
  );
}

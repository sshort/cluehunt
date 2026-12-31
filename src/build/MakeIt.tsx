// A puzzle card's "Make it": its steps, each with its files and card or paper, ticked off as you go.
// Ticks are kept on this device (workshop progress, not part of the hunt) against what the puzzle is
// made from, so changing the puzzle unticks what must be made again.
import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Hunt, PrintableFile } from '../shared/types';
import type { MadePuzzle } from '../shared/puzzles';
import type { PuzzleVariant } from '../shared/puzzleKit';
import { filesFor, makeFingerprint, makeSteps, type MakeStep } from '../shared/makeSteps';
import { parcelGluePictures, parcelMark, parcelSymbol, type ParcelPuzzle } from '../shared/puzzleParcel';
import { n, svgSizeMm } from '../shared/puzzleKit';
import { stopVersion } from '../shared/clueSets';
import { useOrgLinks } from '../play/GameRoutes';
import { TeamBadge } from '../components/TeamBadge';
import { PictureTest } from './PictureTest';
import { openCheckpointAt } from './Issues';
import { fileBlob, isCutFile } from './PrintableDownloads';
import { cutBy, cutChoices } from '../shared/cutMethod';
import { printFile } from './printFile';

/** A picture the Cricut prints (Print Then Cut, with its registration marks), rather than the browser. */
const printThenCut = (p: MadePuzzle) => cutBy(p) === 'printThenCut' && (p.kind === 'jigsaw' || p.kind === 'tangram' || p.kind === 'cipherWheel' || p.kind === 'scytale' || p.kind === 'acrostic');

type Ticks = Record<string, string>; // "<step>|<team key>" → the fingerprint it was made from
const storeKey = (id: string) => `cluehunt.make.${id}`;
const load = (id: string): Ticks => { try { return JSON.parse(localStorage.getItem(storeKey(id)) ?? '{}') as Ticks; } catch { return {}; } };

/** A puzzle's steps and what's been made, for its card's header and its Make it section. */
export function useMakeProgress(p: MadePuzzle, variants: PuzzleVariant[], sight: boolean) {
  const [ticks, setTicks] = useState<Ticks>(() => load(p.id));
  const steps = makeSteps(p, variants, [], sight);
  const fp = Object.fromEntries(variants.map((v) => [v.key, makeFingerprint(p, variants, v)]));
  const state = (step: string, v: PuzzleVariant): 'done' | 'changed' | '' => {
    const t = ticks[`${step}|${v.key}`];
    return !t ? '' : t === fp[v.key] ? 'done' : 'changed';
  };
  const set = (step: string, vs: PuzzleVariant[], on: boolean) => {
    const next = { ...load(p.id) };
    for (const v of vs) { if (on) next[`${step}|${v.key}`] = fp[v.key]; else delete next[`${step}|${v.key}`]; }
    if (Object.keys(next).length) localStorage.setItem(storeKey(p.id), JSON.stringify(next)); else localStorage.removeItem(storeKey(p.id));
    setTicks(next);
  };
  const made = variants.length ? steps.filter((s) => variants.every((v) => state(s.id, v) === 'done')).length : 0;
  const changed = steps.some((s) => variants.some((v) => state(s.id, v) === 'changed'));
  return { steps, state, set, made, changed, started: Object.keys(ticks).length > 0 };
}
export type MakeProgress = ReturnType<typeof useMakeProgress>;

/** "Made 2 of 5", for a puzzle card's header: nothing until a step is ticked. */
export function MadeSoFar({ progress }: { progress: MakeProgress }) {
  if (!progress.started) return null;
  return <span className={`status-chip${progress.changed ? ' warn' : progress.made === progress.steps.length ? ' ok' : ''}`} title={progress.changed ? 'The puzzle changed since you ticked some steps: make those again' : undefined}>
    {progress.changed ? 'Changed: make again' : progress.made === progress.steps.length ? 'Made' : `Made ${progress.made} of ${progress.steps.length}`}
  </span>;
}

export function MakeIt({ p, hunt, variants, files, progress, sight, workshop, edit }: {
  p: MadePuzzle; hunt: Hunt; variants: PuzzleVariant[]; files: PrintableFile[]; progress: MakeProgress; sight: boolean; workshop: boolean;
  /** Changes the puzzle (how it's cut); none when it's read-only. */
  edit?: (fn: (x: MadePuzzle) => void) => void;
}) {
  const O = useOrgLinks();
  const [team, setTeam] = useState('');
  const v = variants.length > 1 ? variants.find((x) => x.key === team) : variants[0];
  const these = v ? [v] : variants;
  const steps = makeSteps(p, variants, filesFor(files, v), sight);
  const stateOf = (s: MakeStep) => {
    const all = these.map((x) => progress.state(s.id, x));
    return all.every((x) => x === 'done') ? 'done' : all.includes('changed') ? 'changed' : '';
  };
  const short = (f: PrintableFile) => f.label.slice(f.label.indexOf(`${p.name} · `) >= 0 ? f.label.indexOf(`${p.name} · `) + p.name.length + 3 : 0);
  return (
    <section className="col make-it" aria-label="Make it" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
        <span className="small muted" style={{ flex: '1 1 260px' }}>Print, cut, put together and test it. Tick each step as you go: ticks stay on this device.</span>
        {variants.length > 1 && <>
          <span className="small muted">Making for</span>
          <button type="button" className="mini" aria-pressed={!v} onClick={() => setTeam('')}>All teams</button>
          {variants.map((x) => <button key={x.key} type="button" className="mini" aria-pressed={x.key === v?.key} onClick={() => setTeam(x.key)}>{x.team && <TeamBadge mark={x.team} size={16} />} {x.name}</button>)}
        </>}
      </div>
      <CutChoice p={p} edit={edit} />
      {!files.length && <span className="small" style={{ color: 'var(--brass-text)' }}>No files yet: it’s not ready. See Design it.</span>}
      <ol className="make-steps">
        {steps.map((s, i) => {
          const st = stateOf(s);
          return (
            <li key={s.id} className="make-step" data-state={st || undefined}>
              <label className="row" style={{ gap: 10, alignItems: 'center' }}>
                <input type="checkbox" checked={st === 'done'} onChange={(e) => progress.set(s.id, these, e.target.checked)} />
                <b>{i + 1}. {s.title}</b>
                {st === 'changed' && <span className="small" style={{ color: 'var(--brass-text)' }}>The puzzle has changed since: do it again</span>}
              </label>
              <p className="small">{s.text}</p>
              {s.use && <p className="small"><b>Use:</b> {s.use}</p>}
              {p.kind === 'parcel' && s.id === 'glue' && <GluePictures p={p} variants={variants} these={these} />}
              {s.material && <p className="small muted"><b>{s.material.item}:</b> {s.material.advice}</p>}
              {s.warning && <p className="small" style={{ color: 'var(--brass-text)' }}>{s.warning}</p>}
              {s.files.length > 0 && <ul className="make-files">
                {s.files.map((f) => <li key={f.fileName + f.label}>
                  <span title={f.description}>{short(f).charAt(0).toUpperCase() + short(f).slice(1)}</span>
                  <a className="mini" href={f.path} download={f.fileName} onClick={f.png ? savePng(f) : undefined} aria-label={`Download ${short(f)}`} title={f.description}>Download</a>
                  {!isCutFile(f) && <button type="button" className="mini" onClick={() => void printFile(f).catch(() => alert('Couldn’t print that: its picture didn’t load. Check your connection and try again.'))} aria-label={`Print ${short(f)}`}
                    title={printThenCut(p) ? 'Prints it here at its real size, to cut by hand. For Cricut Print Then Cut, print it from Design Space instead: that adds the marks the Cricut reads.' : 'Prints it at its real size: keep the print dialog’s scale at 100% (no “fit to page”).'}>Print</button>}
                  {(isCutFile(f) || (f.png && printThenCut(p))) && <DesignSpaceSize f={f} />}
                </li>)}
              </ul>}
              <UploadHelp files={s.files.filter((f) => isCutFile(f) || printThenCut(p))} />
              {s.check && <Check p={p} hunt={hunt} variants={variants} these={these} kind={s.check} workshop={workshop} onArrival={(key) => openCheckpointAt(p.stopId, 'arrival', key)} arrivalHref={O.build()} />}
            </li>
          );
        })}
      </ol>
      {!workshop && <span className="small muted">To print every puzzle at once, or a whole team’s pack: <Link to={`${O.build('print')}?tab=downloads`}>Print → Puzzle files</Link>.</span>}
    </section>
  );
}

/** A parcel's insert: which way round its two sides are glued, for the teams being made. Organisers only: the answers are ringed. */
function GluePictures({ p, variants, these }: { p: ParcelPuzzle; variants: PuzzleVariant[]; these: PuzzleVariant[] }) {
  return (
    <div className="glue-pictures">
      {parcelGluePictures(p, variants, these).map((x) => (
        <figure key={x.title}>
          <img src={`data:image/svg+xml,${encodeURIComponent(x.svg)}`} alt={`${x.title}. ${x.text}`} />
          <figcaption className="small"><b>{x.title}.</b> {x.text}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** What the finished puzzle should show, team by team, and the camera test where its checkpoint is a Sight one. */
function Check({ p, hunt, variants, these, kind, workshop, onArrival, arrivalHref }: {
  p: MadePuzzle; hunt: Hunt; variants: PuzzleVariant[]; these: PuzzleVariant[]; kind: 'read' | 'sight' | 'scan'; workshop: boolean; onArrival: (key: string) => void; arrivalHref: string;
}) {
  const stop = hunt.stops.find((s) => s.id === p.stopId);
  if (kind === 'sight' && stop && !workshop) {
    if (these.length > 1) return <p className="small muted">Pick a team under Making for, to test its puzzle with the camera.</p>;
    const v = these[0];
    if (!stopVersion(hunt, stop, v.key).sight?.refs.length) return <p className="small" style={{ color: 'var(--brass-text)' }}>No reference photo yet: add one on <Link to={arrivalHref} onClick={() => onArrival(v.key)}>the checkpoint’s arrival step</Link> (Use {p.name}’s picture).</p>;
    return <PictureTest kind="sight" hunt={hunt} stop={stop} teamId={v.key} />;
  }
  const shows = (p.kind === 'jigsaw' || (p.kind === 'tangram' && p.face === 'picture')) ? p.answerOnPicture : true;
  const reads = these.filter((x) => x.answer);
  if (!shows || !reads.length) return null;
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
      {reads.map((x) => <li key={x.key}>{x.name}{p.kind === 'parcel' ? `, the ${parcelSymbol(variants, x).name} ${parcelMark(p)}` : ''}: it should {kind === 'scan' ? 'scan as' : 'read'} <b style={{ letterSpacing: '.08em' }}>{x.answer}</b></li>)}
    </ul>
  );
}

/**
 * How to get a step's Cricut files into Design Space. Cricut lets no other app put a file on its canvas,
 * so it's upload by hand: these steps, and each file's size to check.
 */
const inchesOf = (mm: number) => (mm / 25.4).toFixed(2);

/**
 * The size a file must be in Design Space, beside its download. A picture (PNG) always comes in too
 * big, and Make It then says the image is too large, so it says to set the width; a cut file (SVG)
 * keeps its size, so it says what to check.
 */
function DesignSpaceSize({ f }: { f: PrintableFile }) {
  const z = svgSizeMm(f.path);
  if (!z) return null;
  return f.png
    ? <span className="ds-size">In Design Space: padlock locked, set <b>W to {inchesOf(z.w)} in</b> ({n(z.w / 10)} cm), so it’s {z.w} × {z.h} mm. It comes in too big, and Make It says the image is too large.</span>
    : <span className="ds-size muted">In Design Space it should be {z.w} × {z.h} mm ({inchesOf(z.w)} × {inchesOf(z.h)} in).</span>;
}

function UploadHelp({ files }: { files: PrintableFile[] }) {
  if (!files.length) return null;
  const inches = inchesOf;
  return (
    <details className="small">
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Getting {files.length > 1 ? 'them' : 'it'} into Cricut Design Space</summary>
      <ol style={{ margin: '6px 0 0', paddingLeft: 20, lineHeight: 1.6 }}>
        <li>Download {files.length > 1 ? 'the files' : 'the file'} above.</li>
        <li>In Cricut Design Space, start a new project, then <b>Upload</b> → <b>Upload Image</b> → <b>Browse</b>, and choose {files.length > 1 ? 'a file' : 'it'} from your Downloads folder. Upload it, select it and <b>Add to Canvas</b>.{files.length > 1 ? ' Do the same for each file.' : ''}</li>
        <li>Set the size on the canvas{files.length > 1 ? ', file by file' : ''}. A picture (.png) always comes in too big, and Make It then says the image is too large: select it, keep the padlock locked and type in its width (W). Check a cut file (.svg) too:
          <ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>
            {files.map((f) => { const z = svgSizeMm(f.path); return <li key={f.fileName + f.label}>{f.fileName}: {z ? <b>{z.w} × {z.h} mm ({inches(z.w)} × {inches(z.h)} in)</b> : 'as set in the step'}</li>; })}
          </ul>
        </li>
        <li>Then follow the step above. Uploads stay in Design Space’s <b>Uploads</b>, and a saved project keeps the canvas for next time.</li>
      </ol>
    </details>
  );
}

/** How a puzzle that's printed and cut gets cut, for kinds with a choice (cutMethod.ts): its files and steps follow it. */
function CutChoice({ p, edit }: { p: MadePuzzle; edit?: (fn: (x: MadePuzzle) => void) => void }) {
  const choices = cutChoices(p);
  if (!choices.length) return null;
  const now = cutBy(p);
  const chosen = choices.find((c) => c.key === now)!;
  const choose = (key: typeof now) => edit?.((x) => {
    x.cutBy = key!;
    if (x.kind === 'jigsaw' || x.kind === 'tangram') x.guideLines = key === 'hand'; // older copies of the app read this
  });
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" role="radiogroup" aria-label="How you’ll cut it" style={{ gap: 6, alignItems: 'center' }}>
        <span className="small" style={{ fontWeight: 600, marginRight: 4 }}>How you’ll cut it</span>
        {choices.map((c, i) => <button key={c.key} type="button" role="radio" className="mini" aria-checked={c.key === now} aria-pressed={c.key === now} disabled={!edit}
          onClick={() => c.key !== now && choose(c.key)}>{c.label}{i === 0 ? ' (suggested)' : ''}</button>)}
      </div>
      <span className="small muted">{chosen.blurb} The files and steps below follow it.</span>
    </div>
  );
}

/** A file saved as a PNG (Print Then Cut pictures) is drawn from its SVG first, then saved. */
const savePng = (f: PrintableFile) => (e: ReactMouseEvent) => {
  e.preventDefault();
  void fileBlob(f).then((blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = f.fileName ?? 'picture.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, () => alert('Could not make that PNG.'));
};

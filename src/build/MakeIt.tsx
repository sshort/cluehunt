// A puzzle card's "Make it": its steps, each with its files and card or paper, ticked off as you go.
// Ticks are kept on this device (workshop progress, not part of the hunt) against what the puzzle is
// made from, so changing the puzzle unticks what must be made again.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Hunt, PrintableFile } from '../shared/types';
import type { MadePuzzle } from '../shared/puzzles';
import type { PuzzleVariant } from '../shared/puzzleKit';
import { filesFor, makeFingerprint, makeSteps, type MakeStep } from '../shared/makeSteps';
import { parcelSymbol } from '../shared/puzzleParcel';
import { svgSizeMm } from '../shared/puzzleKit';
import { stopVersion } from '../shared/clueSets';
import { useOrgLinks } from '../play/GameRoutes';
import { TeamBadge } from '../components/TeamBadge';
import { PictureTest } from './PictureTest';
import { openCheckpointAt } from './Issues';
import { isCutFile } from './PrintableDownloads';
import { cutBy, cutChoices } from '../shared/cutMethod';
import { printFile } from './printFile';

/** A picture the Cricut prints (Print Then Cut, with its registration marks), rather than the browser. */
const printThenCut = (p: MadePuzzle) => cutBy(p) === 'printThenCut' && (p.kind === 'jigsaw' || p.kind === 'tangram' || p.kind === 'cipherWheel' || p.kind === 'scytale');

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
  return <span className="small muted">· Made {progress.made} of {progress.steps.length}{progress.changed && <span style={{ color: 'var(--brass-text)' }}> · changed since: make it again</span>}</span>;
}

export function MakeIt({ p, hunt, variants, files, progress, sight, workshop, edit }: {
  p: MadePuzzle; hunt: Hunt; variants: PuzzleVariant[]; files: PrintableFile[]; progress: MakeProgress; sight: boolean; workshop: boolean;
  /** Changes the puzzle (how it's cut); none when it's read-only. */
  edit?: (fn: (x: MadePuzzle) => void) => void;
}) {
  const O = useOrgLinks();
  const [team, setTeam] = useState('');
  const [cricut, setCricut] = useState<{ step: string; file: PrintableFile } | null>(null);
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
              {s.material && <p className="small muted"><b>{s.material.item}:</b> {s.material.advice}</p>}
              {s.warning && <p className="small" style={{ color: 'var(--brass-text)' }}>{s.warning}</p>}
              {s.files.length > 0 && <div className="row wrap" style={{ gap: 6 }}>
                {s.files.map((f) => <span key={f.fileName + f.label} className="row" style={{ gap: 0 }}>
                  <a className="btn sm ghost" href={f.path} download={f.fileName} title={f.description}>Download {short(f)}</a>
                  {(isCutFile(f) || printThenCut(p)) && <button type="button" className="btn sm ghost" style={{ marginLeft: 4 }} aria-label={`Open ${short(f)} in Cricut Design Space`}
                    title="Downloads it and opens the Cricut Design Space app, with how to upload it" onClick={() => { downloadFile(f); openDesignSpace(); setCricut({ step: s.id, file: f }); }}>Cricut</button>}
                  {!isCutFile(f) && <button type="button" className="btn sm ghost" style={{ marginLeft: 4 }} onClick={() => void printFile(f)} aria-label={`Print ${short(f)}`}
                    title={printThenCut(p) ? 'Prints it here at its real size, to cut by hand. For Cricut Print Then Cut, print it from Design Space instead: that adds the marks the Cricut reads.' : 'Prints it at its real size: keep the print dialog’s scale at 100% (no “fit to page”).'}>Print</button>}
                </span>)}
              </div>}
              {cricut?.step === s.id && <CricutHelp file={cricut.file} step={s} onClose={() => setCricut(null)} />}
              {s.check && <Check p={p} hunt={hunt} variants={variants} these={these} kind={s.check} workshop={workshop} onArrival={(key) => openCheckpointAt(p.stopId, 'arrival', key)} arrivalHref={O.build()} />}
            </li>
          );
        })}
      </ol>
      {!workshop && <span className="small muted">To print every puzzle at once, or a whole team’s pack: <Link to={`${O.build('print')}?tab=downloads`}>Print → Downloads</Link>.</span>}
    </section>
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
    if (!stopVersion(hunt, stop, v.key).sight?.refs.length) return <p className="small" style={{ color: 'var(--brass-text)' }}>No reference photo yet: add one on <Link to={arrivalHref} onClick={() => onArrival(v.key)}>the checkpoint’s Arrival tab</Link> (Use {p.name}’s picture).</p>;
    return <PictureTest kind="sight" hunt={hunt} stop={stop} teamId={v.key} />;
  }
  const shows = (p.kind === 'jigsaw' || (p.kind === 'tangram' && p.face === 'picture')) ? p.answerOnPicture : true;
  const reads = these.filter((x) => x.answer);
  if (!shows || !reads.length) return null;
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
      {reads.map((x) => <li key={x.key}>{x.name}{p.kind === 'parcel' ? `, the ${parcelSymbol(variants, x).name} under the tick` : ''}: it should {kind === 'scan' ? 'scan as' : 'read'} <b style={{ letterSpacing: '.08em' }}>{x.answer}</b></li>)}
    </ul>
  );
}

/**
 * The Design Space app (Windows and Mac) answers cricut: links; this one opens its design screen. Cricut
 * has none that loads a file, and design.cricut.com is only a page about the app.
 */
const DESIGN_SPACE = 'cricut://design-space';
/** Open the app in place: a new tab would stay blank. The browser may ask first. */
function openDesignSpace() {
  const a = document.createElement('a');
  a.href = DESIGN_SPACE;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadFile(f: PrintableFile) {
  const a = document.createElement('a');
  a.href = f.path;
  a.download = f.fileName ?? 'puzzle.svg';
  document.body.appendChild(a);
  a.click();
  a.remove();
}


/** Cricut doesn't let other sites send it a file, so: downloaded, Design Space opened, and how to upload it. */
function CricutHelp({ file, step, onClose }: { file: PrintableFile; step: MakeStep; onClose: () => void }) {
  const size = svgSizeMm(file.path);
  const inches = (mm: number) => (mm / 25.4).toFixed(2);
  return (
    <div className="note small" role="status" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <b style={{ flex: 1 }}>Into Cricut Design Space</b>
        <button type="button" className="mini" onClick={onClose}>Done</button>
      </div>
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
        <li><b>{file.fileName}</b> is in your Downloads folder, and Design Space is opening (your browser may ask first: allow it). Nothing? <a href={DESIGN_SPACE}>Open it again</a>, or start Cricut Design Space yourself.</li>
        <li><b>The file doesn’t appear by itself:</b> Cricut lets no other app put a file on its canvas. In Design Space start a new project, then <b>Upload</b> → <b>Upload Image</b> → <b>Browse</b>, and choose {file.fileName} from Downloads. Upload it, select it and <b>Add to Canvas</b>.</li>
        {size && <li>Check its size on the canvas: <b>{size.w} × {size.h} mm</b> ({inches(size.w)} × {inches(size.h)} in). If it differs, unlock the size and type it in.</li>}
        <li>Then: {step.text}</li>
      </ol>
    </div>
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

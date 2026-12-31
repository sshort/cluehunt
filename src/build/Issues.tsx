// Builder → Issues: everything in the draft to sort out (src/shared/issues.ts), each with a button
// that fixes it where one tap can, and a link to where it's fixed otherwise.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { huntIssues, type Issue, type IssueFix } from '../shared/issues';
import { SIGHT_FP } from '../shared/sight';
import { saveDraft, useDB, useOpenGame } from '../shared/store';
import type { Hunt, SightStop } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { freshFingerprints, viewFromPicture } from './SightTab';
import { moveToWorkshop } from './Puzzles';
import { stalePuzzleRefs } from '../shared/sightPuzzle';

const TAB_NAMES = { clue: 'Clue', arrival: 'How they arrive', activity: 'What players do', place: 'Map and GPS' } as const;
const PAGE_NAMES: Record<string, string> = { features: 'How it plays', goal: 'Goal', puzzles: 'Puzzles', teams: 'Teams', print: 'Print', tags: 'Print → Tags' };

/** Open a checkpoint in the Builder at one of its steps (in a team's version), as Puzzles does. */
export function openCheckpointAt(stopId: string, tab: string, teamId = '') {
  sessionStorage.setItem('cluehunt.build.sel', stopId);
  sessionStorage.setItem('cluehunt.build.tab', tab);
  sessionStorage.setItem('cluehunt.build.team', teamId);
}

/** Where an issue's Open link goes, and what it says. */
export function useIssueLink() {
  const O = useOrgLinks();
  const nav = useNavigate();
  return (fix: IssueFix, hunt: Hunt) => {
    if (typeof fix === 'string') return { label: `Open ${PAGE_NAMES[fix]}`, go: () => nav(fix === 'tags' ? `${O.build('print')}?tab=tags` : O.build(fix)) };
    const stop = hunt.stops.find((s) => s.id === fix.stopId);
    const team = 'teamId' in fix && fix.teamId ? hunt.clueSets?.find((c) => c.id === fix.teamId) : undefined;
    return {
      label: `Open ${stop?.name ?? 'the checkpoint'}${team ? ` (${team.name})` : ''} · ${TAB_NAMES[fix.tab]}`,
      go: () => { openCheckpointAt(fix.stopId, fix.tab, 'teamId' in fix ? fix.teamId : ''); nav(O.build()); },
    };
  };
}

/** Every Sight reference photo in the hunt (default and team versions) fingerprinted again where it's older. */
async function updateAllFingerprints(hunt: Hunt): Promise<{ hunt: Hunt; failed: string[] }> {
  const next = structuredClone(hunt);
  const failed: string[] = [];
  const fresh = async (sight: SightStop | undefined, where: string) => {
    if (!sight?.refs.some((r) => r.photo && r.fp !== SIGHT_FP)) return;
    const r = await freshFingerprints(sight.refs);
    sight.refs = r.refs;
    failed.push(...r.failed.map((m) => `${where}, ${m}`));
  };
  for (const s of next.stops) {
    if (s.type !== 'Sight') continue;
    await fresh(s.sight, s.name);
    for (const c of next.clueSets ?? []) await fresh(c.overrides[s.id]?.sight, `${s.name} (${c.name})`);
  }
  return { hunt: next, failed };
}

/** Reference photos made from puzzle pictures that have changed since: made again from the pictures now. */
async function updatePuzzlePictures(hunt: Hunt): Promise<{ hunt: Hunt; failed: string[] }> {
  const next = structuredClone(hunt);
  const failed: string[] = [];
  for (const old of stalePuzzleRefs(hunt)) {
    const stop = next.stops.find((s) => s.id === old.stopId)!;
    const sight = old.teamId ? next.clueSets?.find((c) => c.id === old.teamId)?.overrides[old.stopId]?.sight : stop.sight;
    if (!sight) continue;
    try {
      const { ref, ghost } = await viewFromPicture(old.picture);
      // Same place, same heading: the view is the same, its picture new.
      sight.refs[old.index] = { ...sight.refs[old.index], ...ref, fromPuzzle: { id: old.puzzle.id, picture: old.picture } };
      if (old.index === 0 && sight.ghost) sight.ghost = ghost;
    } catch (e) {
      failed.push(`${stop.name}: ${e instanceof Error ? e.message : 'couldn’t load the picture.'}`);
    }
  }
  return { hunt: next, failed };
}

export function IssuesSection() {
  const db = useDB();
  const hunt = db.draft;
  const issues = huntIssues(hunt, { setup: db.setup, slug: useOpenGame().slug });
  const link = useIssueLink();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const quick = (i: Issue) => {
    const next = structuredClone(hunt);
    i.quickFix!.apply(next);
    saveDraft(next);
    setNote(`Done: ${i.quickFix!.label.toLowerCase()}.`);
  };
  const fingerprints = async (what: 'fingerprints' | 'pictures') => {
    setNote('');
    setBusy(what === 'pictures' ? 'Updating the reference photos… (the first time loads about 8 MB)' : 'Updating the fingerprints… (the first time loads about 8 MB)');
    try {
      const r = await (what === 'pictures' ? updatePuzzlePictures : updateAllFingerprints)(hunt);
      saveDraft(r.hunt);
      setNote(r.failed.length ? `Some couldn’t be updated: ${r.failed.join(' ')}` : what === 'pictures' ? 'Reference photos updated to the puzzles’ pictures.' : 'Fingerprints updated.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Couldn’t update the fingerprints.');
    } finally {
      setBusy('');
    }
  };
  const toWorkshop = async (ids: string[]) => {
    setNote('');
    setBusy('Saving to the Workshop…');
    try {
      const failed = await moveToWorkshop(ids);
      setNote(failed.length ? `Some couldn’t be moved: ${failed.join(' ')}` : `Moved to the Workshop: ${ids.length > 1 ? 'they’re' : 'it’s'} there for any hunt.`);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 960, margin: '0 auto', gap: 16 }}>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Issues</h2>
        <span className="small muted" style={{ lineHeight: 1.45 }}>
          {issues.length
            ? <>Things in this draft to sort out. A green button sorts one out in one tap; <b>Open</b> goes to where it’s fixed. Changes reach players after you publish.</>
            : 'Nothing to sort out: this draft is ready to publish.'}
        </span>
        {note && <div className="note" role="status">{note}</div>}
        {busy && <div className="note" role="status">{busy}</div>}
      </section>
      {issues.length > 0 && <section className="card r16 issues">
        {issues.map((i) => {
          const open = link(i.fix, hunt);
          return (
            <div key={i.text} className="issue">
              <span className="grow" style={{ lineHeight: 1.45 }}>
                {i.blocks && <span className="tag issue-blocks">Stops publishing</span>} {i.text}
              </span>
              <span className="row" style={{ gap: 8, flexShrink: 0 }}>
                {i.quickFix && <button className="btn sm" onClick={() => quick(i)}>{i.quickFix.label}</button>}
                {i.fingerprints && <button className="btn sm" disabled={!!busy} onClick={() => void fingerprints('fingerprints')}>Update fingerprints</button>}
                {i.toWorkshop && <button className="btn sm" disabled={!!busy} onClick={() => void toWorkshop(i.toWorkshop!)}>Move to the Workshop</button>}
                {i.puzzlePictures && <button className="btn sm" disabled={!!busy} onClick={() => void fingerprints('pictures')}>Use the new pictures</button>}
                <button className="ghost sm" onClick={open.go}>{open.label}</button>
              </span>
            </div>
          );
        })}
      </section>}
    </div>
  );
}

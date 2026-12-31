// Builder → Checkpoints: the list, and one checkpoint's editor, on two tabs. "What players do" is the
// checkpoint as numbered steps in the order players meet them (clue, arrival, puzzle, mini-game,
// message, question, what they get): only the ones it uses, each opening to edit, one at a time, with
// Add for the rest. "Hiding and printing" is for whoever sets it up. Each Builder team's version is the
// same page, part by part: its own, or the default's (teamParts.ts). On a phone both are one list, and
// each step opens full screen (?cp=…&part=…, so the phone's Back button works).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useWide } from '../components/useWide';
import { useOrgLinks } from '../play/GameRoutes';
import { CHALLENGE_KINDS } from '../shared/challenges';
import { checkpointNeeds, type CheckpointTab } from '../shared/checkpointInfo';
import { stopVersion } from '../shared/clueSets';
import * as E from '../shared/engine';
import { featuresForStopType, featuresOf, savedFeatures } from '../shared/features';
import { moveStop } from '../shared/games';
import { goalSummary } from '../shared/goal';
import { mysteryTitle } from '../shared/mysteryWord';
import { checkpointWord, puzzleAnswerOptional, puzzleFor, puzzleName, puzzlesAt } from '../shared/puzzles';
import { useCloudStatus } from '../shared/store';
import { sameCode } from '../shared/tags';
import { clearTeamAt, clearTeamPart, giveTeamPart, hasTeamPart, listOf, possessive, TEAM_PARTS, teamName, teamPartsAt, teamsWithPart, type TeamPart } from '../shared/teamParts';
import type { ClueSet, ClueSetOverride, Hunt, MatchRule, Stop, StopType } from '../shared/types';
import { chimesLength, chimesMelodyName } from '../shared/xmas';
import { ARRIVALS, arrivalOf, BasicsStrip, ChallengeEditor, CodeField, type Arrival, type Edit, Field, instructionWhen, isFinale, MapFields, ordinal, SpotFields, TagsHere } from './CheckpointFields';
import { CheckpointList, SpotSummary } from './CheckpointList';
import { GoalCard, GoalLine } from './GoalCard';
import { PhotoTab } from './PhotoTab';
import { CheckpointPuzzles } from './Puzzles';
import { SightTab } from './SightTab';
import { useDraft } from './useDraft';

type Tab = 'do' | 'place';
const TABS: [Tab, string][] = [['do', 'What players do'], ['place', 'Hiding and printing']];
/** Everything that opens to edit, and its name as a phone's screen. */
const STEPS = { clue: 'Clue and hints', arrival: 'How they arrive', puzzle: 'Physical puzzle', challenge: 'Mini-game', message: 'Message', answer: 'Question', gm: 'Games Master check', lock: 'The lock', spot: 'Hiding spot', map: 'Map and GPS' };
type StepId = keyof typeof STEPS;
const isStep = (x: string | null): x is StepId => !!x && Object.hasOwn(STEPS, x);
const tabOf = (id: StepId | ''): Tab => (id === 'spot' || id === 'map' ? 'place' : 'do');

/** What every part of the editor needs: the checkpoint, and whose version of it is showing. */
interface Ctx {
  hunt: Hunt;
  /** The default version. */
  stop: Stop;
  /** The version showing: the default's, or the team's with the default filling its gaps. */
  shown: Stop;
  team?: ClueSet;
  set: (fn: (h: Hunt) => void) => void;
  /** Change the default version. */
  edit: Edit;
  toDefault: () => void;
  /** The step that's open to edit, and opening or closing one. */
  at: StepId | '';
  open: (step: StepId) => void;
  close: () => void;
}

const own = (c: Ctx, part: TeamPart) => !!c.team && hasTeamPart(c.team.overrides[c.stop.id], part);
/** A team's view of a part that follows the default: shown, not edited (that would change every team's). */
const locked = (c: Ctx, part: TeamPart) => !!c.team && !own(c, part);

/** Change one team's own version of this checkpoint. */
const editOwn = (c: Ctx, fn: (o: ClueSetOverride) => void) => c.set((h) => {
  const o = h.clueSets?.find((t) => t.id === c.team!.id)?.overrides[c.stop.id];
  if (o) fn(o);
});
/** The mini-game and photo editors change a Stop: here, the team's own mini-game or photo. */
const editMedia = (c: Ctx, key: 'challenge' | 'photo'): Edit => (fn) => c.set((h) => {
  const o = h.clueSets?.find((t) => t.id === c.team!.id)?.overrides[c.stop.id];
  const base = h.stops.find((s) => s.id === c.stop.id);
  if (!o || !base) return;
  const copy = structuredClone({ ...base, ...(o[key] ? { [key]: o[key] } : {}) }) as Stop;
  fn(copy);
  if (copy[key]) (o as Record<string, unknown>)[key] = copy[key];
});

/** Enough lines to show the text without scrolling. */
const rowsFor = (text: string, perLine: number, min = 1) => Math.min(8, Math.max(min, text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0)));

/* ---------------- Whose it is ---------------- */

/** Beside a part's heading: whose it is, and the one action that changes that. Nothing for a hunt with no teams. */
function Whose({ c, part, missing, canGive = true, give, onGive }: { c: Ctx; part: TeamPart; missing?: boolean; canGive?: boolean; give?: string; onGive?: () => void }) {
  const teams = c.hunt.clueSets ?? [];
  if (!teams.length) return null;
  if (!c.team) {
    const with_ = teamsWithPart(c.hunt, c.stop, part);
    if (!with_.length) return missing ? null : <span className="small muted">Same for every team</span>;
    return <span className="small muted">{with_.length === teams.length && teams.length > 2 ? 'Every team has its own' : `${listOf(with_.map(teamName))} ${with_.length > 1 ? 'have their own' : 'has its own'}`}</span>;
  }
  const { team } = c;
  const name = teamName(team);
  if (own(c, part)) return (
    <span className="cp-whose">
      <span className="own-tag">{possessive(name)} own</span>
      <button type="button" className="linklike cp-link" onClick={() => c.set((h) => clearTeamPart(h, c.stop.id, team.id, part))}>{missing ? 'Remove it' : 'Use the default'}</button>
    </span>
  );
  return (
    <span className="cp-whose">
      {!missing && <span className="small muted">Same as default</span>}
      {canGive && <button type="button" className="linklike cp-link" onClick={onGive ?? (() => c.set((h) => giveTeamPart(h, c.stop.id, team.id, part as Exclude<TeamPart, 'puzzle'>)))}>{give ?? `Give ${name} their own`}</button>}
    </span>
  );
}

/** In a team's version, a part every team shares: change it in the default. */
function Shared({ c }: { c: Ctx }) {
  if (!c.team) return null;
  return <span className="cp-whose"><span className="small muted">Shared by every team</span><button type="button" className="linklike cp-link" onClick={c.toDefault}>Edit for everyone</button></span>;
}

function Part({ title, side, children }: { title: string; side?: ReactNode; children: ReactNode }) {
  return <div role="group" aria-label={title} className="col" style={{ gap: 6 }}><div className="cp-part-head"><h3>{title}</h3>{side}</div>{children}</div>;
}
const Needs = ({ c, tab }: { c: Ctx; tab: CheckpointTab }) => <>{checkpointNeeds(c.hunt, c.stop, c.team?.id).filter((n) => n.tab === tab).map((n) => <span key={n.text} className="needs-tag">{n.text}</span>)}</>;

/* ---------------- The clue and hints ---------------- */

function ClueRow({ c }: { c: Ctx }) {
  const mine = own(c, 'clue');
  const value = mine ? c.team!.overrides[c.stop.id].clue ?? '' : c.stop.clue;
  const change = (v: string) => (c.team ? editOwn(c, (o) => { o.clue = v; }) : c.edit((s) => { s.clue = v; }));
  return (
    <Part title="Clue" side={<Whose c={c} part="clue" />}>
      <textarea className="fld" aria-label={c.team ? `Clue for ${teamName(c.team)}` : 'Clue shown to players'} rows={rowsFor(value, 90, 4)} disabled={locked(c, 'clue')} value={value} placeholder={mine ? `Blank uses the default: ${c.stop.clue}` : 'The clue that leads players here'}
        onChange={(e) => change(e.target.value)}
        onBlur={() => { if (mine && !value.trim()) c.set((h) => clearTeamPart(h, c.stop.id, c.team!.id, 'clue')); }} />
      {!c.team && c.stop.notes.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <div className="spread"><b style={{ fontSize: 13 }}>Preview notes</b><button className="mini" onClick={() => c.edit((s) => { s.notes = []; })}>Clear</button></div>
          {c.stop.notes.map((n, i) => <div key={i} className="note" style={{ background: 'var(--error-bg)', color: 'var(--error)', overflowWrap: 'anywhere' }}>{n}</div>)}
        </div>
      )}
    </Part>
  );
}

function HintsRow({ c, narrow }: { c: Ctx; narrow?: boolean }) {
  const O = useOrgLinks();
  if (!featuresOf(c.hunt).hints) return null;
  const mine = own(c, 'hints') ? c.team!.overrides[c.stop.id].hints ?? [] : undefined;
  const change = (i: number, v: string) => (c.team
    ? editOwn(c, (o) => { const h = [...(o.hints ?? ['', '', ''])]; h[i] = v; o.hints = h; })
    : c.edit((s) => { s.hints[i] = v; }));
  return (
    <Part title="Hints" side={<Whose c={c} part="hints" />}>
      <div className="col" style={{ gap: 6 }}>
        {c.stop.hints.map((h, i) => {
          const value = mine ? mine[i] ?? '' : h;
          const cost = c.hunt.scoring.hintCosts[i];
          return (
            <div key={i} className="row" style={{ gap: 12 }}>
              <span className="muted" style={{ width: 52, fontSize: 13, flex: 'none' }}>{cost ? `−${cost} pts` : 'Free'}</span>
              <textarea className="fld grow" aria-label={`${c.team ? `${possessive(teamName(c.team))} hint` : 'Hint'} ${i + 1}`} rows={rowsFor(value || (mine && h) || '', narrow ? 30 : 84)} disabled={locked(c, 'hints')} value={value} placeholder={mine ? (h ? `Blank uses the default: ${h}` : 'Blank: no hint here') : ''} onChange={(e) => change(i, e.target.value)} />
            </div>
          );
        })}
      </div>
      {!c.team && <span className="small muted">Costs are set once for the whole hunt in <Link to={O.build('scoring')}>Scoring &amp; hints</Link>.</span>}
    </Part>
  );
}

/* ---------------- Arriving ---------------- */

/** Choose how players prove they're here. No check: a Clue checkpoint, or a Mini-game one if it has a game. */
const setArrival = (c: Ctx, v: Arrival) => c.set((h) => {
  const s = h.stops.find((x) => x.id === c.stop.id);
  if (!s) return;
  const type: StopType = v === 'none' ? (s.challenge ? 'Mini-game' : 'Clue') : v;
  h.features = featuresForStopType(savedFeatures(h), type);
  s.type = type;
  if (type === 'Clue' && !teamsWithPart(h, s, 'answer').length) s.answer ??= { value: '', match: 'exact', prompt: 'What did you find?' };
});

const mediaPart = (stop: Stop): 'photo' | 'sight' | undefined => (stop.type === 'Photo' ? 'photo' : stop.type === 'Sight' ? 'sight' : undefined);

/** The photo to find, or what the camera must recognise, for the version showing. */
function MediaSummary({ c, children }: { c: Ctx; children?: ReactNode }) {
  const part = mediaPart(c.stop);
  const f = featuresOf(c.hunt);
  if (!part || !f[part]) return null;
  const { photo, sight } = c.shown;
  const pictures = part === 'photo' ? (photo?.target ? [photo.target.thumb] : []) : (sight?.refs ?? []).map((r) => r.photo);
  const noun = part === 'photo' ? 'photo' : 'picture';
  const puzzle = puzzleFor(c.hunt, c.stop.id, c.team?.id ?? '');
  const ofPuzzle = part === 'sight' && puzzle && sight?.refs.some((r) => r.fromPuzzle?.id === puzzle.id);
  const missing = part === 'photo' ? !c.stop.photo?.target : !c.stop.sight?.refs.length;
  const with_ = teamsWithPart(c.hunt, c.stop, part);
  const everyTeam = !!with_.length && with_.length === c.hunt.clueSets?.length;
  return (
    <Part title={part === 'photo' ? 'Photo to find' : 'What the camera must recognise'} side={<Whose c={c} part={part} missing={missing} />}>
      {children ?? <div className="row wrap" style={{ gap: 12 }}>
        {pictures.map((src, i) => (src ? <img key={i} src={src} alt="" className="cp-thumb" /> : <span key={i} className="cp-thumb" />))}
        <span className="grow" style={{ fontSize: 14, lineHeight: 1.5, flexBasis: 180 }}>{pictures.length
          ? <>{c.team ? (own(c, part) ? `${possessive(teamName(c.team))} ${noun}` : `The default ${noun}`) : pictures.length > 1 ? `${pictures.length} ${noun}s` : `The ${noun}`}{ofPuzzle ? `: the finished ${puzzle.name || 'puzzle'}` : ''}.</>
          : c.team ? (own(c, part) ? `No ${noun} for ${teamName(c.team)} yet.` : `There’s no default ${noun}, so ${teamName(c.team)} need their own.`)
          : everyTeam ? `No default ${noun}. Every team has its own, so none is needed.` : `No ${noun} yet.`}</span>
      </div>}
    </Part>
  );
}

function CodeLine({ c }: { c: Ctx }) {
  const [open, setOpen] = useState(false);
  const { stop } = c;
  if (!c.team && (open || !stop.code.trim() || sameCode(c.hunt, stop))) return <CodeField stop={stop} edit={c.edit} hunt={c.hunt} />;
  const a = arrivalOf(stop);
  return (
    <div className="lbl">
      <span>{a === 'Live staff' ? 'Password the staff member gives' : a === 'Hidden cache' ? 'Code inside the cache' : 'Code'}</span>
      <span className="row" style={{ gap: 12, minHeight: 42 }}><b style={{ fontSize: 16, letterSpacing: '.06em', color: 'var(--ink)' }}>{stop.code}</b>{!c.team && <button type="button" className="linklike cp-link" onClick={() => setOpen(true)}>Change</button>}</span>
    </div>
  );
}

function ArrivalStep({ c }: { c: Ctx }) {
  const { stop, hunt, team } = c;
  const a = arrivalOf(stop);
  const part = mediaPart(stop);
  if (a === 'finale') return <>{team && <Shared c={c} />}<span className="small muted">Players open the lock from the final clue, so there’s nothing to scan here.</span><CodeLine key={stop.id} c={c} /></>;
  return (
    <>
      {team && <Shared c={c} />}
      <div className="col" style={{ gap: 8 }}>
        <span className="lbl">How players prove they’re here</span>
        <div role="radiogroup" aria-label="How players prove they’re here" className="row wrap" style={{ gap: 8 }}>
          {ARRIVALS.map((x) => (
            <button key={x.value} role="radio" aria-checked={a === x.value} disabled={!!team && a !== x.value} className={`chip ${a === x.value ? 'on' : ''}`} title={x.about} onClick={() => !team && a !== x.value && setArrival(c, x.value)}>{x.label}</button>
          ))}
        </div>
        <span className="small muted">{ARRIVALS.find((x) => x.value === a)?.about}{team ? '' : ' Choosing one also turns on its feature for this hunt.'}</span>
      </div>
      {team ? <CodeLine key={stop.id} c={c} /> : <CodeField stop={stop} edit={c.edit} hunt={hunt} />}
      {part && featuresOf(hunt)[part] && <div className="cp-sub">
        <MediaSummary c={c}>{locked(c, part) ? undefined : <div className="col" style={{ gap: 18 }}>
          {part === 'photo'
            ? <PhotoTab key={`${team?.id ?? ''}:${stop.id}`} stop={c.shown} edit={team ? editMedia(c, 'photo') : c.edit} hunt={hunt} teamId={team?.id} />
            : <SightTab key={`${team?.id ?? ''}:${stop.id}`} stop={c.shown} hunt={hunt} teamId={team?.id} />}
        </div>}</MediaSummary>
      </div>}
      {!team && a === 'none' && <span className="small muted">There’s nothing to scan: players go straight from the clue to the question or mini-game.</span>}
    </>
  );
}

/* ---------------- What they do there ---------------- */

const kindName = (kind: string) => CHALLENGE_KINDS.find((k) => k.kind === kind)?.name ?? kind;

/** The physical puzzle the version showing plays, and the answer it shows. */
function PuzzlePart({ c }: { c: Ctx }) {
  const [giving, setGiving] = useState(() => !!c.team && !puzzleFor(c.hunt, c.stop.id, c.team.id)); // chosen "their own", before a puzzle is picked
  const { hunt, stop, team } = c;
  const mine = own(c, 'puzzle');
  const puzzle = puzzleFor(hunt, stop.id, team?.id ?? '');
  const word = puzzle && !puzzleAnswerOptional(puzzle) ? checkpointWord(hunt, stop.id, team?.id ?? '') : '';
  const off = locked(c, 'puzzle') && !giving;
  return (
    <Part title="Physical puzzle" side={giving && !mine
      ? <button type="button" className="linklike cp-link" onClick={() => setGiving(false)}>Keep the default</button>
      : <Whose c={c} part="puzzle" missing={!puzzleFor(hunt, stop.id, '') && !mine} onGive={() => setGiving(true)} />}>
      {!off ? <CheckpointPuzzles stop={stop} team={team} /> : <span style={{ fontSize: 14 }}>{puzzle ? puzzleName(puzzle) : 'None here.'}</span>}
      {puzzle && word && off && <span className="small muted">{puzzle.name || 'It'} shows {team && own(c, 'answer') ? `${possessive(teamName(team))} own` : team ? 'the default' : 'the'} answer: <b>{word}</b></span>}
    </Part>
  );
}

/** What's set for the mini-game, in a line. */
function gameLine(c: Ctx): string {
  const g = c.shown.challenge!;
  return [kindName(g.kind) !== g.title && kindName(g.kind), g.kind === 'chimes' && `${chimesMelodyName(g)}, ${chimesLength(g)} notes`].filter(Boolean).join(': ');
}

function GamePart({ c }: { c: Ctx }) {
  const { stop, team } = c;
  const g = c.shown.challenge;
  const ignored = own(c, 'challenge') && !stop.challenge;
  return (
    <Part title="Mini-game" side={<Whose c={c} part="challenge" missing={!stop.challenge} canGive={!!stop.challenge} />}>
      {g ? (
        <div className="cp-box">
          <span className="grow" style={{ fontSize: 14, lineHeight: 1.45 }}><b>{g.title}</b>{gameLine(c) && <><br /><span className="muted">{gameLine(c)}</span></>}</span>
        </div>
      ) : <span className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
        {ignored ? `The default has no mini-game, so ${possessive(teamName(team!))} own isn’t used. Add one to the default, or remove it.`
          : team ? `None here. Add one to the default first, then ${teamName(team)} can have their own.` : 'None here.'}
      </span>}
    </Part>
  );
}

const askQuestion = (s: Stop) => { s.answer = { value: '', match: 'exact', prompt: 'What did you find?' }; };

function QuestionPart({ c }: { c: Ctx }) {
  const { hunt, stop, team } = c;
  if (!featuresOf(hunt).answers) return null;
  const a = c.shown.answer;
  const off = locked(c, 'answer');
  const with_ = teamsWithPart(hunt, stop, 'answer');
  const change = (patch: Partial<NonNullable<Stop['answer']>>) => (team
    ? editOwn(c, (o) => { o.answer = { ...o.answer!, ...patch }; })
    : c.edit((s) => { s.answer = { ...s.answer!, ...patch }; }));
  const puzzle = puzzleFor(hunt, stop.id, team?.id ?? '');
  const shows = puzzle && !puzzleAnswerOptional(puzzle) ? ` (${puzzle.name || 'the puzzle'} shows it)` : '';
  return (
    <Part title={a && stop.challenge ? 'Question, after the mini-game' : 'Question'} side={<span className="cp-whose">
      <Whose c={c} part="answer" missing={!stop.answer} give={stop.answer ? undefined : team && `Ask ${teamName(team)} a question`} />
      {!team && (stop.answer
        ? <button type="button" className="linklike cp-link" onClick={() => { c.edit((s) => { s.answer = undefined; }); if (!with_.length) c.close(); }}>Remove</button>
        : <button type="button" className="linklike cp-link" onClick={() => c.edit(askQuestion)}>{with_.length ? 'Add a default question' : 'Ask a question'}</button>)}
    </span>}>
      {a ? <>
        <textarea className="fld" aria-label="Question" rows={rowsFor(a.prompt, 90)} disabled={off} value={a.prompt} onChange={(e) => change({ prompt: e.target.value })} />
        <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
          <Field label={a.match === 'any' ? 'Accepted answer' : `${a.match === 'list' ? 'Accepted answers' : 'Correct answer'}${shows}`} flex="2 1 240px"><input className="fld sm" disabled={off || a.match === 'any'} value={a.value} placeholder={a.match === 'any' ? 'Anything they type, unless it’s blank' : undefined} onChange={(e) => change({ value: e.target.value })} /></Field>
          <Field label="How to match it" flex="1 1 200px">
            <select className="fld sm" disabled={off} value={a.match} onChange={(e) => { const match = e.target.value as MatchRule; change(match === 'any' ? { match, value: '' } : { match }); }}>
              <option value="exact">Exact, ignore capitals</option>
              <option value="list">Any from a list (comma-separated)</option>
              <option value="number">Number only</option>
              <option value="any">Any text</option>
            </select>
          </Field>
        </div>
      </> : <span className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>{team ? `No question for ${teamName(team)}.` : with_.length && with_.length === hunt.clueSets?.length ? 'No default question. Every team has its own, so none is needed.' : 'No question here.'}</span>}
    </Part>
  );
}

function MessagePart({ c }: { c: Ctx }) {
  return (
    <Part title="Message for players" side={c.team ? <Shared c={c} /> : c.stop.instruction && <button type="button" className="linklike cp-link" onClick={() => { c.edit((s) => { s.instruction = undefined; }); c.close(); }}>Remove</button>}>
      <textarea className="fld" aria-label="Message for players" rows={rowsFor(c.stop.instruction ?? '', 90, 2)} disabled={!!c.team} value={c.stop.instruction ?? ''} placeholder={c.team ? 'None' : 'e.g. Shine your UV torch on the card'} onChange={(e) => c.edit((s) => { s.instruction = e.target.value || undefined; })} />
      <span className="small muted">{instructionWhen(c.shown)}</span>
    </Part>
  );
}

function FinaleGoal({ c }: { c: Ctx }) {
  const O = useOrgLinks();
  return (
    <div className="col" style={{ gap: 8 }}>
      <span style={{ fontSize: 14, lineHeight: 1.5 }}>{goalSummary(c.hunt).join(' ')}</span>
      <Link className="mini" style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={O.build('goal')}>Change the lock and what opens it</Link>
      {!c.team && c.stop.challenge && <>
        <span className="small muted">The finale goes straight to the cryptex, so the {c.stop.challenge.title} set here is ignored.</span>
        <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => c.edit((s) => { s.challenge = undefined; })}>Remove the mini-game</button>
      </>}
    </div>
  );
}

function GameStep({ c }: { c: Ctx }) {
  const { stop, team } = c;
  // No arrival check: a mini-game makes it a Mini-game checkpoint, none a Clue one (answered from the clue).
  const editGame: Edit = (fn) => c.set((h) => {
    const s = h.stops.find((x) => x.id === stop.id);
    if (!s) return;
    fn(s);
    if (s.type === 'Clue' && s.challenge) { s.type = 'Mini-game'; h.features = featuresForStopType(savedFeatures(h), 'Mini-game'); }
    if (s.type === 'Mini-game' && !s.challenge) s.type = 'Clue';
  });
  if (!team) return <ChallengeEditor key={`game:${stop.id}`} stop={stop} edit={editGame} whose={<Whose c={c} part="challenge" missing={!stop.challenge} />} />;
  if (own(c, 'challenge') && stop.challenge) return <ChallengeEditor key={`game:${team.id}:${stop.id}`} stop={c.shown} edit={editMedia(c, 'challenge')} locked whose={<Whose c={c} part="challenge" />} />;
  return <GamePart c={c} />;
}

function GmPart({ c }: { c: Ctx }) {
  return (
    <Part title="Games Master check" side={c.team ? <Shared c={c} /> : <button type="button" className="linklike cp-link" onClick={() => { c.edit((s) => { s.gmCheck = undefined; }); c.close(); }}>Remove</button>}>
      <span className="small muted" style={{ lineHeight: 1.5 }}>Once the team solves it, their phones wait. The Games Master sees “Waiting for you” and can Approve (the points and the next clue follow) or Send back (they finish it and solve it again). Use it where a team could guess the answer without doing the puzzle.</span>
    </Part>
  );
}

/* ---------------- What they get, and the spot ---------------- */

/** What solving it gives: a digit or letter towards the goal, then the next clue. */
function givesText(c: Ctx): ReactNode {
  const { hunt, stop } = c;
  const f = featuresOf(hunt);
  const idx = hunt.stops.findIndex((s) => s.id === stop.id);
  const digits = f.cryptex && (!E.finaleOpensWithWord(hunt) || stop.digit !== undefined);
  const digitNo = hunt.stops.slice(0, idx + 1).filter((s) => s.digit !== undefined).length;
  const gives = [
    digits && stop.digit !== undefined && <span key="d">the digit <b>{stop.digit}</b> ({ordinal(digitNo)} in the code)</span>,
    hunt.mysteryWord && stop.letter && <span key="l">the letter <b>{stop.letter}</b> for {mysteryTitle(hunt)}</span>,
  ].filter(Boolean);
  const next = hunt.stops[idx + 1];
  // Teams on different routes go to different checkpoints next.
  const then = !next ? 'the end of the hunt' : isFinale(hunt, next) ? <>the final clue, to <b>{next.name}</b></> : hunt.routes ? 'their next clue' : <>the clue to <b>{next.name}</b></>;
  return <>{gives.map((g, i) => <span key={i}>{i ? ', ' : ''}{g}</span>)}{gives.length ? ', then ' : ''}{then}</>;
}

function SpotStep({ c }: { c: Ctx }) {
  if (!c.team) return <SpotFields stop={c.stop} edit={c.edit} />;
  return <><Shared c={c} /><SpotSummary stop={c.stop} />{c.stop.backupSpot && <span className="small muted">Backup: {c.stop.backupSpot}</span>}</>;
}

/* ---------------- The steps ---------------- */

function StepBody({ c, id }: { c: Ctx; id: StepId }) {
  switch (id) {
    case 'clue': return <><ClueRow c={c} /><HintsRow c={c} /></>;
    case 'arrival': return <ArrivalStep c={c} />;
    case 'puzzle': return <PuzzlePart key={`${c.team?.id}:${c.stop.id}`} c={c} />;
    case 'challenge': return <GameStep c={c} />;
    case 'message': return <MessagePart c={c} />;
    case 'answer': return <QuestionPart c={c} />;
    case 'gm': return <GmPart c={c} />;
    case 'lock': return <FinaleGoal c={c} />;
    case 'spot': return <SpotStep c={c} />;
    case 'map': return c.team ? <SpotStep c={c} /> : <MapFields stop={c.stop} edit={c.edit} hunt={c.hunt} />;
  }
}

/** One step: what happens, in a line or two; pressed, it opens to edit (on a phone, as its own screen). */
function Step({ c, id, mark, title, about, tags, phone }: { c: Ctx; id: StepId; mark?: ReactNode; title: ReactNode; about?: ReactNode; tags?: ReactNode; phone?: boolean }) {
  const open = !phone && c.at === id;
  return (
    <section className="cp-step">
      <h2>
        <button type="button" id={`step-${id}`} className="cp-step-head" aria-expanded={phone ? undefined : open} onClick={() => (open ? c.close() : c.open(id))}>
          <span aria-hidden className={`cp-step-n ${mark ? '' : 'plain'}`}>{mark ?? '•'}</span>
          <span className="cp-step-text"><span className="cp-step-title">{title}</span>{about && !open && <span className="cp-step-about">{about}</span>}{tags && <span className="cp-step-tags">{tags}</span>}</span>
          {phone ? <span aria-hidden className="cp-chev">›</span> : <span className="cp-step-do">{open ? 'Done' : c.team ? 'Open' : 'Edit'}</span>}
        </button>
      </h2>
      {open && <div className="cp-step-body"><StepBody c={c} id={id} /></div>}
    </section>
  );
}

const ARRIVE: Record<Arrival | 'finale', string> = {
  QR: 'They scan the QR code', NFC: 'They tap the NFC tag', 'QR + NFC': 'They scan the QR code or tap the NFC tag',
  'Live staff': 'They get a password from staff', 'Hidden cache': 'They find the code in a hidden cache',
  Photo: 'They find the photo with the camera', Sight: 'They point the camera at the real thing',
  none: 'No arrival check', finale: 'They open it from the final clue',
};

/** Whose the parts of a step are, when that isn't simply everyone's. */
function OwnTag({ c, parts }: { c: Ctx; parts: TeamPart[] }) {
  if (c.team) return parts.some((p) => own(c, p)) ? <span className="own-tag">{possessive(teamName(c.team))} own</span> : null;
  const with_ = (c.hunt.clueSets ?? []).filter((t) => teamPartsAt(c.stop, t).some((p) => parts.includes(p)));
  return with_.length ? <span className="own-tag">{listOf(with_.map(teamName))} {with_.length > 1 ? 'have their own' : 'has its own'}</span> : null;
}

/** The checkpoint as players meet it: the steps it uses, then buttons to add the others. */
function WhatPlayersDo({ c, phone }: { c: Ctx; phone?: boolean }) {
  const O = useOrgLinks();
  const { hunt, stop, shown, team } = c;
  const f = featuresOf(hunt);
  const finale = isFinale(hunt, stop);
  const a = arrivalOf(stop);
  const needsArrival = checkpointNeeds(hunt, stop, team?.id).some((n) => n.tab === 'arrival');
  const here = finale ? [] : puzzlesAt(hunt, stop.id);
  const puzzle = finale ? undefined : puzzleFor(hunt, stop.id, team?.id ?? '');
  // The camera looks for the finished puzzle (a jigsaw, or one its picture came from): they do it before they arrive, not after.
  const sights = [shown.sight, ...(team ? [] : (hunt.clueSets ?? []).map((t) => t.overrides[stop.id]?.sight))];
  const scanPuzzle = a === 'Sight' && (here.some((p) => p.kind === 'jigsaw') || sights.some((x) => x?.refs.some((r) => here.some((p) => p.id === r.fromPuzzle?.id))));
  const hints = f.hints ? shown.hints.filter((h) => h.trim()).length : 0;
  const answer = shown.answer;
  const used: Partial<Record<StepId, boolean>> = {
    clue: true,
    arrival: (a !== 'none' && !(a === 'finale' && finale)) || needsArrival,
    puzzle: !!puzzle || here.length > 0,
    challenge: !finale && (!!shown.challenge || own(c, 'challenge')),
    message: !!stop.instruction,
    answer: !finale && f.answers && (!!answer || (!team && teamsWithPart(hunt, stop, 'answer').length > 0)),
    gm: !finale && !!stop.gmCheck,
    lock: finale,
  };
  // One just added has nothing in it yet: it shows while it's open.
  const showing = (id: StepId) => used[id] || (!phone && c.at === id && (!team || id === 'puzzle'));
  const about: Partial<Record<StepId, ReactNode>> = {
    clue: <>{shown.clue || 'No clue yet'}{hints > 0 && <span className="muted"> · {hints} hint{hints === 1 ? '' : 's'}</span>}</>,
    arrival: a === 'none' || a === 'finale' ? '' : `${a === 'Live staff' ? 'Password' : 'Code'}: ${stop.code || 'none yet'}`,
    puzzle: puzzle ? puzzleName(puzzle) : here.length ? here.map(puzzleName).join(', ') : '',
    challenge: shown.challenge ? gameLine(c) : `Not used: the default has no mini-game`,
    message: stop.instruction,
    answer: answer ? <>{answer.prompt}<span className="muted"> · {answer.match === 'any' ? 'Any text' : answer.value.trim() ? `Answer: ${answer.value}` : 'No answer set yet'}</span></> : 'No default question',
    lock: goalSummary(hunt)[0],
  };
  const title: Record<string, ReactNode> = {
    clue: 'They read the clue', arrival: scanPuzzle ? 'They point the camera at the finished puzzle' : ARRIVE[a], puzzle: 'They do a physical puzzle',
    challenge: shown.challenge ? `They play ${shown.challenge.title || kindName(shown.challenge.kind)}` : 'Mini-game',
    message: 'They see your message', answer: 'They answer a question', gm: 'The Games Master checks their work', lock: 'They open the lock',
  };
  const parts: Partial<Record<StepId, TeamPart[]>> = { clue: ['clue', 'hints'], arrival: mediaPart(stop) ? [mediaPart(stop)!] : [], puzzle: ['puzzle'], challenge: ['challenge'], answer: ['answer'] };
  const order = (['clue', ...(scanPuzzle ? ['puzzle', 'arrival'] : ['arrival', 'puzzle']), 'challenge', 'message', 'answer', 'gm', 'lock'] as StepId[]).filter(showing);
  const adds: [StepId, string, (() => void)?][] = finale ? [['message', 'Message']] : [
    ...(f.answers ? [['answer', 'Question', () => (team ? c.set((h) => giveTeamPart(h, stop.id, team.id, 'answer')) : c.edit(askQuestion))] as [StepId, string, () => void]] : []),
    ['challenge', 'Mini-game'], ['puzzle', 'Physical puzzle'], ['message', 'Message'],
    ['gm', 'Games Master check', () => c.edit((s) => { s.gmCheck = true; })], ['arrival', 'Arrival check'],
  ];
  // A team can have its own puzzle or question; the rest is added for everyone.
  const can = adds.filter(([id]) => !showing(id) && (!team || id === 'puzzle' || id === 'answer'));
  const goal = f.cryptex || hunt.mysteryWord;
  return (
    <>
      {order.map((id, i) => <Step key={id} c={c} id={id} phone={phone} mark={i + 1} title={title[id]} about={about[id]}
        tags={<>{id === 'clue' && <Needs c={c} tab="overview" />}{id === 'arrival' && <Needs c={c} tab="arrival" />}{parts[id] && <OwnTag c={c} parts={parts[id]} />}</>} />)}
      {!finale && <section className="cp-step cp-step-head still">
        <span aria-hidden className="cp-step-n plain">→</span>
        <span className="cp-step-text"><h2 className="cp-step-title">Then they get</h2>
          <span className="cp-step-about cp-sentence">{givesText(c)}</span>
          {hunt.mysteryWord?.stopId === stop.id && <span className="small muted">{mysteryTitle(hunt)}: players unscramble their letters here, so its answer is the word.</span>}</span>
        {goal && <Link className="cp-link" to={O.build('goal')}>Change on Goal</Link>}
      </section>}
      {(can.length > 0 || !finale) && <div className="cp-add">
        <Needs c={c} tab="activity" />
        {can.length > 0 && <span className="small muted">Add{team ? ` for ${teamName(team)}` : ''}</span>}
        {can.map(([id, label, make]) => <button key={id} type="button" className="ghost sm" onClick={() => { make?.(); c.open(id); }}>+ {label}</button>)}
      </div>}
    </>
  );
}

/** For whoever sets the checkpoint up: its code and tags, the hiding spot, and where it is on the map. */
function HidingAndPrinting({ c, phone }: { c: Ctx; phone?: boolean }) {
  const { hunt, stop, team } = c;
  const desc = stop.findMe && !/^\[.*\]$/.test(stop.findMe) ? stop.findMe : '';
  const g = E.plannedGps(stop);
  const map = [
    E.venueMapStyle(hunt) !== 'gps' && (E.onPlan(stop) ? 'On the site plan' : 'Not on the site plan yet'),
    g ? E.GPS_SOURCE[g.by] : 'No GPS location',
    featuresOf(hunt).hotCold && stop.hotCold.enabled && 'hot or cold is on',
  ].filter(Boolean).join(' · ');
  return (
    <>
      <section className="cp-step">
        <div className="cp-step-head still">
          <span aria-hidden className="cp-step-n plain">#</span>
          <span className="cp-step-text"><h2 className="cp-step-title">Code {stop.code || '(none yet)'}</h2></span>
          {!team && <button type="button" className="linklike cp-link" onClick={() => c.open('arrival')}>Change</button>}
        </div>
        <div className="cp-step-body"><TagsHere stop={stop} /></div>
      </section>
      <Step c={c} id="spot" phone={phone} title="Hiding spot" about={[desc || 'Not described yet', stop.backupSpot && `Backup: ${stop.backupSpot}`].filter(Boolean).join(' · ')} tags={team && <Needs c={c} tab="place" />} />
      {!team && <Step c={c} id="map" phone={phone} title="Map and GPS" about={map} tags={<Needs c={c} tab="place" />} />}
    </>
  );
}

/** Where a link from another page (Issues, Puzzles, Teams) lands: the step it's about. */
function stepFor(asked: string | null, hunt: Hunt, stop: Stop, teamId: string): StepId | '' {
  if (isStep(asked)) return asked;
  if (asked === 'place') return teamId ? 'spot' : 'map';
  if (asked !== 'activity' || isFinale(hunt, stop)) return '';
  const v = stopVersion(hunt, stop, teamId);
  if (puzzlesAt(hunt, stop.id).length) return 'puzzle';
  return v.challenge || stop.type === 'Mini-game' ? 'challenge' : v.answer ? 'answer' : '';
}

/* ---------------- The page ---------------- */

/** Default, then each team: whose version is showing, and how many parts each team has of its own. */
function Versions({ hunt, stop, teamId, onPick, counts }: { hunt: Hunt; stop: Stop; teamId: string; onPick: (id: string) => void; counts?: boolean }) {
  const teams = hunt.clueSets ?? [];
  if (!teams.length) return null;
  return (
    <div role="group" aria-label="Whose version of this checkpoint" className="cp-versions">
      {[{ id: '', name: 'Default', n: 0 }, ...teams.map((t) => ({ id: t.id, name: teamName(t), n: teamPartsAt(stop, t).length }))].map((v) => (
        <button key={v.id || 'default'} type="button" aria-pressed={teamId === v.id} title={v.id ? (v.n ? `${v.n} of its own` : 'Follows the default') : 'What every team sees, unless it has its own'} onClick={() => onPick(v.id)}>{v.name}{counts && v.n ? <span className="muted" style={{ fontWeight: 500 }}>, {v.n} own</span> : ''}</button>
      ))}
    </div>
  );
}

/** Which version is showing, in words: what the team has of its own here. */
function TeamBand({ c }: { c: Ctx }) {
  if (!c.team) return null;
  const parts = teamPartsAt(c.stop, c.team).map((p) => TEAM_PARTS.find((x) => x.part === p)!.name);
  const name = teamName(c.team);
  return <div className="cp-band">{parts.length ? <><b>{name}</b> have their own {listOf(parts)} here. Everything else follows the default.</> : <><b>{name}</b> see the default here.</>}</div>;
}

function MoreMenu({ items }: { items: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span ref={box} style={{ position: 'relative' }}>
      <button type="button" className="ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>More</button>
      {open && <div role="menu" className="card r12 col cp-menu">
        {items.map((x) => <button key={x.label} type="button" role="menuitem" className="menu-item" disabled={x.disabled} style={x.danger ? { color: 'var(--error)' } : undefined} onClick={() => { setOpen(false); x.onClick(); }}><b>{x.label}</b></button>)}
      </div>}
    </span>
  );
}

/** Whether a phone is on one checkpoint's screens, which take the whole page (the Builder leaves its header out). */
export function usePhoneCheckpoint(): boolean {
  const wide = useWide();
  const [params] = useSearchParams();
  return !wide && params.has('cp');
}

export function StopsSection({ status }: { status?: ReactNode }) {
  const { hunt, set } = useDraft();
  const wide = useWide();
  const cloud = useCloudStatus();
  const canEdit = !cloud.cloud || cloud.role === 'owner' || cloud.role === 'editor';
  const [params, setParams] = useSearchParams();
  // Opened at one of its tabs (Puzzles → its checkpoint, Issues → Open, a team's cell on Teams), once.
  const [asked] = useState(() => { const t = sessionStorage.getItem('cluehunt.build.tab'); sessionStorage.removeItem('cluehunt.build.tab'); return t; });
  const [selId, setSelId] = useState(() => sessionStorage.getItem('cluehunt.build.sel') ?? hunt.stops[2]?.id ?? hunt.stops[0].id);
  // Whose version is showing: the default's, or one Builder team's (kept while moving between checkpoints).
  const [teamId, setTeamId] = useState(() => sessionStorage.getItem('cluehunt.build.team') ?? '');
  const [at, setAt] = useState<StepId | ''>(() => stepFor(asked, hunt, hunt.stops.find((x) => x.id === selId) ?? hunt.stops[0], hunt.clueSets?.some((t) => t.id === teamId) ? teamId : ''));
  const [tab, setTab] = useState<Tab>(() => tabOf(at));
  const [listSel, setListSel] = useState<string | null>(null);
  const pickTeam = (id: string) => { setTeamId(id); sessionStorage.setItem('cluehunt.build.team', id); };
  const pick = (id: string) => { setSelId(id); setAt(''); sessionStorage.setItem('cluehunt.build.sel', id); };
  /** A phone's screen for a checkpoint, or one of its steps ('' the list of them). */
  const show = (id: string, part = '', replace = false) => { setParams(part ? { cp: id, part } : { cp: id }, { replace }); window.scrollTo(0, 0); };
  useEffect(() => {
    if (!asked || wide) return;
    show(selId, at, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Opening one step closes another, so bring the one that opened back into view.
  useEffect(() => {
    const head = wide && at ? document.getElementById(`step-${at}`) : null;
    head?.focus({ preventScroll: true });
    head?.scrollIntoView({ block: 'nearest' });
  }, [at, wide]);

  const phoneId = !wide ? params.get('cp') : null;
  const idx = Math.max(0, hunt.stops.findIndex((s) => s.id === (phoneId ?? selId)));
  const stop = hunt.stops[idx];
  const team = hunt.clueSets?.find((t) => t.id === teamId);
  const edit: Edit = (fn) => set((h) => { const s = h.stops.find((x) => x.id === stop.id); if (s) fn(s); });
  const c: Ctx = {
    hunt, stop, team, set, edit,
    shown: stopVersion(hunt, stop, team?.id ?? ''),
    toDefault: () => pickTeam(''),
    at,
    open: (step) => { if (wide) { setTab(tabOf(step)); setAt(step); } else show(stop.id, step); },
    close: () => (wide ? setAt('') : show(stop.id, '', true)),
  };

  const remove = () => {
    if (!confirm(`Delete “${stop.name}”?`)) return;
    const near = hunt.stops[Math.max(0, idx - 1)].id;
    set((h) => { h.stops = h.stops.filter((s) => s.id !== stop.id); });
    pick(near);
    if (!wide) setParams({}, { replace: true });
  };
  const teams = hunt.clueSets ?? [];
  const withOwn = teams.filter((t) => t.overrides[stop.id]);
  const nameOwn = (t: ClueSet) => `${possessive(teamName(t))} own ${listOf(teamPartsAt(stop, t).map((p) => TEAM_PARTS.find((x) => x.part === p)!.name)) || 'version'}`;
  const menu = (
    <MoreMenu items={[
      ...(team?.overrides[stop.id] ? [{ label: `Clear ${possessive(teamName(team))} version`, onClick: () => { if (confirm(`Clear ${nameOwn(team)} at ${stop.name}? ${teamName(team)} will see the default here.`)) set((h) => clearTeamAt(h, stop.id, team.id)); } }] : []),
      ...(withOwn.length ? [{ label: 'Make the same for every team', onClick: () => { if (confirm(`Make ${stop.name} the same for every team? This clears ${listOf(withOwn.map(nameOwn))} here.`)) { set((h) => { for (const t of withOwn) clearTeamAt(h, stop.id, t.id); }); pickTeam(''); } } }] : []),
      { label: 'Move up', disabled: idx === 0 || stop.type === 'Lockbox', onClick: () => set((h) => { moveStop(h, idx, idx - 1); }) },
      { label: 'Move down', disabled: idx >= hunt.stops.length - 2, onClick: () => set((h) => { moveStop(h, idx, idx + 1); }) },
      { label: 'Delete checkpoint', danger: true, disabled: stop.type === 'Lockbox', onClick: remove },
    ]} />
  );
  const list = (
    <CheckpointList
      hunt={hunt} wide={wide} canEdit={canEdit} team={wide ? team : undefined}
      selectedId={wide ? stop.id : listSel}
      onSelect={(id) => { if (wide) { if (id) { pick(id); setTab('do'); } } else setListSel(id); }}
      onEditAll={(id) => { pick(id); show(id); }}
    />
  );
  const chip = <span className="cp-code" title="This checkpoint’s code">{stop.code || 'No code'}</span>;

  if (!wide && !phoneId) return <div className="col" style={{ padding: '14px 14px 0', gap: 12 }}><GoalCard hunt={hunt} onOpenStop={setListSel} />{list}</div>;

  if (!wide) {
    const part = params.get('part');
    const screen = isStep(part) ? part : undefined;
    const inside = screen && STEPS[screen];
    const versions = <Versions hunt={hunt} stop={stop} teamId={team?.id ?? ''} onPick={pickTeam} />;
    return (
      <div className="cp-phone">
        <header className="cp-phone-head">
          <div className="spread">
            <button type="button" className="linklike cp-link" onClick={() => { if (inside) show(stop.id, '', true); else { setListSel(stop.id); setParams({}, { replace: true }); } }}>← {inside ? stop.name : 'All checkpoints'}</button>
            {status}
          </div>
          <div className="row wrap" style={{ gap: '4px 10px' }}><h1 className="display" style={{ fontSize: 23 }}>{inside ?? stop.name}</h1>{!inside && <>{chip}<span className="grow" />{menu}</>}</div>
          {!inside && <BasicsStrip key={stop.id} stop={stop} hunt={hunt} edit={edit} />}
          {versions}
        </header>
        {screen ? <div className="cp-tab"><StepBody c={c} id={screen} /></div>
          : TABS.map(([k, label]) => <section key={k} aria-label={label}><p className="cp-phone-title cp-phone-group">{label}</p>{k === 'do' ? <WhatPlayersDo c={c} phone /> : <HidingAndPrinting c={c} phone />}</section>)}
        {!inside && <nav className="cp-phone-foot" aria-label="Other checkpoints">
          <button type="button" className="ghost" disabled={idx === 0} onClick={() => { const id = hunt.stops[idx - 1].id; pick(id); show(id, '', true); }}>Previous</button>
          <button type="button" className="ghost" disabled={idx >= hunt.stops.length - 1} onClick={() => { const id = hunt.stops[idx + 1].id; pick(id); show(id, '', true); }}>Next checkpoint</button>
        </nav>}
      </div>
    );
  }

  const needs = checkpointNeeds(hunt, stop, team?.id);
  return (
    <div className="col" style={{ gap: 14, padding: '16px 28px 32px', maxWidth: 1280, margin: '0 auto' }}>
      <GoalLine hunt={hunt} />
      <div className="row wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 260px', maxWidth: 320 }}>{list}</div>
        <main className="card r16" style={{ flex: '999 1 560px', minWidth: 0, padding: 0, gap: 0 }}>
          <div className="row wrap" style={{ gap: '8px 16px', padding: '18px 24px 8px' }}>
            <div className="col" style={{ gap: 4, flex: '1 1 300px', minWidth: 0 }}>
              <div className="row wrap" style={{ gap: '4px 12px' }}><h1 className="display" style={{ fontSize: 26 }}>{stop.name}</h1>{chip}</div>
              <BasicsStrip key={stop.id} stop={stop} hunt={hunt} edit={edit} />
            </div>
            <Versions hunt={hunt} stop={stop} teamId={team?.id ?? ''} onPick={pickTeam} counts />
            {menu}
          </div>
          <div role="tablist" aria-label="Checkpoint settings" className="tabs" style={{ padding: '4px 24px 0', borderBottom: '1px solid var(--line)', gap: '4px 24px' }}>
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setAt(''); }}>{label}{tab !== k && needs.some((n) => (n.tab === 'place' ? 'place' : 'do') === k) ? ' ⚠' : ''}</button>
            ))}
          </div>
          <TeamBand c={c} />
          <div role="tabpanel" aria-label={TABS.find(([k]) => k === tab)![1]}>{tab === 'do' ? <WhatPlayersDo c={c} /> : <HidingAndPrinting c={c} />}</div>
        </main>
      </div>
    </div>
  );
}

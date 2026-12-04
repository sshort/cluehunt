// Builder playground for the link mini-games. It uses the same ChallengeWidget
// players see, with a local challenge and seed, so a host can try settings
// before putting them on a stop. Nothing here changes live play unless you save
// the settings to a stop and publish.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChallengeWidget } from '../play/Challenge';
import * as C from '../shared/challenges';
import { CHALLENGE_KINDS, defaultChallenge } from '../shared/challenges';
import { saveDraft, useDB } from '../shared/store';
import { CipherDialFields, KIND_FIELDS } from './ChallengeFields';
import { BELL_NOTES, WRAP_NAMES } from '../shared/xmas';
import type { Challenge, ChallengeKind } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { PictureField } from './PictureField';

const DEFAULT_SEED = 'DEMO-01';

export function MiniGamesSection() {
  const O = useOrgLinks();
  const db = useDB();
  const [kind, setKind] = useState<ChallengeKind>('marble');
  const [challenge, setChallenge] = useState<Challenge>(() => defaultChallenge('marble'));
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const [preview, setPreview] = useState(0);
  const [proof, setProof] = useState<C.Proof | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [target, setTarget] = useState('');
  const [applied, setApplied] = useState('');
  const solution = useMemo(() => C.solve(challenge, seed), [challenge, seed]);
  const solutionChecks = useMemo(() => C.verify(challenge, seed, solution), [challenge, seed, solution]);
  const proofChecks = proof ? C.verify(challenge, seed, proof) : null;
  const gameKey = JSON.stringify({ kind: challenge.kind, holdSec: challenge.holdSec, size: challenge.size, rounds: challenge.rounds, image: challenge.image, allowTilt: challenge.allowTilt, rollSpeed: challenge.rollSpeed, word: challenge.word, shift: challenge.shift, showKey: challenge.showKey, tumblers: challenge.tumblers, target: challenge.target, clicks: challenge.clicks, beats: challenge.beats, pace: challenge.pace, digits: challenge.digits, patches: challenge.patches, bearing: challenge.bearing, tolerance: challenge.tolerance, shakes: challenge.shakes, pulls: challenge.pulls, speed: challenge.speed, bulbs: challenge.bulbs, palette: challenge.palette, blocked: challenge.blocked, melody: challenge.melody, notes: challenge.notes, flaps: challenge.flaps, pattern: challenge.pattern });
  const stops = db.draft.stops;
  const configured = stops.filter((s) => s.challenge);

  const edit = (fn: (c: Challenge) => void) => {
    setChallenge((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
    setProof(null);
    setShowSolution(false);
  };

  const pickKind = (next: ChallengeKind) => {
    setKind(next);
    setChallenge(defaultChallenge(next));
    setProof(null);
    setShowSolution(false);
    setApplied('');
  };

  const loadStop = (id: string) => {
    const stop = configured.find((s) => s.id === id);
    if (!stop?.challenge) return;
    setKind(stop.challenge.kind);
    setChallenge(structuredClone(stop.challenge));
    setSeed(stop.code);
    setProof(null);
    setShowSolution(false);
    setApplied('');
  };

  const saveToStop = () => {
    const stop = stops.find((s) => s.id === target);
    if (!stop) return;
    const next = structuredClone(db.draft);
    const edited = next.stops.find((s) => s.id === stop.id);
    if (!edited) return;
    edited.challenge = structuredClone(challenge);
    saveDraft(next);
    setApplied(`Saved to “${stop.name}”. Publish to make it live.`);
    setTarget('');
  };

  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 1180, margin: '0 auto', gap: 16 }}>
      <div className="spread wrap">
        <div className="col" style={{ gap: 4 }}>
          <div className="eyebrow">BUILDER · MINI-GAMES</div>
          <h1 className="display" style={{ fontSize: 28 }}>Test every link puzzle</h1>
        </div>
        <Link to={O.build()} className="ghost">Back to checkpoints</Link>
      </div>
      <p className="muted" style={{ fontSize: 14, lineHeight: 1.5, maxWidth: 820 }}>
        Try each puzzle with the same widget players see. Change the code, size and settings, then
        save the result to a checkpoint. The preview never changes teams or scores; saving to a checkpoint only
        changes the draft until you publish.
      </p>

      <div className="row wrap" style={{ gap: 8 }}>
        {CHALLENGE_KINDS.map((k) => (
          <button key={k.kind} className={`chip ${kind === k.kind ? 'on' : ''}`} aria-pressed={kind === k.kind} title={k.blurb} onClick={() => pickKind(k.kind)}>
            {k.name}
          </button>
        ))}
      </div>

      <div className="split">
        <section className="card r16 main">
          <div className="col" style={{ gap: 4 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>{CHALLENGE_KINDS.find((k) => k.kind === kind)?.name}</h2>
            <span className="small muted">{CHALLENGE_KINDS.find((k) => k.kind === kind)?.blurb}</span>
          </div>

          <div className="row wrap" style={{ gap: 14, alignItems: 'flex-start' }}>
            <Field label="Title" flex="1 1 220px"><input className="fld sm" value={challenge.title} onChange={(e) => edit((c) => { c.title = e.target.value; })} /></Field>
            <Field label="Seed / checkpoint code" flex="0 1 170px" hint="The same code gives the same puzzle."><input className="fld sm" value={seed} onChange={(e) => { setSeed(e.target.value.toUpperCase()); setProof(null); }} /></Field>
          </div>
          <Field label="Instructions shown to players"><textarea className="fld" rows={2} value={challenge.prompt} onChange={(e) => edit((c) => { c.prompt = e.target.value; })} /></Field>

          <div className="row wrap" style={{ gap: 14, alignItems: 'flex-start' }}>
            {challenge.kind === 'button' && (
              <Field label="Hold for (seconds)" flex="0 1 170px"><input className="fld sm" type="number" min={1} max={15} value={challenge.holdSec ?? 3} onChange={(e) => edit((c) => { c.holdSec = clamp(e.target.value, 1, 15); })} /></Field>
            )}
            {challenge.kind === 'switches' && (
              <Field label="Number of switches (3–8)" flex="0 1 190px"><input className="fld sm" type="number" min={3} max={8} value={challenge.size ?? 5} onChange={(e) => edit((c) => { c.size = clamp(e.target.value, 3, 8); })} /></Field>
            )}
            {challenge.kind === 'jigsaw' && (
              <>
                <Field label="Grid (2–5 a side)" flex="0 1 170px"><input className="fld sm" type="number" min={2} max={5} value={challenge.size ?? 3} onChange={(e) => edit((c) => { c.size = clamp(e.target.value, 2, 5); })} /></Field>
                <PictureField flex="1 1 260px" label="Picture (blank = generated)" value={challenge.image} maxSide={1200} onChange={(url) => edit((c) => { c.image = url; })} />
              </>
            )}
            {challenge.kind === 'sequence' && (
              <Field label="Rounds (2–8)" flex="0 1 170px"><input className="fld sm" type="number" min={2} max={8} value={challenge.rounds ?? 4} onChange={(e) => edit((c) => { c.rounds = clamp(e.target.value, 2, 8); })} /></Field>
            )}
            {challenge.kind === 'marble' && (
              <>
                <Field label="Board size (4–7 a side)" flex="0 1 190px"><input className="fld sm" type="number" min={4} max={7} value={challenge.size ?? 5} onChange={(e) => edit((c) => { c.size = clamp(e.target.value, 4, 7); })} /></Field>
                <Field label={`Ball speed — ${C.marbleSpeedLabel(challenge)}`} flex="1 1 240px" hint="Slowest is easiest to follow on a small screen.">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="small muted">Slow</span>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={C.marbleSpeed(challenge)}
                      aria-label="Ball speed"
                      onChange={(e) => edit((c) => { c.rollSpeed = clamp(e.target.value, 1, 5); })}
                      style={{ flex: 1, minWidth: 90, accentColor: 'var(--green)' }}
                    />
                    <span className="small muted">Fast</span>
                  </div>
                </Field>
                <label className="row small" style={{ gap: 8, alignSelf: 'flex-end', paddingBottom: 10, cursor: 'pointer' }}>
                  <input type="checkbox" checked={challenge.allowTilt !== false} onChange={(e) => edit((c) => { c.allowTilt = e.target.checked; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
                  Offer tilt controls when the phone supports them
                </label>
              </>
            )}
          </div>

          {KIND_FIELDS.includes(challenge.kind) && (
            <div className="col" style={{ gap: 12, maxWidth: 420 }}>
              <CipherDialFields c={challenge} seedKey={seed} edit={edit} />
            </div>
          )}

          <div className="note" style={{ marginTop: 2 }}>
            <span className="grow">The server replays the player’s moves, so a preview here can’t skip a checkpoint. Leave the picture blank for a generated one.</span>
          </div>

          <div className="row wrap" style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <button className="mini" onClick={() => { setChallenge(defaultChallenge(kind)); setProof(null); setShowSolution(false); }}>Reset to defaults</button>
            <button className="mini" onClick={() => setShowSolution((v) => !v)}>{showSolution ? 'Hide solution' : 'Show solution'}</button>
            {configured.length > 0 && (
              <select className="fld sm" style={{ width: 'auto', minWidth: 220 }} value="" onChange={(e) => loadStop(e.target.value)} aria-label="Load settings from a checkpoint">
                <option value="">Load settings from a checkpoint…</option>
                {configured.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.code}</option>)}
              </select>
            )}
          </div>

          {showSolution && (
            <div className="note col" style={{ gap: 4, background: 'var(--tint)', color: 'var(--ink)' }}>
              <b style={{ fontSize: 13 }}>Solution for {seed || '(no code)'}</b>
              <span style={{ fontSize: 14 }}>{proofText(solution)}</span>
              <span className={solutionChecks ? 'ok' : 'err'}>{solutionChecks ? 'Server check: this proof is valid.' : 'This puzzle is not solvable with the current settings.'}</span>
            </div>
          )}

          <div className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <b style={{ fontSize: 14 }}>Save these settings to a checkpoint</b>
            <div className="row wrap">
              <select className="fld sm" style={{ width: 'auto', minWidth: 240 }} value={target} onChange={(e) => { setTarget(e.target.value); setApplied(''); }} aria-label="Checkpoint to save the mini-game to">
                <option value="">Choose a checkpoint…</option>
                {stops.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.code}</option>)}
              </select>
              <button className="primary-sm" disabled={!target} onClick={saveToStop}>Save to checkpoint</button>
            </div>
            {applied && <span className="ok">{applied}</span>}
            <span className="small muted">This replaces the checkpoint’s current link puzzle. Edit the draft in Checkpoints for the title, prompt and every other setting.</span>
          </div>
        </section>

        <aside className="card r16 side">
          <div className="spread">
            <b style={{ fontSize: 13 }}>Try it</b>
            <button className="mini" onClick={() => { setPreview((p) => p + 1); setProof(null); }}>Reset</button>
          </div>
          <ChallengeWidget key={`${preview}:${seed}:${gameKey}`} challenge={challenge} seedKey={seed} title={challenge.title} onDone={setProof} />
          {proof && (
            <div className={proofChecks ? 'ok' : 'err'} style={{ lineHeight: 1.45 }}>
              {proofChecks
                ? 'Solved — this is where the checkpoint would proceed.'
                : 'That proof did not verify. Try the solution or reset the puzzle.'}
            </div>
          )}
          <span className="small muted">Preview only. Nothing here is sent to a team.</span>
        </aside>
      </div>
    </div>
  );
}

function Field({ label, children, flex, hint }: { label: string; children: ReactNode; flex?: string; hint?: string }) {
  return (
    <label className="lbl" style={flex ? { flex } : undefined}>
      {label}
      {children}
      {hint && <span className="small muted" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

function clamp(value: string, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(+value || lo)));
}

function proofText(proof: C.Proof): string {
  switch (proof.kind) {
    case 'button':
      return `Hold for ${Math.round(proof.heldMs / 1000)} seconds.`;
    case 'switches':
      return proof.presses.length ? `Press switches ${proof.presses.map((i) => i + 1).join(', ')}.` : 'No presses are needed.';
    case 'jigsaw':
      return proof.swaps.length ? `Swap ${proof.swaps.map(([a, b]) => `${a + 1} ↔ ${b + 1}`).join(', ')}.` : 'The picture is already solved.';
    case 'sequence':
      return `Tap pads ${proof.input.map((i) => i + 1).join(', ')}.`;
    case 'marble': {
      const arrows: Record<string, string> = { up: '↑', right: '→', down: '↓', left: '←' };
      return proof.moves.length ? `Roll ${proof.moves.map((m) => `${arrows[m]} ${m}`).join(', ')}.` : 'The marble is already at the ring.';
    }
    case 'cipher':
      return `Type ${proof.text}.`;
    case 'dial':
      return `Set ${proof.final.join(' · ')}.`;
    case 'cryptex':
      return `Set the rings to ${proof.code}.`;
    case 'rhythm':
      return `Tap ${proof.intervals.map((ms) => `${ms} ms`).join(', ')} between knocks.`;
    case 'scratch':
      return `Clear ${proof.cells.length} patches and enter ${proof.code}.`;
    case 'compass':
      return `Hold ${Math.round(proof.samples[0][1])}° for three seconds.`;
    case 'steady':
      return 'Keep the bubble centred for three seconds.';
    case 'shake':
      return 'Shake or tap six times, at least a quarter-second apart.';
    case 'cracker':
      return `Pull ${proof.taps.map((t) => `${(t / 1000).toFixed(2)} s`).join(', ')} into each pull (the needle in the middle of the band).`;
    case 'lights':
      return 'Put the bulbs back round the circle in their own order; no wire then crosses.';
    case 'sleigh':
      return `Fly ${proof.path.length} roofs; the route is drawn on the board when you load it as a checkpoint.`;
    case 'chimes':
      return `Ring ${proof.notes.map((b) => BELL_NOTES[b]).join(' ')}.`;
    case 'wrapping':
      return `Fold ${proof.order.map((i) => WRAP_NAMES[i]).join(', ')}.`;
  }
}

// Builder fields for the cipher wheel, safe dial and the Christmas set, shared
// by the stop editor ("What the link opens") and the Mini-games playground. The
// solution line is for the host only; players never see it.
import { useEffect, useState, type ReactNode } from 'react';
import * as C from '../shared/challenges';
import type { Challenge, ChallengeKind, ChimesMelody, CrackerSpeed, WrapPattern } from '../shared/types';
import * as X from '../shared/xmas';

type Edit = (fn: (c: Challenge) => void) => void;

/** Kinds whose settings live here rather than inline in the editor. */
export const KIND_FIELDS: ChallengeKind[] = ['cipher', 'dial', 'cryptex', 'rhythm', 'scratch', 'compass', 'steady', 'shake', 'cracker', 'lights', 'sleigh', 'chimes', 'wrapping'];

export function CipherDialFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: Edit }) {
  switch (c.kind) {
    case 'cipher':
      return <CipherFields c={c} seedKey={seedKey} edit={edit} />;
    case 'dial':
      return <DialFields c={c} seedKey={seedKey} edit={edit} />;
    case 'cryptex':
      return <>
        <Field label="Code (3–8 letters)" hint="Blank generates a code from the checkpoint code. Put its letters in the clue or on a prop.">
          <input className="fld sm" value={c.word ?? ''} maxLength={8} placeholder={C.cryptexCode(c, seedKey)} onChange={(e) => edit((x) => { x.word = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || undefined; })} />
        </Field>
        {!c.word && <Field label="Number of rings (3–8)"><input className="fld sm" type="number" min={3} max={8} value={C.cryptexLetters(c)} onChange={(e) => edit((x) => { x.tumblers = int(e.target.value, 3, 8); })} /></Field>}
        <span className="small">Current code: <b style={{ letterSpacing: '.12em' }}>{C.cryptexCode(c, seedKey)}</b></span>
      </>;
    case 'rhythm':
      return <>
        <Field label="Knocks (4–7)"><input className="fld sm" type="number" min={4} max={7} value={C.rhythmBeats(c)} onChange={(e) => edit((x) => { x.beats = int(e.target.value, 4, 7); })} /></Field>
        <Field label="Pace"><select className="fld sm" value={C.rhythmPace(c)} onChange={(e) => edit((x) => { x.pace = Number(e.target.value); })}><option value={1}>Slow</option><option value={2}>Normal</option><option value={3}>Fast</option></select></Field>
        <span className="small">Players can request another generated pattern.</span>
      </>;
    case 'scratch':
      return <>
        <Field label="Code digits (3–6)"><input className="fld sm" type="number" min={3} max={6} value={C.scratchDigits(c)} onChange={(e) => edit((x) => { x.digits = int(e.target.value, 3, 6); })} /></Field>
        <Field label="Patches to clear (20–40)"><input className="fld sm" type="number" min={20} max={40} value={C.scratchRequired(c)} onChange={(e) => edit((x) => { x.patches = int(e.target.value, 20, 40); })} /></Field>
        <span className="small">Players can request another generated card.</span>
      </>;
    case 'compass':
      return <>
        <Field label="Target bearing (0–359°)" hint={`Blank generates ${C.compassBearing(c, seedKey)}° from the checkpoint code.`}>
          <input className="fld sm" type="number" min={0} max={359} value={c.bearing ?? ''} onChange={(e) => edit((x) => { x.bearing = e.target.value === '' ? undefined : int(e.target.value, 0, 359); })} />
        </Field>
        <Field label="Hold time (2–5 seconds)"><input className="fld sm" type="number" min={2} max={5} value={C.holdSeconds(c)} onChange={(e) => edit((x) => { x.holdSec = int(e.target.value, 2, 5); })} /></Field>
        <Field label="Bearing tolerance (5–25°)"><input className="fld sm" type="number" min={5} max={25} value={C.compassTolerance(c)} onChange={(e) => edit((x) => { x.tolerance = int(e.target.value, 5, 25); })} /></Field>
      </>;
    case 'steady':
      return <>
        <Field label="Hold time (2–5 seconds)"><input className="fld sm" type="number" min={2} max={5} value={C.holdSeconds(c)} onChange={(e) => edit((x) => { x.holdSec = int(e.target.value, 2, 5); })} /></Field>
        <Field label="Centre ring size (2–12)"><input className="fld sm" type="number" min={2} max={12} value={C.steadyTolerance(c)} onChange={(e) => edit((x) => { x.tolerance = int(e.target.value, 2, 12); })} /></Field>
        <Field label={`Ball movement: ${C.STEADY_MOTION_LABELS[C.steadyMotion(c) - 1]}`}>
          <input type="range" min={1} max={5} step={1} value={C.steadyMotion(c)} onChange={(e) => edit((x) => { x.rollSpeed = int(e.target.value, 1, 5); })} />
          <span className="small muted">How hard tilting pushes the ball and how quickly it rolls off the centre. Gentlest suits younger players.</span>
        </Field>
      </>;
    case 'shake':
      return <Field label="Shakes or taps needed (4–10)"><input className="fld sm" type="number" min={4} max={10} value={C.shakeCount(c)} onChange={(e) => edit((x) => { x.shakes = int(e.target.value, 4, 10); })} /></Field>;
    case 'cracker':
    case 'lights':
    case 'sleigh':
    case 'chimes':
    case 'wrapping':
      return <XmasFields c={c} seedKey={seedKey} edit={edit} />;
    default:
      return null;
  }
}

const int = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(+v || lo)));

function XmasFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: Edit }) {
  switch (c.kind) {
    case 'cracker':
      return (
        <>
          <Field label="Successful pulls (2–5)"><input className="fld sm" type="number" min={2} max={5} value={X.crackerPulls(c)} onChange={(e) => edit((x) => { x.pulls = int(e.target.value, 2, 5); })} /></Field>
          <Field label="Needle speed">
            <select className="fld sm" value={X.crackerSpeed(c)} onChange={(e) => edit((x) => { x.speed = e.target.value as CrackerSpeed; })}>
              {X.CRACKER_SPEEDS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
          <span className="small" style={{ lineHeight: 1.45 }}>The gold band narrows slightly with each pull; a miss retries the current pull.</span>
        </>
      );
    case 'lights':
      return (
        <>
          <Field label="Bulbs (6–14)" hint="More bulbs, more wires to untangle."><input className="fld sm" type="number" min={6} max={14} value={X.lightsBulbs(c)} onChange={(e) => edit((x) => { x.bulbs = int(e.target.value, 6, 14); })} /></Field>
          <Field label="Bulbs">
            <select className="fld sm" value={c.palette === 'warm' ? 'warm' : 'multicolour'} onChange={(e) => edit((x) => { x.palette = e.target.value === 'warm' ? 'warm' : 'multicolour'; })}>
              <option value="multicolour">Multi-colour</option>
              <option value="warm">Warm white</option>
            </select>
          </Field>
          <span className="small" style={{ lineHeight: 1.45 }}>The string has {X.lightsPuzzle(c, seedKey).edges.length} wires.</span>
        </>
      );
    case 'sleigh': {
      const b = X.sleighBoard(c, seedKey);
      return (
        <>
          <Field label="Grid (4–6 a side)"><input className="fld sm" type="number" min={4} max={6} value={X.sleighSize(c)} onChange={(e) => edit((x) => { x.size = int(e.target.value, 4, 6); })} /></Field>
          <Field label="Snowy trees blocking roofs (0–4)"><input className="fld sm" type="number" min={0} max={4} value={X.sleighBlocked(c)} onChange={(e) => edit((x) => { x.blocked = Math.min(4, Math.max(0, Math.round(+e.target.value || 0))); })} /></Field>
          <span className="small" style={{ lineHeight: 1.45 }}>{b.n * b.n - b.blocked.length} roofs; the chimney is on row {Math.floor(b.end / b.n) + 1}, column {(b.end % b.n) + 1}.</span>
        </>
      );
    }
    case 'chimes': {
      const tune = X.chimesTune(c, seedKey);
      return (
        <>
          <Field label="Carol">
            <select className="fld sm" value={X.chimesMelody(c)} onChange={(e) => edit((x) => { x.melody = e.target.value as ChimesMelody; })}>
              {X.CHIMES_MELODIES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </Field>
          <Field label="Notes to ring back (4–10)"><input className="fld sm" type="number" min={4} max={10} value={X.chimesLength(c)} onChange={(e) => edit((x) => { x.notes = int(e.target.value, 4, 10); })} /></Field>
          <span className="small" style={{ lineHeight: 1.45 }}>Bells: <b style={{ fontFamily: 'var(--mono, monospace)' }}>{tune.map((b) => X.BELL_NOTES[b]).join(' ')}</b></span>
        </>
      );
    }
    case 'wrapping': {
      const plan = X.wrapPlan(c, seedKey);
      return (
        <>
          <Field label="Flaps (3–6)"><input className="fld sm" type="number" min={3} max={6} value={X.wrapFlapCount(c)} onChange={(e) => edit((x) => { x.flaps = int(e.target.value, 3, 6); })} /></Field>
          <Field label="Paper">
            <select className="fld sm" value={c.pattern ?? 'candy'} onChange={(e) => edit((x) => { x.pattern = e.target.value as WrapPattern; })}>
              <option value="candy">Candy cane</option>
              <option value="tartan">Tartan plaid</option>
              <option value="holly">Holly ribbon</option>
            </select>
          </Field>
          <span className="small" style={{ lineHeight: 1.45 }}>Fold bottom to top: <b>{plan.stack.map((i) => `${X.WRAP_SYMBOLS[i]} ${X.WRAP_NAMES[i]}`).join(', ')}</b> (flaps that don’t touch can swap).</span>
        </>
      );
    }
    default:
      return null;
  }
}

function CipherFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: (fn: (c: Challenge) => void) => void }) {
  const word = C.cipherWord(c, seedKey);
  const shift = C.cipherShift(c, seedKey);
  return (
    <>
      <Field label="Hidden word (letters and spaces)" hint="Blank picks one from the checkpoint code.">
        <input className="fld sm" value={c.word ?? ''} placeholder={word} maxLength={30} onChange={(e) => edit((x) => { x.word = C.cleanCipherWord(e.target.value) ? e.target.value.toUpperCase().replace(/[^A-Z ]/g, '') : undefined; })} />
      </Field>
      <Field label="Shift (1–25)" hint="Blank picks one from the checkpoint code.">
        <input className="fld sm" type="number" min={1} max={25} value={c.shift ?? ''} placeholder={String(shift)} onChange={(e) => edit((x) => { x.shift = e.target.value === '' ? undefined : Math.min(25, Math.max(1, Math.round(+e.target.value || 1))); })} />
      </Field>
      <Check checked={c.showKey !== false} onChange={(v) => edit((x) => { x.showKey = v; })}>Show the key (A = {C.caesar('A', shift)}) to players</Check>
      <span className="small" style={{ lineHeight: 1.45 }}>
        Players see <b style={{ fontFamily: 'var(--mono, monospace)' }}>{C.cipherText(c, seedKey)}</b> and type <b>{word}</b> (shift {shift}).
        {c.showKey === false && ' With the key hidden, put the shift in the clue or on a prop.'}
      </span>
    </>
  );
}

function DialFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: (fn: (c: Challenge) => void) => void }) {
  const combo = C.dialCombo(c, seedKey);
  const own = !!c.target?.length;
  // Typed text stays as typed until it parses, so "12 30" doesn't jump around.
  const [text, setText] = useState(own ? c.target!.join(' ') : '');
  useEffect(() => setText(c.target?.length ? c.target.join(' ') : ''), [c.target]);
  const onCombo = (v: string) => {
    setText(v);
    const nums = (v.match(/\d+/g) ?? []).map(Number).filter((n) => n < C.DIAL_NUMBERS).slice(0, 5);
    edit((x) => { x.target = nums.length >= 2 ? nums : undefined; });
  };
  return (
    <>
      <Field label={`Combination (2–5 numbers, 0–${C.DIAL_NUMBERS - 1})`} hint="Blank makes one from the checkpoint code.">
        <input className="fld sm" value={text} placeholder={combo.join(' ')} inputMode="numeric" onChange={(e) => onCombo(e.target.value)} />
      </Field>
      {!own && (
        <Field label="How many numbers (2–5)">
          <input className="fld sm" type="number" min={2} max={5} value={c.tumblers ?? 3} onChange={(e) => edit((x) => { x.tumblers = Math.min(5, Math.max(2, Math.round(+e.target.value || 2))); })} />
        </Field>
      )}
      <Check checked={c.clicks !== false} onChange={(v) => edit((x) => { x.clicks = v; })}>The dial clicks on the right number</Check>
      <span className="small" style={{ lineHeight: 1.45 }}>
        Opens on <b style={{ fontFamily: 'var(--mono, monospace)' }}>{combo.join(' · ')}</b>.
        {c.clicks === false && ' With clicks off, players need the combination from the clue or a prop.'}
      </span>
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="lbl">
      {label}
      {children}
      {hint && <span className="small muted" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
      {children}
    </label>
  );
}

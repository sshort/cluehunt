// Builder fields for the cipher wheel and safe dial, shared by the stop editor
// ("What the link opens") and the Mini-games playground. The solution line is
// for the host only; players never see it.
import { useEffect, useState, type ReactNode } from 'react';
import * as C from '../shared/challenges';
import type { Challenge } from '../shared/types';

export function CipherDialFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: (fn: (c: Challenge) => void) => void }) {
  if (c.kind === 'cipher') return <CipherFields c={c} seedKey={seedKey} edit={edit} />;
  if (c.kind === 'dial') return <DialFields c={c} seedKey={seedKey} edit={edit} />;
  return null;
}

function CipherFields({ c, seedKey, edit }: { c: Challenge; seedKey: string; edit: (fn: (c: Challenge) => void) => void }) {
  const word = C.cipherWord(c, seedKey);
  const shift = C.cipherShift(c, seedKey);
  return (
    <>
      <Field label="Hidden word (letters and spaces)" hint="Blank picks one from the stop code.">
        <input className="fld sm" value={c.word ?? ''} placeholder={word} maxLength={30} onChange={(e) => edit((x) => { x.word = C.cleanCipherWord(e.target.value) ? e.target.value.toUpperCase().replace(/[^A-Z ]/g, '') : undefined; })} />
      </Field>
      <Field label="Shift (1–25)" hint="Blank picks one from the stop code.">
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
      <Field label={`Combination (2–5 numbers, 0–${C.DIAL_NUMBERS - 1})`} hint="Blank makes one from the stop code.">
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

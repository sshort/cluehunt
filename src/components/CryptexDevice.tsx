// A brass cryptex: a barrel of turning rings between two end caps, with a gold
// line across the window where the code is read. Drag a ring up or down, tap the
// symbol above or below the line, scroll, or use the arrow keys (each ring is a
// spinbutton). When it opens, the caps slide apart and a scroll comes out.
// Used by the letter Cryptex mini-game and the digit cryptex at the finale.
import { useRef, type CSSProperties, type ReactNode } from 'react';

const STEP_PX = 26; // drag distance per symbol

export function CryptexDevice({ symbols, values, onTurn, open, disabled, ringLabel, shake, reveal }: {
  symbols: string; // the symbols on every ring, in order (e.g. A–Z or 0–9)
  values: number[]; // each ring's symbol index
  onTurn: (ring: number, by: number) => void;
  open?: boolean;
  disabled?: boolean;
  ringLabel: string; // "Ring" → "Ring 1"
  shake?: number; // change it to shake the barrel (a wrong try)
  reveal?: ReactNode; // on the scroll when it opens
}) {
  const n = symbols.length;
  const rings = useRef<(HTMLDivElement | null)[]>([]);
  const dirs = useRef<number[]>([]);
  const drag = useRef<{ ring: number; y: number; moved: number; top: boolean } | null>(null);
  const busy = disabled || open;
  const at = (v: number, d: number) => symbols[(((v + d) % n) + n) % n];
  const turn = (i: number, by: number) => {
    if (busy || !by) return;
    dirs.current[i] = Math.sign(by);
    onTurn(i, by);
  };

  return (
    <div className="col" style={{ alignItems: 'center', gap: 12, width: '100%' }}>
      <div
        key={shake}
        className={shake ? 'cx-shake' : undefined}
        style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', maxWidth: 440, padding: '10px 0', filter: open ? 'drop-shadow(0 0 18px rgba(240,200,110,.55))' : 'drop-shadow(0 8px 14px rgba(0,0,0,.35))', transition: 'filter .6s' }}
      >
        <EndCap side="left" open={open} />
        <div role="group" aria-label={`Cryptex, ${values.length} rings`} style={{ position: 'relative', display: 'flex', flex: '0 1 auto', minWidth: 0, gap: open ? 3 : 0, transition: 'gap .6s' }}>
          {values.map((v, i) => (
            <div
              key={i}
              ref={(el) => { rings.current[i] = el; }}
              role="spinbutton"
              tabIndex={busy ? -1 : 0}
              aria-label={`${ringLabel} ${i + 1}`}
              aria-valuenow={v}
              aria-valuetext={symbols[v]}
              aria-valuemin={0}
              aria-valuemax={n - 1}
              aria-disabled={busy || undefined}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (by) { e.preventDefault(); turn(i, by); return; }
                const go = e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : -1;
                if (go >= 0 && go < values.length) { e.preventDefault(); rings.current[go]?.focus(); }
                if (/^[a-z0-9]$/i.test(e.key)) {
                  const want = symbols.indexOf(e.key.toUpperCase());
                  if (want >= 0) { e.preventDefault(); turn(i, want - v); rings.current[i + 1]?.focus(); }
                }
              }}
              onWheel={(e) => turn(i, Math.sign(e.deltaY))}
              onPointerDown={(e) => {
                if (busy) return;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                const r = e.currentTarget.getBoundingClientRect();
                drag.current = { ring: i, y: e.clientY, moved: 0, top: e.clientY < r.top + r.height / 2 };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.ring !== i) return;
                const steps = Math.trunc((d.y - e.clientY) / STEP_PX); // drag up: the symbol below comes to the line
                d.moved = Math.max(d.moved, Math.abs(d.y - e.clientY));
                if (steps) { turn(i, steps); d.y -= steps * STEP_PX; }
              }}
              onPointerUp={() => {
                const d = drag.current;
                drag.current = null;
                if (d && d.ring === i && d.moved < 6) turn(i, d.top ? -1 : 1); // a tap: bring that symbol to the line
              }}
              onPointerCancel={() => { drag.current = null; }}
              className="cx-ring"
              style={{ flex: '0 1 56px', width: 56, minWidth: 26, height: 132, cursor: busy ? 'default' : 'ns-resize', touchAction: 'none', userSelect: 'none' }}
            >
              <div key={v} className={dirs.current[i] ? (dirs.current[i] > 0 ? 'cx-roll-up' : 'cx-roll-down') : undefined} style={{ height: '100%', display: 'grid', gridTemplateRows: '1fr 1.25fr 1fr', alignItems: 'center', justifyItems: 'center' }}>
                <span aria-hidden className="cx-sym cx-dim">{at(v, -1)}</span>
                <span aria-hidden className="cx-sym">{symbols[v]}</span>
                <span aria-hidden className="cx-sym cx-dim">{at(v, 1)}</span>
              </div>
            </div>
          ))}
          {/* the reading window: a gold line above and below the middle row */}
          <div aria-hidden style={{ position: 'absolute', left: -2, right: -2, top: 'calc(50% - 25px)', height: 50, borderTop: '2px solid #F3D27A', borderBottom: '2px solid #F3D27A', boxShadow: '0 0 0 1px rgba(60,40,8,.6), inset 0 0 12px rgba(255,236,180,.25)', pointerEvents: 'none', borderRadius: 2 }} />
        </div>
        <EndCap side="right" open={open} />
      </div>
      {open && reveal !== undefined && (
        <div className="cx-scroll" role="status">
          <div className="cx-scroll-paper">{reveal}</div>
        </div>
      )}
    </div>
  );
}

function EndCap({ side, open }: { side: 'left' | 'right'; open?: boolean }) {
  const left = side === 'left';
  return (
    <div aria-hidden style={{ display: 'flex', alignItems: 'center', flexDirection: left ? 'row' : 'row-reverse', flex: 'none', transform: open ? `translateX(${left ? -14 : 14}px)` : 'none', transition: 'transform .7s cubic-bezier(.3,1.4,.5,1)' }}>
      {/* finial */}
      <div style={{ width: 12, height: 44, borderRadius: left ? '10px 3px 3px 10px' : '3px 10px 10px 3px', background: 'linear-gradient(#5B3E10, #D7B25C 35%, #FFF0C2 50%, #C99B3E 65%, #4A320C)' }} />
      {/* cap */}
      <div style={{ width: 30, height: 156, borderRadius: 8, position: 'relative', background: 'linear-gradient(#3E2A08, #9C7428 14%, #E9C878 42%, #FFF3CC 50%, #D9B261 58%, #8A6420 86%, #33230A)', boxShadow: 'inset 0 0 0 1px rgba(40,26,4,.7)' }}>
        <div style={{ position: 'absolute', inset: '8px 6px', borderRadius: 4, background: 'repeating-linear-gradient(90deg, transparent 0 4px, rgba(60,40,8,.35) 4px 5px)' }} />
        {/* a notch pointing in at the reading line */}
        <div style={{ position: 'absolute', top: '50%', [left ? 'right' : 'left']: 2, width: 0, height: 0, transform: 'translateY(-50%)', borderTop: '7px solid transparent', borderBottom: '7px solid transparent', [left ? 'borderLeft' : 'borderRight']: '8px solid #5A3C0C' } as CSSProperties} />
      </div>
    </div>
  );
}

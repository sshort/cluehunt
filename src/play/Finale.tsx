import { useState } from 'react';
import { fx } from '../shared/feedback';
import { Link } from 'react-router-dom';
import { IconDown, IconUp } from '../components/Icons';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { clock, finale, teamState, useDB, useFeatures, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { PhaseClosed } from './Scan';
import { FeatureGate, PlayShell } from './PlayShell';

export function Finale() {
  return (
    <FeatureGate on={useFeatures().cryptex}>
      <PlayShell dark tabs={false}>
        <FinaleBody />
      </PlayShell>
    </FeatureGate>
  );
}

function FinaleBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const { hunt, st } = teamState(db, me.team);
  const f = featuresOf(hunt);
  const digitStops = hunt.stops.map((s, i) => ({ s, i })).filter(({ s }) => E.hasDigit(s));
  const [wheels, setWheels] = useState<number[]>(() => digitStops.map(() => 0));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const atFinale = st.index === E.finaleIndex(hunt);
  const open = st.finished;
  const now = useNow(5000);
  const phase = E.phaseBlock(hunt, st.stop, clock(me.team) === null ? null : now);

  const spin = (i: number, d: number) => {
    fx.tick();
    setWheels((w) => w.map((v, k) => (k === i ? (v + d + 10) % 10 : v)));
    setResult(null);
  };

  const tryIt = () => {
    const r = finale(me, wheels.join(''));
    if (r.ok) fx.grandFanfare();
    else fx.fail();
    setResult({ ok: r.ok, text: r.ok ? '' : r.reason ?? 'Not quite.' });
  };

  return (
    <div className="phone-body" style={{ color: 'var(--bg)', padding: '28px 22px 22px', gap: 16 }}>
      <div className="col" style={{ gap: 6 }}>
        <div className="eyebrow" style={{ color: 'var(--brass)' }}>GRAND FINALE</div>
        <h1 className="display" style={{ fontSize: 30, lineHeight: 1.1 }}>Open the Venue Cryptex</h1>
        <div style={{ fontSize: 14, color: '#C9D0CB', lineHeight: 1.45 }}>Set the wheels to your {digitStops.length} digits, in stop order.</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${digitStops.length},minmax(0,1fr))`, gap: 10, background: '#2A362F', borderRadius: 18, padding: 14 }}>
        {wheels.map((v, i) => (
          <div key={i} className="col" style={{ alignItems: 'center', gap: 6 }}>
            <button aria-label={`Increase digit ${i + 1}`} onClick={() => spin(i, 1)} disabled={open} style={{ width: 44, height: 36, border: 0, borderRadius: 8, background: 'rgba(255,255,255,.08)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconUp size={18} /></button>
            <div aria-live="polite" aria-label={`Wheel ${i + 1}: ${v}`} style={{ width: '100%', maxWidth: 64, height: 78, borderRadius: 12, background: 'linear-gradient(#E9D9B4,#C9A867)', color: '#3A2A08', font: '600 40px var(--display)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{v}</div>
            <button aria-label={`Decrease digit ${i + 1}`} onClick={() => spin(i, -1)} disabled={open} style={{ width: 44, height: 36, border: 0, borderRadius: 8, background: 'rgba(255,255,255,.08)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconDown size={18} /></button>
          </div>
        ))}
      </div>

      <section className="col" style={{ gap: 0 }}>
        <h2 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600, color: '#C9D0CB' }}>Your digits</h2>
        {digitStops.map(({ s, i }, k) => {
          const got = st.digits.find((d) => d.index === i);
          return (
            <div key={s.id} className="spread" style={{ fontSize: 14, padding: '8px 0', borderBottom: k < digitStops.length - 1 ? '1px solid #34413A' : 0 }}>
              <span>#{k + 1} · {got ? s.name : `Stop ${i + 1} (not found yet)`}</span>
              <b style={{ color: 'var(--brass)' }}>{got ? got.digit : '?'}</b>
            </div>
          );
        })}
      </section>

      {open && (
        <div style={{ background: 'var(--brass-fill)', color: '#3A2A08', borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4 }} role="status">
          <b className="display" style={{ fontSize: 20 }}>It’s open!</b>
          <span style={{ fontSize: 14, lineHeight: 1.4 }}>{hunt.prize}</span>
        </div>
      )}
      {atFinale && !open && phase && <PhaseClosed block={phase} now={now} compact />}
      {!atFinale && !open && <div style={{ fontSize: 14, color: '#F4C7B8' }}>Finish the other stops first. You’re on stop {st.index + 1}.</div>}
      {result && !result.ok && <div style={{ fontSize: 14, color: '#F4C7B8' }} role="alert">{result.text}</div>}

      <div className="col" style={{ marginTop: 'auto', gap: 10 }}>
        {!open && <button onClick={tryIt} disabled={!atFinale || !!phase} style={{ height: 54, borderRadius: 14, border: 0, background: 'var(--brass)', color: '#2A1E06', fontWeight: 600, fontSize: 16 }}>Try combination</button>}
        {open && f.ar && <a href="#" onClick={(e) => { e.preventDefault(); alert('The AR toast filter opens on the chosen WebAR platform (still to be picked).'); }} style={{ height: 48, borderRadius: 14, border: '1px solid #56645B', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', fontWeight: 600, fontSize: 15, color: '#F1E2BE' }}>Open the toast photo filter</a>}
        <Link to={L.play(open && f.leaderboard ? 'ranks' : 'clue')} style={{ textAlign: 'center', color: '#F1E2BE', fontSize: 14 }}>{open && f.leaderboard ? 'See the leaderboard' : open ? 'Back to the hunt' : 'Back to the clue'}</Link>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { IconCheck, IconNfc } from '../components/Icons';
import { Scanner } from '../components/Scanner';
import * as E from '../shared/engine';
import { scanCode, teamState, useDB, useMe } from '../shared/store';
import { Phone, PlayShell } from './PlayShell';

type Me = NonNullable<ReturnType<typeof useMe>>;

function describe(r: E.CodeResult): { ok: boolean; title: string; text: string } {
  switch (r.kind) {
    case 'solved':
      return { ok: true, title: `Found: ${r.stop.name}`, text: 'Stop solved. Your next clue is ready.' };
    case 'found':
      return { ok: true, title: `Found: ${r.stop.name}`, text: r.stop.type === 'Lockbox' ? 'Now open the cryptex.' : 'One more step: answer on the clue screen.' };
    case 'already':
      return { ok: false, title: 'Already found', text: `You’ve already solved ${r.stop.name}. Follow your current clue.` };
    case 'later':
      return { ok: false, title: 'Not yet', text: 'That one’s for a later stop. Keep following your current clue.' };
    case 'blocked':
      return { ok: false, title: 'Hold on', text: r.reason };
    default:
      return { ok: false, title: 'Unknown code', text: 'We don’t recognise that code. Check the letters printed beside it.' };
  }
}

export function Scan() {
  return (
    <PlayShell>
      <ScanBody />
    </PlayShell>
  );
}

function ScanBody() {
  const db = useDB();
  const me = useMe()!;
  const nav = useNavigate();
  const { st } = teamState(db, me.team);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<ReturnType<typeof describe> | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const submit = (raw: string) => {
    const r = scanCode(me, raw);
    const d = describe(r);
    setResult(d);
    if (d.ok) timer.current = window.setTimeout(() => nav(r.kind === 'found' && r.stop.type === 'Lockbox' ? '/play/finale' : '/play/clue'), 1400);
  };

  return (
    <div className="phone-body">
      <h1 className="display" style={{ fontSize: 26 }}>Scan or tap</h1>
      <Scanner hint="Point at a QR card, plaque or label" onResult={submit} paused={!!result?.ok} />

      {result && (
        <div className="card" role="status" style={{ gap: 4, borderColor: result.ok ? 'var(--green)' : '#E3B3A6', background: result.ok ? 'var(--tint)' : 'var(--error-bg)' }}>
          <b style={{ color: result.ok ? 'var(--green-hover)' : 'var(--error)' }}>{result.title}</b>
          <span style={{ fontSize: 14 }}>{result.text}</span>
        </div>
      )}

      <section className="card r16" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
        <div style={{ width: 48, height: 48, borderRadius: 24, background: 'var(--tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', color: 'var(--green)' }}><IconNfc size={24} /></div>
        <div className="col" style={{ gap: 3 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Found a tap tag?</div>
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>Hold it to the top of an iPhone, or the middle of the back on most Androids. Your next clue opens here.</div>
        </div>
      </section>

      {st.lastFound && (
        <div className="note" style={{ alignItems: 'center' }}>
          <IconCheck size={18} style={{ color: 'var(--green)' }} />
          <span>Last found: <b style={{ fontWeight: 600 }}>{st.lastFound.stop.name}</b> · {E.fmtClock(st.lastFound.t)}</span>
        </div>
      )}

      <label className="lbl" style={{ color: 'var(--ink)' }}>Code won’t scan? Type the one printed beside it
        <div className="row">
          <input className="fld grow" placeholder="e.g. KIT-01" value={code} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && code && submit(code)} style={{ letterSpacing: '.06em', fontWeight: 400 }} />
          <button className="btn" disabled={!code.trim()} onClick={() => submit(code)}>Go</button>
        </div>
      </label>
    </div>
  );
}

/** NFC tags and printed QR codes open https://<domain>/t/<CODE>. */
export function TagLanding() {
  const { code = '' } = useParams();
  const me = useMe();
  const [res, setRes] = useState<ReturnType<typeof describe> | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!me || done.current) return;
    done.current = true;
    setRes(describe(scanCode(me as Me, code)));
  }, [me, code]);

  if (!me) {
    sessionStorage.setItem('cluehunt.pendingTag', code);
    return <Navigate to="/play/join" replace />;
  }
  return (
    <Phone>
      <div className="phone-body" style={{ justifyContent: 'center' }}>
        <div className="eyebrow">TAG {code.toUpperCase()}</div>
        {res && (
          <>
            <h1 className="display" style={{ fontSize: 28, color: res.ok ? 'var(--ink)' : 'var(--error)' }}>{res.title}</h1>
            <p style={{ fontSize: 15, lineHeight: 1.5 }}>{res.text}</p>
          </>
        )}
        <Link to="/play/clue" className="btn big">Go to my clue</Link>
      </div>
    </Phone>
  );
}

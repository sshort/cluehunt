// On the About tab: report a problem, and delete your own details.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { REPORT_MAX } from '../shared/reports';
import { eraseMe, reportProblem, useDB, useMe } from '../shared/store';
import { useGameLinks } from './GameRoutes';

export function ReportCard() {
  const me = useMe()!;
  const db = useDB();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const others = db.players.filter((p) => p.id !== me.player.id && db.teams.some((t) => t.id === p.teamId && t.session === me.team.session)).sort((a, b) => a.name.localeCompare(b.name));
  const send = async () => {
    setBusy(true);
    const err = await reportProblem(text.trim(), who || undefined);
    setBusy(false);
    if (err) return setNote({ ok: false, text: err });
    setOpen(false); setWho(''); setText('');
    setNote({ ok: true, text: 'Thank you. The Games Master and whoever runs this site have been told.' });
  };
  return (
    <section className="card r16" style={{ gap: 8 }}>
      <span style={{ fontSize: 15, fontWeight: 600 }}>Something wrong?</span>
      {!open ? <>
        <span className="small muted" style={{ lineHeight: 1.45 }}>Report an offensive name, a message, or someone spoiling the hunt.</span>
        <button className="btn outline" onClick={() => { setOpen(true); setNote(null); }}>Report a problem</button>
      </> : <>
        {others.length > 0 && <label className="lbl">Who is it about?
          <select className="fld" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Nobody in particular</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>}
        <label className="lbl">What’s wrong?<textarea className="fld" rows={3} maxLength={REPORT_MAX} value={text} style={{ fontWeight: 400 }} onChange={(e) => setText(e.target.value)} /></label>
        <span className="small muted" style={{ lineHeight: 1.45 }}>The Games Master and whoever runs this site see this, with your name. Nobody else does.</span>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn outline grow" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn grow" disabled={busy || (!who && text.trim().length < 3)} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
        </div>
      </>}
      {note && <div className={note.ok ? 'note' : 'err'} role="status">{note.text}</div>}
    </section>
  );
}

export function DeleteMeCard() {
  const nav = useNavigate();
  const L = useGameLinks();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const erase = async () => {
    setBusy(true); setError('');
    const err = await eraseMe();
    setBusy(false);
    if (err) setError(err);
    else nav(L.join, { replace: true });
  };
  return (
    <section className="card r16" style={{ gap: 8 }}>
      <span style={{ fontSize: 15, fontWeight: 600 }}>Your details</span>
      <span className="small muted" style={{ lineHeight: 1.45 }}>{sure ? 'Delete your name, messages and locations from this hunt now? Your team keeps its score, but you stop playing, and this can’t be undone.' : 'Delete your name, messages and locations from this hunt.'}</span>
      {!sure ? <button className="btn outline" onClick={() => setSure(true)}>Delete my details</button> : (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn outline grow" disabled={busy} onClick={() => setSure(false)}>Keep them</button>
          <button className="btn grow" disabled={busy} onClick={() => void erase()}>{busy ? 'Deleting…' : 'Delete'}</button>
        </div>
      )}
      {error && <div className="err" role="alert">{error}</div>}
    </section>
  );
}

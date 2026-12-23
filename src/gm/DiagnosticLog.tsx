// Games Master → Console → Diagnostic log: what the server received and when, who pressed it and on
// which device, and what it ignored or refused. Unlike the audit log it outlives Start a new run.
import { useState } from 'react';
import { downloadText } from '../components/Qr';
import { api } from '../shared/api';
import { logStamp, runLogText, type RunLogEntry } from '../shared/runLog';

export function DiagnosticLog({ slug }: { slug: string }) {
  const [log, setLog] = useState<RunLogEntry[] | null>(null);
  const [error, setError] = useState('');
  const load = () => {
    setError('');
    api.runLog(slug).then((r) => setLog(r.log), (err) => setError(err instanceof Error ? err.message : 'Couldn’t load the log.'));
  };
  const save = () => downloadText(`${slug}-diagnostic-log.txt`, [...log!].reverse().map((e) => `${new Date(e.at).toISOString()}  ${runLogText(e)}`).join('\n') + '\n', 'text/plain');
  return (
    <section className="card" aria-label="Diagnostic log">
      <div className="spread">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Diagnostic log</h2>
        <span className="row" style={{ gap: 6 }}>
          {!!log?.length && <button className="mini" onClick={save}>Download</button>}
          <button className="mini" onClick={load}>{log ? 'Refresh' : 'Show'}</button>
        </span>
      </div>
      <span className="small muted">If a hunt stops or a score looks wrong: who pressed what and on which device, and anything the server ignored or didn’t count. Kept when you start a new run.</span>
      {error && <span className="small err" role="alert">{error}</span>}
      {log && (
        <div className="col" style={{ gap: 8, fontSize: 13, maxHeight: 320, overflowY: 'auto' }}>
          {!log.length && <span className="muted">Nothing yet</span>}
          {log.map((e) => (
            <div key={e.id} className="col" style={{ gap: 1 }}>
              <span className="muted">{logStamp(e.at)}</span>
              <span style={{ overflowWrap: 'anywhere' }}>{runLogText(e)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

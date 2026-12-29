// The activity log: an organisation's (Organisation page), or the whole site's (Site settings).
import { useEffect, useState } from 'react';
import { activityText, type ActivityEntry } from '../shared/activity';
import { api } from '../shared/api';

export function ActivityLog({ orgId }: { orgId: string | null }) {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async (before?: number) => {
    setBusy(true); setError('');
    try {
      const r = await api.activity(orgId, before);
      setEntries((was) => (before && was ? [...was, ...r.entries] : r.entries));
      setMore(r.more);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="card r16 col" aria-label="Activity" style={{ gap: 10 }}>
    <div className="spread wrap"><h2>Activity</h2><button type="button" className="mini" disabled={busy} onClick={() => void load()}>Refresh</button></div>
    <span className="small muted" style={{ lineHeight: 1.5 }}>Who did what, newest first. Kept for 12 months. It never shows answers, messages or players’ names.</span>
    {entries?.length === 0 && <span className="small muted">Nothing yet.</span>}
    {entries && entries.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {entries.map((e) => <li key={e.id} className="col" style={{ gap: 1, padding: '8px 0', borderTop: '1px solid var(--line)', overflowWrap: 'anywhere', fontSize: 14 }}>
        <span><b style={{ fontWeight: 600 }}>{e.by}</b> {activityText(e)}</span>
        <span className="small muted"><time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time>{!orgId && e.org && ` · ${e.org}`}</span>
      </li>)}
    </ul>}
    {more && <button type="button" className="ghost" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void load(entries?.[entries.length - 1]?.id)}>Show older</button>}
    {error && <div className="err" role="status">{error}</div>}
  </section>;
}

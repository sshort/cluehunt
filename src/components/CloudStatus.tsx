// How the open server game's sync is going, on organiser pages (Builder, Games
// Master, setup and rehearsal tools). Quiet when everything has been sent.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { resolveDraftConflict, useCloudStatus, useOpenGame } from '../shared/store';

export function CloudStatusPill() {
  const s = useCloudStatus();
  const [busy, setBusy] = useState(false);
  // Saving normally is shown quietly in the Builder header; this speaks up only when something's wrong.
  if (!s.cloud || (!s.conflict && !s.error)) return null;
  const resolve = async (keep: 'theirs' | 'mine') => {
    if (keep === 'theirs' && !confirm('Load the version on the server? Your unsaved changes to the hunt on this device are lost.')) return;
    setBusy(true);
    const err = await resolveDraftConflict(keep);
    setBusy(false);
    if (err) alert(err);
  };
  return (
    <div
      role="status"
      className="card"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 40, maxWidth: 360, padding: '10px 14px', gap: 8, boxShadow: '0 6px 24px rgba(31,42,36,.18)', fontSize: 13, lineHeight: 1.45 }}
    >
      {s.conflict ? (
        <>
          <b style={{ fontWeight: 600 }}>Someone else saved this hunt’s draft</b>
          <span className="muted">Your changes here haven’t been saved to the server. Keep one version:</span>
          <div className="row" style={{ gap: 8 }}>
            <button className="mini" disabled={busy} onClick={() => resolve('theirs')}>Load theirs</button>
            <button className="mini" disabled={busy} onClick={() => resolve('mine')}>Keep mine</button>
          </div>
        </>
      ) : (
        <>
          <span style={{ color: s.signedOut ? 'var(--error)' : 'var(--body)' }}>{s.error}</span>
          {s.signedOut && <Link to="/build/games" style={{ fontWeight: 600 }}>Sign in</Link>}
          {s.waiting > 0 && <span className="muted">{s.waiting} {s.waiting === 1 ? 'change' : 'changes'} saved on this device, waiting to send.</span>}
        </>
      )}
    </div>
  );
}

/** For organiser headers: the game is on the hunt server, and when it last synced (or that it's a demo). */
export function CopyBadge({ dark = false }: { dark?: boolean }) {
  const meta = useOpenGame();
  const s = useCloudStatus();
  if (meta.cloud?.demo) {
    return (
      <span className="tag" title="Made-up teams and progress, for showing how the hunt works" style={{ background: 'var(--brass)', color: '#2A1E06', fontWeight: 700, letterSpacing: '.06em' }}>
        DEMO GAME
      </span>
    );
  }
  if (meta.cloud) {
    const when = s.lastSync ? new Date(s.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
    return (
      <span className="tag" title="Phones that join this hunt show up here" style={{ background: dark ? '#2F6B4F' : 'var(--tint)', color: dark ? '#fff' : 'var(--green-hover)', fontWeight: 600 }}>
        Hunt server{s.error ? ' · not syncing' : when ? ` · synced ${when}` : ''}
      </span>
    );
  }
  return null;
}

/** Under an organiser header: a note when the open game is a demo game. */
export function DeviceOnlyNote() {
  const meta = useOpenGame();
  if (meta.cloud?.demo) {
    return (
      <div role="note" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', fontSize: 13, padding: '8px 24px', textAlign: 'center', lineHeight: 1.45 }}>
        <b style={{ fontWeight: 600 }}>Demo game.</b> The teams and progress are made up, for showing how the hunt works. Your real games are separate: <Link to="/gm" style={{ color: 'inherit', fontWeight: 600 }}>switch game</Link>.
      </div>
    );
  }
  return null;
}

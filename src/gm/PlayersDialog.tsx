import { useEffect, useRef, useState } from 'react';
import { gm, isSoloCode } from '../shared/store';
import type { HuntEvent, Player, Team } from '../shared/types';

/**
 * A team's players, for taking a duplicate out (the same person joined twice,
 * say in Safari and in the home-screen app). Their phone goes back to the join
 * screen; a solo team left with nobody goes too, with its progress.
 */
export function PlayersDialog({ team, players, events, onClose }: { team: Team; players: Player[]; events: HuntEvent[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const solo = isSoloCode(team.code);
  const joinedAt = (p: Player) => events.find((e) => e.kind === 'join' && e.playerId === p.id)?.t;
  const remove = async (p: Player) => {
    const last = solo && players.length === 1;
    const ok = confirm(last
      ? `Remove ${p.name}? Their solo team and its progress go too, and their phone goes back to the join screen.`
      : `Remove ${p.name} from ${team.name}? The team keeps its progress; their phone goes back to the join screen.`);
    if (!ok) return;
    setBusy(p.id);
    setError('');
    const err = await gm.removePlayer(p.id);
    setBusy('');
    if (err) return setError(err);
    if (last) ref.current?.close();
  };
  return (
    <dialog ref={ref} className="install-dialog" style={{ width: 'min(460px, calc(100vw - 32px))', maxWidth: 'none' }} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 12 }}>
        <div className="col" style={{ gap: 2 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Players in {team.name}</h2>
          <span className="small muted">{solo ? `Solo · ${team.code}. ` : ''}Remove a player who joined twice, or who shouldn’t be playing. Their phone goes back to the join screen.</span>
        </div>
        {players.length === 0 && <span className="muted">No players yet.</span>}
        {players.map((p) => {
          const t = joinedAt(p);
          return (
            <div key={p.id} className="spread" style={{ gap: 10 }}>
              <span className="col" style={{ gap: 1 }}>
                <b style={{ fontWeight: 600 }}>{p.name}</b>
                {t && <span className="small muted">Joined {new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
              </span>
              <button className="mini" disabled={!!busy} onClick={() => void remove(p)}>{busy === p.id ? 'Removing…' : 'Remove'}</button>
            </div>
          );
        })}
        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn outline" onClick={() => ref.current?.close()}>Done</button>
      </div>
    </dialog>
  );
}

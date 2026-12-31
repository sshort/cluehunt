// Choosing a checkpoint's mini-game: every game with a line about it, and a go at any of them first.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChallengeWidget } from '../play/Challenge';
import { useOrgLinks } from '../play/GameRoutes';
import { CHALLENGE_KINDS, challengeName, defaultChallenge, XMAS_KINDS } from '../shared/challenges';
import type { ChallengeKind } from '../shared/types';

const GROUPS = [
  { name: 'For any hunt', kinds: CHALLENGE_KINDS.filter((k) => !XMAS_KINDS.includes(k.kind)) },
  { name: 'Christmas', kinds: CHALLENGE_KINDS.filter((k) => XMAS_KINDS.includes(k.kind)) },
];

export function GamePicker({ now, seedKey, title, onPick, onClose }: { now?: ChallengeKind; seedKey: string; title: string; onPick: (kind: ChallengeKind) => void; onClose: () => void }) {
  const O = useOrgLinks();
  const ref = useRef<HTMLDialogElement>(null);
  const [trying, setTrying] = useState<ChallengeKind | null>(null);
  const [solved, setSolved] = useState(false);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useEffect(() => { ref.current?.scrollTo(0, 0); }, [trying]);
  const use = (kind: ChallengeKind) => { if (kind !== now) onPick(kind); ref.current?.close(); };
  const useButton = (kind: ChallengeKind, main = false) => (
    <button type="button" className={main ? 'btn' : 'ghost sm'} aria-label={`${kind === now ? 'Keep' : 'Use'} ${challengeName(kind)}`} onClick={() => use(kind)}>{kind === now ? 'Keep this' : 'Use this'}</button>
  );
  return (
    <dialog ref={ref} className="install-dialog game-picker" aria-label="Choose a mini-game" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 14 }}>
        <div className="spread">
          <h2 style={{ fontSize: 18, fontWeight: 600 }}>{trying ? challengeName(trying) : 'Choose a mini-game'}</h2>
          <button type="button" className="mini" onClick={() => ref.current?.close()}>Close</button>
        </div>
        {trying ? <>
          <span className="muted" style={{ fontSize: 14, lineHeight: 1.45 }}>{CHALLENGE_KINDS.find((k) => k.kind === trying)?.blurb}</span>
          <div style={{ background: 'var(--paper)', borderRadius: 14, padding: 14, width: '100%', maxWidth: 360, alignSelf: 'center' }}>
            <ChallengeWidget key={trying} challenge={defaultChallenge(trying)} seedKey={seedKey} title={title} onDone={() => setSolved(true)} />
          </div>
          <span className="ok" aria-live="polite">{solved ? 'Solved.' : ''}</span>
          <div className="row wrap" style={{ gap: 10 }}>{useButton(trying, true)}<button type="button" className="ghost" onClick={() => setTrying(null)}>Back to all games</button></div>
        </> : <>
          {now && <span className="small muted">Changing the game starts with its usual settings. Undo brings the old one back.</span>}
          {GROUPS.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h3 className="cp-phone-title" style={{ padding: '4px 0 8px' }}>{g.name}</h3>
              {g.kinds.map((k) => (
                <div key={k.kind} className="game-pick">
                  <span className="grow"><b>{k.name}</b><br /><span className="small muted">{k.blurb}</span></span>
                  <button type="button" className="linklike cp-link" aria-label={`Try ${k.name}`} onClick={() => { setSolved(false); setTrying(k.kind); }}>Try it</button>
                  {useButton(k.kind)}
                </div>
              ))}
            </section>
          ))}
          <span className="small muted">To try a game’s settings or see its solution, open <Link to={O.build('minigames')}>Try every mini-game</Link>.</span>
        </>}
      </div>
    </dialog>
  );
}

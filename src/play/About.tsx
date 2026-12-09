// The player's About tab: who this phone plays as, installing the hunt app
// (always reachable here, unlike the dismissable banner), sound, and leaving.
import * as E from '../shared/engine';
import { TeamBadge } from '../components/TeamBadge';
import { teamMark } from '../shared/clueSets';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconCheck } from '../components/Icons';
import { InstallButton } from '../components/InstallButton';
import { SoundToggle } from '../components/SoundToggle';
import { platform, useInstall } from '../shared/install';
import { isSoloCode, leave, teamState, useDB, useMe } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { RejoinCode } from './Join';
import { PlayShell } from './PlayShell';

export function About() {
  return (
    <PlayShell>
      <AboutBody />
    </PlayShell>
  );
}

function AboutBody() {
  const me = useMe()!;
  const db = useDB();
  const { hunt } = teamState(db, me.team);
  const L = useGameLinks();
  const nav = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onLeave = async () => {
    setError('');
    setBusy(true);
    const err = await leave();
    setBusy(false);
    if (err) return setError(err);
    nav(L.join, { replace: true });
  };

  return (
    <div className="phone-body">
      <div className="col" style={{ gap: 4 }}>
        <h1 className="display" style={{ fontSize: 26 }}>{hunt.title}</h1>
        <span className="muted" style={{ fontSize: 14 }}>{E.dayLine(E.eventDay(hunt, db.events), hunt.venue)}</span>
      </div>

      <section className="card r16" style={{ gap: 8 }}>
        <span style={{ fontSize: 15 }}>
          You’re playing as <b>{me.player.name}</b>{me.team.name !== me.player.name && <> on <TeamBadge mark={teamMark(hunt, me.team)} size={18} /> <b>{me.team.name}</b></>}.
        </span>
        {me.team.code && <RejoinCode code={me.team.code} />}
      </section>

      <InstallCard />

      <section className="card r16" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="grow" style={{ fontSize: 15, fontWeight: 600 }}>Sound and vibration</span>
          <SoundToggle />
        </div>
      </section>

      <section className="card r16" style={{ gap: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Leave this hunt</span>
        {!confirming ? (
          <>
            <span className="small muted" style={{ lineHeight: 1.45 }}>Stop playing on this phone, for example to hand it to someone else. Your team keeps its progress.</span>
            <button className="btn outline" onClick={() => setConfirming(true)}>Leave this hunt</button>
          </>
        ) : (
          <>
            <span className="small" style={{ lineHeight: 1.45 }}>
              {me.team.code && !isSoloCode(me.team.code) ? <>To carry on later, you’ll need your team code <b style={{ letterSpacing: '.06em' }}>{me.team.code}</b>. </> : <>To carry on later, join again with the same name and the starter key. </>}Leave the hunt on this phone?
            </span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn outline grow" disabled={busy} onClick={() => setConfirming(false)}>Stay</button>
              <button className="btn grow" disabled={busy} onClick={() => void onLeave()}>{busy ? 'Leaving…' : 'Leave'}</button>
            </div>
          </>
        )}
        {error && <div className="err" role="alert">{error}</div>}
      </section>
    </div>
  );
}

function InstallCard() {
  const { state } = useInstall();
  const ios = platform() === 'ios';
  return (
    <section className="card r16" style={{ gap: 8 }}>
      <span style={{ fontSize: 15, fontWeight: 600 }}>Hunt app</span>
      {state === 'installed' ? (
        <span className="row small" style={{ gap: 6, color: 'var(--green)' }}><IconCheck size={18} /> Installed on this device.</span>
      ) : (
        <>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Install for one-tap access from your home screen. It keeps working in poor signal.{ios && <> In the app, join again with the same name and the starter key to carry on.</>}</span>
          <InstallButton className="btn outline" label="Install the hunt app" />
        </>
      )}
    </section>
  );
}

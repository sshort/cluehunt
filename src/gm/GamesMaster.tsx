import { InstallButton } from '../components/InstallButton';
import { CopyBadge, DeviceOnlyNote } from '../components/CloudStatus';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { JoinQrDialog } from '../components/JoinQr';
import { planOf, SiteMap, type MapDot } from '../components/SiteMap';
import { PhaseStatus } from '../build/Builder';
import { MessageDialog, QuickPicks } from './MessageDialog';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { allTeamStates, AUDIT_KINDS, eventText, gm, simulateBotStep, useDB, useNow, useOpenGame } from '../shared/store';
import { useOrgLinks } from '../play/GameRoutes';

export function GamesMaster() {
  const O = useOrgLinks();
  const db = useDB();
  const game = useOpenGame();
  const now = useNow(1000);
  const { hunt, session, states } = allTeamStates(db, 'live');
  const [text, setText] = useState('');
  const [msgTo, setMsgTo] = useState<E.TeamState | null>(null);
  const [joinQr, setJoinQr] = useState(false);
  const [schedMin, setSchedMin] = useState(10);
  const [sent, setSent] = useState('');
  const [sim, setSim] = useState(false);

  useEffect(() => {
    if (!sim) return;
    const t = setInterval(simulateBotStep, 5000);
    return () => clearInterval(t);
  }, [sim]);

  // Wave 1 can always start, even before anyone has joined: solo players who join later go into
  // the latest started wave and begin at once; teams start when their own wave does.
  const waves = [...new Set([...(session.wavesStarted.size ? [] : [1]), ...db.teams.filter((t) => t.session === 'live').map((t) => t.wave)])].sort((a, b) => a - b);
  const nextWave = waves.find((w) => !session.wavesStarted.has(w));
  const startedWaves = [...session.wavesStarted.entries()].sort((a, b) => b[0] - a[0]);
  const latest = startedWaves[0];
  const firstStart = Math.min(...[...session.wavesStarted.values()]);

  const playing = states.filter((s) => s.started && !s.finished);
  const atCryptex = states.filter((s) => s.finished || s.index === E.finaleIndex(hunt)).length;
  const hintsUsed = states.reduce((a, s) => a + s.hintsUsed, 0);
  const flagged = states.filter((s) => E.isFlagged(hunt, s, now));

  const rows = [...states].sort((a, b) => {
    const rank = (s: E.TeamState) => (s.finished ? 2 : s.started ? 0 : 1);
    return rank(a) - rank(b) || E.minutesAtStop(b, now) - E.minutesAtStop(a, now);
  });

  const dots: MapDot[] = playing.map((s) => ({ key: s.team.id, x: s.stop!.map.x, y: s.stop!.map.y, color: E.isFlagged(hunt, s, now) ? '#C2553F' : '#2F6B4F', label: `${s.team.name} at ${s.stop!.name}` }));
  const audit = db.events.filter((e) => e.session === 'live' && AUDIT_KINDS.has(e.kind)).slice(-30).reverse();

  const quick = hunt.quickMessages ?? [];
  const f = featuresOf(hunt);
  const lastHelp = (teamId: string) => [...db.events].reverse().find((e) => e.kind === 'help' && e.teamId === teamId && e.session === 'live');
  const status = session.ended ? ['ENDED', '#56645B'] : session.paused ? ['PAUSED', '#B5832A'] : ['LIVE', '#2F6B4F'];

  return (
    <div className="desk">
      {joinQr && <JoinQrDialog slug={game.slug} title={db.draft.title} onClose={() => setJoinQr(false)} />}
      {msgTo && (
        <MessageDialog
          key={msgTo.team.id}
          team={msgTo.team.name}
          stop={msgTo.started && !msgTo.finished ? msgTo.stop?.name : undefined}
          helpText={msgTo.helpAt ? String(lastHelp(msgTo.team.id)?.data?.text ?? '') || undefined : undefined}
          messages={quick.filter((m) => m.for === 'team')}
          onSend={(t) => gm.message(msgTo.team, t)}
          onClose={() => setMsgTo(null)}
        />
      )}
      <header className="desk-header dark">
        <Link to="/" className="desk-title">Games Master</Link>
        <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', background: status[1], padding: '5px 10px', borderRadius: 999 }}>{status[0]}</span>
        <CopyBadge dark />
        <span style={{ fontSize: 14, color: '#C9D0CB' }}>
          {hunt.title}
          {latest ? ` · Wave ${latest[0]} started ${E.fmtClock(latest[1])} · ${Math.round((now - firstStart) / 60000)} min elapsed` : ' · not started'}
        </span>
        <div className="row wrap" style={{ marginLeft: 'auto' }}>
          <label className="row small" style={{ color: '#C9D0CB', marginRight: 6 }}><input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} />Simulate sample teams</label>
          <InstallButton className="ghost dark" />
          <button className="ghost dark" onClick={() => setJoinQr(true)}>Join QR</button>
          <Link to={O.gm('dry-run')} className="ghost dark">Test mode</Link>
          {nextWave !== undefined && !session.ended && <button className="brass-btn" onClick={() => gm.startWave(nextWave)} title={states.length ? undefined : 'Nobody has joined yet. Anyone who joins after this starts straight away.'}>{states.length || session.wavesStarted.size ? `Start wave ${nextWave}` : 'Start the hunt'}</button>}
          {!session.ended && <button className="ghost dark" onClick={() => (session.paused ? gm.resume() : gm.pause())}>{session.paused ? 'Resume all' : 'Pause all'}</button>}
          {!session.ended ? (
            <button className="ghost dark" onClick={() => confirm('End the hunt for everyone?') && gm.end()}>End hunt</button>
          ) : (
            !session.revealed && <button className="brass-btn" onClick={() => gm.reveal()}>Reveal results</button>
          )}
        </div>
      </header>
      <DeviceOnlyNote />

      <div className="desk-main">
        <div className="stats">
          <div className="card stat"><span>Teams playing</span><span className="num">{playing.length} <small>of {states.length}</small></span></div>
          <div className="card stat"><span>{f.cryptex ? "Reached the cryptex" : "Finished"}</span><span className="num">{atCryptex}</span></div>
          <div className="card stat"><span>Hints used</span><span className="num">{hintsUsed}</span></div>
          <div className={`card stat ${flagged.length ? 'attn' : ''}`}><span>Need attention</span><span className="num">{flagged.length}</span></div>
        </div>

        <div className="split">
          <section className="card flush main">
            <div className="spread wrap" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Teams</h2>
              <span className="small muted">Sorted by time at current stop</span>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Team</th><th>Stop</th><th>Digits</th><th>At stop</th><th>Hints</th><th>Pings</th><th>Score</th><th>Actions</th></tr></thead>
                <tbody>
                  {rows.map((s) => {
                    const flag = E.isFlagged(hunt, s, now);
                    const hc = E.hotColdStatus(s, now);
                    const players = db.players.filter((p) => p.teamId === s.team.id);
                    return (
                      <tr key={s.team.id} style={{ background: flag ? 'var(--error-bg)' : '#fff' }}>
                        <td className="nowrap">
                          <div className="col" style={{ gap: 2 }}>
                            <b style={{ fontWeight: 600 }}>{s.team.name}</b>
                            <span className="small muted">{players.length} player{players.length === 1 ? '' : 's'} · wave {s.team.wave}</span>
                            {s.helpAt && <span className="small" style={{ color: 'var(--error)', fontWeight: 600 }}>Asked for help {E.fmtClock(s.helpAt)}</span>}
                          </div>
                        </td>
                        <td className="nowrap">{!s.started ? <span className="muted">Waiting</span> : s.finished ? <b style={{ color: 'var(--green-hover)' }}>Finished</b> : `${E.stopLabel(hunt, s.index)} · ${s.stop!.name}`}</td>
                        <td className="nowrap" style={{ fontFamily: 'var(--display)', fontWeight: 600, letterSpacing: '.15em', color: 'var(--brass-text)' }}>{s.digits.map((d) => d.digit).join(' ') || '—'}</td>
                        <td className="nowrap"><span style={{ fontWeight: 600, color: flag ? 'var(--error)' : 'var(--ink)' }}>{s.started && !s.finished ? `${Math.floor(E.minutesAtStop(s, now))} min` : '—'}</span></td>
                        <td>{s.hintsUsed}</td>
                        <td>{s.pings}</td>
                        <td style={{ fontWeight: 600 }}>{s.score}</td>
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            <button className="mini" disabled={!s.started || s.finished} onClick={() => { const r = prompt(`Unlock ${s.stop?.name} for ${s.team.name}? Reason for the log:`, ''); if (r !== null) gm.unlock(s.team, r); }}>Unlock stop</button>
                            {f.hints && <button className="mini" disabled={!s.started || s.finished || s.hintsShown >= 3} onClick={() => gm.grantHint(s.team)}>Grant hint</button>}
                            <button className="mini" onClick={() => setMsgTo(s)}>Message</button>
                            {f.hotCold && !hc.available && hc.reason === 'locked' && <button className="mini" onClick={() => gm.unlockHotCold(s.team)} title={`Unlocks by itself in ${E.fmtDuration(hc.unlocksInMs ?? 0)}`}>Hot/cold now</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '12px 16px' }} className="small muted">Flagged after {hunt.scoring.flagAfterMin} minutes at one stop, or when a team asks for help. Every override is logged.</div>
          </section>

          <aside className="side">
            {(hunt.phases?.length ?? 0) > 0 && (
              <section className="card">
                <div className="spread"><h2 style={{ fontSize: 16, fontWeight: 600 }}>Phases</h2><Link to={O.build('phases')} className="small" style={{ fontWeight: 600 }}>Edit times</Link></div>
                {hunt.phases!.map((p) => {
                  const waiting = states.filter((st) => st.started && !st.finished && st.stop?.phaseId === p.id && E.phaseState(p, now) !== 'open').length;
                  return (
                    <div key={p.id} className="col" style={{ gap: 2, fontSize: 14 }}>
                      <div className="spread"><b style={{ fontWeight: 600 }}>{p.name}</b><PhaseStatus phase={p} now={now} /></div>
                      <span className="small muted">{E.describeSchedule(p)}{waiting ? ` · ${waiting} team${waiting > 1 ? 's' : ''} waiting` : ''}</span>
                    </div>
                  );
                })}
                <span className="small muted">Closed phases show their message on links and clues. Changing times needs a publish.</span>
              </section>
            )}
            <section className="card">
              <div className="spread"><h2 style={{ fontSize: 16, fontWeight: 600 }}>Venue map</h2><Link to={O.build('map')} className="small" style={{ fontWeight: 600 }}>Edit pins</Link></div>
              <SiteMap plan={planOf(hunt)} stops={hunt.stops} labels={hunt.stops.map((_, i) => E.stopLabel(hunt, i))} dots={dots} height={230} />
              <div className="row small" style={{ gap: 14, color: 'var(--body)' }}><span>● Stop</span><span style={{ color: 'var(--green)' }}>● Team on track</span><span style={{ color: 'var(--error)' }}>● Team flagged</span></div>
            </section>

            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Announcement</h2>
              <QuickPicks messages={quick.filter((m) => m.for === 'all')} ctx={{}} onPick={(t) => { setText(t); setSent(''); }} />
              <label className="lbl small">Send to every phone
                <textarea className="fld" rows={2} value={text} placeholder="Pick a message above or write your own" onChange={(e) => { setText(e.target.value); setSent(''); }} style={{ fontWeight: 400, fontSize: 14 }} />
              </label>
              {E.unfilledPlaceholders(text, {}).length > 0 && <span className="small" style={{ color: 'var(--brass-text)' }}>{E.unfilledPlaceholders(text, {}).map((k) => `{${k}}`).join(' and ')} only works in a message to one team; edit it before sending.</span>}
              <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <label className="row small muted">in <input className="fld sm" type="number" min={1} value={schedMin} onChange={(e) => setSchedMin(+e.target.value)} style={{ width: 64, height: 38 }} /> min</label>
                <button className="mini" style={{ height: 38 }} disabled={!text.trim()} onClick={() => { gm.schedule(text.trim(), now + schedMin * 60000); setSent(`Scheduled for ${E.fmtClock(now + schedMin * 60000)}`); }}>Schedule</button>
                <button className="primary-sm" disabled={!text.trim()} onClick={() => { gm.announce(text.trim()); setSent('Sent to every phone'); }}>Send now</button>
              </div>
              {sent && <span className="ok">{sent}</span>}
              {db.scheduled.length > 0 && (
                <div className="col small muted" style={{ gap: 4 }}>
                  {db.scheduled.map((s) => <span key={s.id}>{E.fmtClock(s.sendAt)} · “{s.text}”</span>)}
                </div>
              )}
            </section>

            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Audit log</h2>
              <div className="col" style={{ gap: 8, fontSize: 13, maxHeight: 280, overflowY: 'auto' }}>
                {audit.length === 0 && <span className="muted">Nothing yet</span>}
                {audit.map((e) => (
                  <div key={e.id} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                    <span className="muted" style={{ width: 40, flex: 'none' }}>{E.fmtClock(e.t)}</span>
                    <span style={{ color: e.kind === 'help' ? 'var(--error)' : undefined }}>{eventText(db, e)}</span>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

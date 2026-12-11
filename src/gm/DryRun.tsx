import { GameBar } from '../build/Games';
import { OrgNav } from '../components/OrgNav';
import { useState } from 'react';
import { CopyBadge, DeviceOnlyNote } from '../components/CloudStatus';
import { Link } from 'react-router-dom';
import { downloadText } from '../components/Qr';
import { GmNav } from './GmShell';
import * as E from '../shared/engine';
import { joinPath } from '../shared/slug';
import { allTeamStates, gm, uid, update, useDB, useNow, useOpenGame } from '../shared/store';

export function DryRun() {
  const db = useDB();
  const game = useOpenGame();
  const now = useNow(5000);
  const { hunt, session, states } = allTeamStates(db, 'test');
  const [comment, setComment] = useState('');
  const report = E.stopReport(hunt, states);
  const finished = states.filter((s) => s.finished);
  const est = hunt.stops.reduce((a, s) => a + s.estMin, 0);
  const avgHunt = finished.length ? finished.reduce((a, s) => a + E.elapsedMs(s, now), 0) / finished.length / 60000 : 0;
  const slowest = [...report].sort((a, b) => b.avgMin - b.stop.estMin - (a.avgMin - a.stop.estMin))[0];
  const hints = states.reduce((a, s) => a + s.hintsUsed, 0);
  const review = report.filter((r) => r.verdict === 'Review');
  const lastSolve = Math.max(0, ...states.flatMap((s) => s.solved.map((x) => x.t)));
  const max = Math.max(...report.map((r) => Math.max(r.avgMin, r.stop.estMin)), 1) * 1.1;

  const fixes = [
    ...review.map((r) => {
      const over = r.avgMin - r.stop.estMin;
      const bits = [];
      if (over >= 4) bits.push(`teams took ${r.avgMin.toFixed(0)} min against ${r.stop.estMin} estimated${r.stop.type === 'Live staff' ? '. Brief a second staff member or move the password' : '. Sharpen the clue or the first hint'}`);
      if (r.wrong >= 4) bits.push(`${r.wrong} wrong tries. Make the answer easier to read, or light the spot`);
      return { name: r.stop.name, text: bits.join('; ') + '.' };
    }),
    ...(avgHunt > est ? [{ name: 'Overall', text: `${Math.round(avgHunt - est)} min over estimate. Cut one checkpoint or start ${Math.ceil((avgHunt - est) / 5) * 5} min earlier.` }] : []),
  ];

  const addTestTeam = () => {
    const n = db.teams.filter((t) => t.session === 'test').length;
    const letter = String.fromCharCode(65 + n);
    // Testers join with this code on their phones, so it's as hard to guess as a live team's.
    const tail = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
    const clueSetId = hunt.clueSets?.[n % hunt.clueSets.length]?.id;
    update((d) => d.teams.push({ id: uid('t'), name: `Test team ${letter}`, code: `TEST-${letter}-${tail.slice(0, 4)}-${tail.slice(4)}`, wave: 1, session: 'test', ...(clueSetId ? { clueSetId } : {}) }));
    if (!session.wavesStarted.has(1)) gm.startWave(1, 'test');
  };

  const exportReport = () => {
    const md = [
      `# Dry-run report: ${hunt.title}`,
      '',
      `- Teams: ${states.length} (${finished.length} finished)`,
      `- Average hunt time: ${avgHunt.toFixed(0)} min vs ${est} estimated`,
      `- Hints used: ${hints}`,
      '',
      '| Checkpoint | Avg min | Est | Hints | Wrong | Verdict |',
      '|---|---|---|---|---|---|',
      ...report.map((r) => `| ${E.stopLabel(hunt, r.index)} · ${r.stop.name} | ${r.avgMin.toFixed(1)} | ${r.stop.estMin} | ${r.hints} | ${r.wrong} | ${r.verdict} |`),
      '',
      '## Suggested fixes',
      ...fixes.map((f) => `- **${f.name}:** ${f.text}`),
      '',
      '## Tester comments',
      ...db.rehearsalNotes.map((c) => `- ${c}`),
    ].join('\n');
    downloadText('dry-run-report.md', md, 'text/markdown');
  };

  return (
    <div className="desk">
      <OrgNav />
      <GameBar app="gm" />
      <header className="desk-header dark">
        <Link to="/gm" className="desk-title" title="Your games">Games Master</Link>
        <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', background: 'var(--brass)', color: '#2A1E06', padding: '5px 10px', borderRadius: 999 }}>TEST MODE</span>
        <CopyBadge dark />
        <span style={{ fontSize: 14, color: '#C9D0CB' }}>Dry run · {states.length} test team{states.length === 1 ? '' : 's'}{lastSolve ? ` · last activity ${E.fmtClock(lastSolve)}` : ''}</span>
        <div className="row wrap" style={{ marginLeft: 'auto' }}>
          <button className="ghost dark" onClick={addTestTeam}>Add test team</button>
          <button className="ghost dark" onClick={exportReport}>Export report</button>
          <button onClick={() => confirm('Delete all test teams, scores and hints?') && gm.clearTestData()} style={{ height: 38, padding: '0 14px', borderRadius: 9, border: 0, background: '#F4C7B8', color: '#4A1B0C', fontWeight: 600 }}>Clear test data</button>
        </div>
      </header>
      <GmNav />
      <DeviceOnlyNote />
      <div style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', fontSize: 13, padding: '10px 24px', textAlign: 'center' }}>Test teams, scores and hints here never reach the real leaderboard. Clear test data before the event.</div>

      <div className="desk-main">
        {states.length > 0 && (
          <div className="card" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 13 }}>
            <b>Test team codes</b>
            {states.map((s) => <span key={s.team.id} className="tag">{s.team.name}{hunt.clueSets?.length ? ` · ${hunt.clueSets.find((set) => set.id === s.team.clueSetId)?.name ?? 'Default'}` : ''}: {s.team.code}</span>)}
            <span className="muted">Join on a phone at <Link to={joinPath(game.slug)}>{joinPath(game.slug)}</Link> with a code to play in test mode.</span>
          </div>
        )}
        <div className="stats">
          <div className="card stat"><span>Average hunt time</span><span className="num">{avgHunt ? `${avgHunt.toFixed(0)} min` : '—'} <small>vs {est} est.</small></span></div>
          <div className="card stat"><span>Slowest checkpoint</span><span className="num" style={{ fontSize: 24 }}>{slowest && slowest.teams ? slowest.stop.name : '—'}</span></div>
          <div className="card stat"><span>Hints used</span><span className="num">{hints} <small>across {states.length} teams</small></span></div>
          <div className={`card stat ${review.length ? 'attn' : ''}`}><span>Checkpoints to review</span><span className="num">{review.length}</span></div>
        </div>

        <div className="split">
          <section className="card flush main">
            <div className="spread wrap" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Checkpoint by checkpoint</h2>
              <span className="small muted">Bar = average time; tick = estimate</span>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Checkpoint</th><th style={{ minWidth: 220 }}>Time taken</th><th>Hints</th><th>Wrong tries</th><th>Verdict</th></tr></thead>
                <tbody>
                  {report.map((r) => {
                    const look = r.verdict === 'Review' ? ['var(--error-bg)', 'var(--error)'] : r.verdict === 'Watch' ? ['var(--warn-bg)', 'var(--brass-text)'] : ['var(--tint)', 'var(--green-hover)'];
                    return (
                      <tr key={r.stop.id}>
                        <td className="nowrap"><b style={{ fontWeight: 600 }}>{E.stopLabel(hunt, r.index)} · {r.stop.name}</b></td>
                        <td>
                          <div className="row" style={{ gap: 10 }}>
                            <div style={{ flex: 1, height: 10, borderRadius: 5, background: 'var(--sand)', position: 'relative' }}>
                              <div style={{ height: 10, borderRadius: 5, width: `${(r.avgMin / max) * 100}%`, background: r.verdict === 'Review' ? 'var(--error)' : 'var(--green)' }} />
                              <span style={{ position: 'absolute', top: -3, left: `${(r.stop.estMin / max) * 100}%`, width: 2, height: 16, background: 'var(--ink)' }} />
                            </div>
                            <span className="nowrap" style={{ fontSize: 13, width: 92 }}>{r.teams ? r.avgMin.toFixed(0) : '—'} / {r.stop.estMin} min</span>
                          </div>
                        </td>
                        <td>{r.hints}</td>
                        <td>{r.wrong}</td>
                        <td><span className="pill" style={{ background: look[0], color: look[1] }}>{r.teams ? r.verdict : 'No data'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="side">
            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Suggested fixes</h2>
              <div className="col" style={{ gap: 10, fontSize: 14, lineHeight: 1.45 }}>
                {fixes.length === 0 && <span className="muted">Nothing stands out yet.</span>}
                {fixes.map((f) => <div key={f.name}><b style={{ fontWeight: 600 }}>{f.name}:</b> {f.text}</div>)}
              </div>
              {fixes.length > 0 && <span className="small muted">Make these changes in the Builder, then publish.</span>}
            </section>
            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Tester comments</h2>
              <div className="col" style={{ gap: 8, fontSize: 13, lineHeight: 1.45 }}>
                {db.rehearsalNotes.map((c, i) => <div key={i} style={{ background: 'var(--paper)', borderRadius: 10, padding: 10 }}>{c}</div>)}
              </div>
              <div className="row">
                <input className="fld sm grow" placeholder="Add a tester comment" value={comment} onChange={(e) => setComment(e.target.value)} />
                <button className="mini" style={{ height: 42 }} disabled={!comment.trim()} onClick={() => { update((d) => d.rehearsalNotes.push(comment.trim())); setComment(''); }}>Add</button>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

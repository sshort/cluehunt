// Team join codes: printed on table cards so a group joins the same live team. Each code is only a
// code and the name on its card: the first player to join with one makes the live team in the
// Games Master console (server play.ts join), and the codes work again in every new run.
// They live on Builder → Teams, in one table: each code's "Plays" is its Builder team (its players
// get that team's clues straight away) or the default clues, where the Games Master can assign one.
// Print only shows which cards it prints.
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { MAX_JOIN_CODES, newJoinCode } from '../shared/clueSets';
import { featuresOf } from '../shared/features';
import { saveDraft, useDB } from '../shared/store';
import type { Hunt, JoinCode } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

function useJoinCodes() {
  const db = useDB();
  const hunt = db.draft;
  const set = (fn: (h: Hunt) => void) => {
    const next = structuredClone(hunt);
    fn(next);
    saveDraft(next);
  };
  const codes = hunt.joinCodes ?? [];
  // Phones join against the published hunt, so a code added or changed since the last publish doesn't work yet.
  const live = db.versions.at(-1)?.hunt;
  const published = new Set((live?.joinCodes ?? []).map((c) => E.normalizeCode(c.code)));
  const edit = (code: string, fn: (c: JoinCode) => void) => set((h) => { const c = h.joinCodes?.find((x) => x.code === code); if (c) fn(c); });
  const remove = (c: JoinCode) => {
    if (!confirm(`Remove ${c.code}? Cards printed with it stop working for new players once you publish.`)) return;
    set((h) => { h.joinCodes = h.joinCodes?.filter((x) => x.code !== c.code); if (!h.joinCodes?.length) delete h.joinCodes; });
  };
  return { db, hunt, live, codes, published, edit, remove, set, full: codes.length >= MAX_JOIN_CODES };
}

/**
 * Builder → Teams: every join code, one row per printed card. "Plays" sets which Builder team its
 * players get (or the default clues, where the Games Master can still assign one), so a code moves
 * between teams without being removed. Each new Builder team gets a code of its own when it's added.
 */
export function JoinCodesTable() {
  const j = useJoinCodes();
  const sets = j.hunt.clueSets ?? [];
  const order = (c: JoinCode) => { const i = sets.findIndex((s) => s.id === c.clueSetId); return i < 0 ? sets.length : i; };
  const rows = [...j.codes].sort((a, b) => order(a) - order(b));
  const unpublished = j.codes.filter((c) => !j.published.has(E.normalizeCode(c.code))).length;
  const addMany = (n: number) => j.set((h) => {
    h.joinCodes ??= [];
    for (let i = 0; i < n && h.joinCodes.length < MAX_JOIN_CODES; i++) {
      const label = `Table ${h.joinCodes.filter((c) => !c.clueSetId).length + 1}`;
      h.joinCodes.push({ label, code: newJoinCode(label) });
    }
    h.features = { ...h.features, teams: true };
  });
  return (
    <section className="card flush r16" aria-label="Team join codes">
      <div className="col" style={{ padding: '16px 16px 8px', gap: 4 }}>
        <h2 style={{ fontSize: 17 }}>Join codes</h2>
        <span className="small muted" style={{ lineHeight: 1.5 }}>One row per printed table card. The first person to use a code makes that team; everyone after them with the same code joins it. <b>Plays</b> is the version they get{sets.length ? '' : ' (add teams above for versions of their own)'}. Without codes, everyone plays solo. Codes work again in every new run.</span>
        {unpublished > 0 && <div className="note small" role="status"><span><b>{unpublished === 1 ? 'A join code doesn’t' : `${unpublished} join codes don’t`} work yet:</b> publish first.{j.live && !featuresOf(j.live).teams ? ' The published hunt also has Teams switched off.' : ''}</span></div>}
      </div>
      {rows.length > 0 && <div className="scroll-x">
        <table>
          <thead><tr><th>Card name</th><th>Code</th><th>Plays</th><th /><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{rows.map((c) => {
            const team = sets.find((s) => s.id === c.clueSetId);
            return <tr key={c.code}>
              <td style={{ minWidth: 160 }}><input className="fld sm" aria-label={`Name on the card for ${c.code}`} value={c.label} onChange={(e) => j.edit(c.code, (x) => { x.label = e.target.value; })} /></td>
              <td><code style={{ letterSpacing: '.06em', userSelect: 'all', fontSize: 14, whiteSpace: 'nowrap' }}>{c.code}</code></td>
              <td style={{ minWidth: 180 }}>
                <select className="fld sm" aria-label={`What ${c.label} plays`} value={team?.id ?? ''} onChange={(e) => j.edit(c.code, (x) => { if (e.target.value) x.clueSetId = e.target.value; else delete x.clueSetId; })}>
                  <option value="">{sets.length ? 'Default clues (GM can assign)' : 'The hunt'}</option>
                  {sets.map((s) => <option key={s.id} value={s.id}>{s.symbol ? `${s.symbol} ` : ''}{s.name || 'Unnamed team'}</option>)}
                </select>
              </td>
              <td>{!j.published.has(E.normalizeCode(c.code)) && <span className="tag nowrap" style={{ color: 'var(--brass-text)' }} title="Publish the hunt before anyone joins with this code">Not published</span>}</td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                  <button className="mini" onClick={() => confirm(`Give ${c.label} a new code? Cards already printed with ${c.code} stop working once you publish.`) && j.edit(c.code, (x) => { x.code = newJoinCode(x.label); })}>New code</button>
                  <button className="mini" style={{ color: 'var(--error)' }} onClick={() => j.remove(c)}>Remove</button>
                </span>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      <div className="row wrap" style={{ gap: 8, padding: '12px 16px 16px' }}>
        <button className="ghost" onClick={() => addMany(1)} disabled={j.full}>+ Add a code</button>
        <button className="ghost" onClick={() => addMany(4)} disabled={j.full}>+ Add 4</button>
        {j.full && <span className="small muted" style={{ alignSelf: 'center' }}>Up to {MAX_JOIN_CODES} codes.</span>}
      </div>
    </section>
  );
}

/** Builder → Print: which join cards print, and where to change them. */
export function JoinCardsSummary({ clueSetId }: { clueSetId?: string }) {
  const j = useJoinCodes();
  const O = useOrgLinks();
  const sets = j.hunt.clueSets ?? [];
  const printing = j.codes.filter((c) => !clueSetId || c.clueSetId === clueSetId);
  const teamOf = (c: JoinCode) => sets.find((s) => s.id === c.clueSetId)?.name;
  return (
    <section className="card col" style={{ gap: 8 }} aria-label="Join cards">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Join cards</h2>
      {printing.length ? <>
        <span className="small muted">One card per team join code:</span>
        <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
          {printing.map((c) => <li key={c.code}><b>{c.label}</b>{teamOf(c) && teamOf(c) !== c.label ? ` · plays ${teamOf(c)}` : ''}{!j.published.has(E.normalizeCode(c.code)) && <span style={{ color: 'var(--brass-text)' }}> · not published</span>}</li>)}
        </ul>
      </> : <span className="small muted">{clueSetId ? 'This team has no join code, so its join cards print without a team.' : 'No team join codes, so the join cards print without a team: everyone plays solo, or types a team code.'}</span>}
      <Link to={O.build('teams')} className="small">Change join codes on Teams</Link>
    </section>
  );
}

// Team join codes: printed on table cards so a group joins the same live team. Each code is only a
// code and the name on its card: the first player to join with one makes the live team in the
// Games Master console (server play.ts join), and the codes work again in every new run.
// They live on Builder → Teams: a Builder team's own codes sit with it (its players get that
// team's clues straight away), and "other" codes play the defaults or wait for the Games Master.
// Print only shows which cards it prints.
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { MAX_JOIN_CODES, newJoinCode } from '../shared/clueSets';
import { featuresOf } from '../shared/features';
import { saveDraft, useDB } from '../shared/store';
import type { ClueSet, Hunt, JoinCode } from '../shared/types';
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
  const add = (label: string, clueSetId?: string) => set((h) => {
    h.joinCodes ??= [];
    if (h.joinCodes.length >= MAX_JOIN_CODES) return;
    h.joinCodes.push({ label, code: newJoinCode(label), ...(clueSetId ? { clueSetId } : {}) });
    h.features = { ...h.features, teams: true };
  });
  const edit = (code: string, fn: (c: JoinCode) => void) => set((h) => { const c = h.joinCodes?.find((x) => x.code === code); if (c) fn(c); });
  const remove = (c: JoinCode) => {
    if (!confirm(`Remove ${c.code}? Cards printed with it stop working for new players once you publish.`)) return;
    set((h) => { h.joinCodes = h.joinCodes?.filter((x) => x.code !== c.code); if (!h.joinCodes?.length) delete h.joinCodes; });
  };
  return { db, hunt, live, codes, published, add, edit, remove, set, full: codes.length >= MAX_JOIN_CODES };
}

/** One code: what it prints as, whether it works yet, and new code / remove. */
function CodeRow({ c, j, labelled }: { c: JoinCode; j: ReturnType<typeof useJoinCodes>; labelled: boolean }) {
  const live = j.published.has(E.normalizeCode(c.code));
  return (
    <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
      {!labelled && <span className="small muted" style={{ minWidth: 70 }}>Join code</span>}
      {labelled && <input className="fld sm" style={{ flex: '0 1 180px' }} aria-label="Name on the card" value={c.label} onChange={(e) => j.edit(c.code, (x) => { x.label = e.target.value; })} />}
      <code style={{ letterSpacing: '.06em', userSelect: 'all', fontSize: 14 }}>{c.code}</code>
      {!live && <span className="tag" style={{ color: 'var(--brass-text)' }} title="Publish the hunt before anyone joins with this code">Not published</span>}
      <span className="grow" />
      <button className="mini" onClick={() => confirm(`Give ${c.label} a new code? Cards already printed with ${c.code} stop working once you publish.`) && j.edit(c.code, (x) => { x.code = newJoinCode(x.label); })}>New code</button>
      <button className="mini" style={{ color: 'var(--error)' }} onClick={() => j.remove(c)}>Remove code</button>
    </div>
  );
}

/** A Builder team's own join codes, in its row on Builder → Teams. */
export function TeamCodes({ team }: { team: ClueSet }) {
  const j = useJoinCodes();
  const mine = j.codes.filter((c) => c.clueSetId === team.id);
  const name = team.name || 'this team';
  return (
    <div className="col" style={{ gap: 6, flex: '1 1 100%', paddingLeft: 2 }}>
      {mine.map((c) => <CodeRow key={c.code} c={c} j={j} labelled={mine.length > 1} />)}
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        {!mine.length && <span className="small muted">No join code: its players join solo or with another code, and the Games Master puts them in {name}.</span>}
        <button className="mini" disabled={j.full} onClick={() => j.add(mine.length ? `${team.name} ${mine.length + 1}` : team.name, team.id)}>{mine.length ? '+ Another code (another table)' : '+ Join code'}</button>
      </div>
    </div>
  );
}

/** Codes that aren't a Builder team's: tables that play the defaults, or that the Games Master assigns. */
export function OtherCodesCard() {
  const j = useJoinCodes();
  const sets = j.hunt.clueSets ?? [];
  const other = j.codes.filter((c) => !c.clueSetId || !sets.some((s) => s.id === c.clueSetId));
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
    <section className="card r16 col" style={{ padding: 20, gap: 10 }} aria-label="Team join codes">
      <h2 style={{ fontSize: 17 }}>{sets.length ? 'Other join codes' : 'Team join codes'}</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>
        {sets.length
          ? 'Codes for tables that aren’t one of the teams above: they play the default clues, or the Games Master puts them in a team on the day.'
          : 'One per table or group, printed on its join card. The first person to use a code makes the team; everyone after them with the same code joins it. Without codes, everyone plays solo.'}
        {' '}Codes work again in every new run.
      </span>
      {unpublished > 0 && <div className="note small" role="status"><span><b>{unpublished === 1 ? 'A join code doesn’t' : `${unpublished} join codes don’t`} work yet:</b> publish first.{j.live && !featuresOf(j.live).teams ? ' The published hunt also has Teams switched off.' : ''}</span></div>}
      {other.map((c, i) => <div key={c.code} style={{ paddingTop: i ? 8 : 0, borderTop: i ? '1px solid var(--line)' : undefined }}><CodeRow c={c} j={j} labelled /></div>)}
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="ghost" onClick={() => addMany(1)} disabled={j.full}>+ Add a code</button>
        <button className="ghost" onClick={() => addMany(4)} disabled={j.full}>+ Add 4</button>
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

// Builder → Print → Player pack: join codes to print on team cards before the day. Only codes and
// the name on each card, not teams: the first player to join with one makes a live team in the
// Games Master console (server play.ts join), and the codes work again in every new run.
import * as E from '../shared/engine';
import { MAX_JOIN_CODES, newJoinCode } from '../shared/clueSets';
import { featuresOf } from '../shared/features';
import { saveDraft, useDB } from '../shared/store';
import type { Hunt, JoinCode } from '../shared/types';

export function JoinCodesCard() {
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
  const unpublished = codes.filter((c) => !published.has(E.normalizeCode(c.code))).length;
  const add = (n: number) => set((h) => {
    h.joinCodes ??= [];
    for (let i = 0; i < n && h.joinCodes.length < MAX_JOIN_CODES; i++) {
      const label = `Table ${h.joinCodes.length + 1}`;
      h.joinCodes.push({ label, code: newJoinCode(label) });
    }
    h.features = { ...h.features, teams: true };
  });
  const sets = hunt.clueSets ?? [];
  const without = sets.filter((s) => !codes.some((c) => c.clueSetId === s.id));
  const perTeam = () => set((h) => {
    h.joinCodes ??= [];
    for (const s of without) if (h.joinCodes.length < MAX_JOIN_CODES) h.joinCodes.push({ label: s.name, code: newJoinCode(s.name), clueSetId: s.id });
    h.features = { ...h.features, teams: true };
  });
  const edit = (i: number, fn: (c: JoinCode) => void) => set((h) => { if (h.joinCodes?.[i]) fn(h.joinCodes[i]); });
  return <section className="card col" style={{ gap: 10 }} aria-label="Team join codes">
    <h2 style={{ fontSize: 16, fontWeight: 600 }}>Team join codes</h2>
    <span className="small muted">Each code prints its own join card. A code becomes a team in the Games Master console when its first player joins, and works again every run.{sets.length ? ' Give a code a Builder team and its players get that team’s clues straight away.' : ''}</span>
    {!codes.length && <div className="note small" role="status"><span><b>No codes yet,</b> so the join cards print without a team: players type a team code or play solo.</span></div>}
    {unpublished > 0 && <div className="note small" role="status"><span><b>{unpublished === codes.length ? (codes.length === 1 ? 'This code doesn’t' : 'These codes don’t') : `${unpublished} of these codes don’t`} work yet:</b> publish first.{live && !featuresOf(live).teams ? ' The published hunt also has Teams switched off.' : ''}</span></div>}
    {codes.map((c, i) => <div key={i} className="col" style={{ gap: 4, paddingTop: i ? 8 : 0, borderTop: i ? '1px solid var(--line)' : undefined }}>
      <input className="fld sm" aria-label="Name on the card" value={c.label} onChange={(e) => edit(i, (x) => { x.label = e.target.value; })} />
      {sets.length > 0 && <select className="fld sm" aria-label={`Builder team for ${c.label}`} value={c.clueSetId ?? ''} onChange={(e) => edit(i, (x) => { if (e.target.value) x.clueSetId = e.target.value; else delete x.clueSetId; })}>
        <option value="">Builder team: the Games Master assigns it</option>
        {sets.map((s) => <option key={s.id} value={s.id}>Builder team: {s.name}</option>)}
      </select>}
      <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
        <code style={{ letterSpacing: '.06em', userSelect: 'all' }}>{c.code}</code>
        {!published.has(E.normalizeCode(c.code)) && <span className="tag" style={{ color: 'var(--brass-text)' }} title="Publish the hunt before anyone joins with this code">Not published</span>}
        <span className="grow" />
        <button className="mini" onClick={() => confirm(`Give ${c.label} a new code? Cards already printed with ${c.code} stop working once you publish.`) && edit(i, (x) => { x.code = newJoinCode(x.label); })}>New code</button>
        <button className="mini" style={{ color: 'var(--error)' }} onClick={() => confirm(`Remove ${c.code}? Cards printed with it stop working for new players once you publish.`) && set((h) => { h.joinCodes = h.joinCodes?.filter((_, j) => j !== i); if (!h.joinCodes?.length) delete h.joinCodes; })}>Remove</button>
      </div>
    </div>)}
    <div className="row wrap" style={{ gap: 8 }}>
      <button className="ghost" onClick={() => add(1)} disabled={codes.length >= MAX_JOIN_CODES}>+ Add a code</button>
      <button className="ghost" onClick={() => add(4)} disabled={codes.length >= MAX_JOIN_CODES}>+ Add 4</button>
      {without.length > 0 && <button className="ghost" onClick={perTeam} disabled={codes.length >= MAX_JOIN_CODES}>+ One per Builder team ({without.map((s) => s.name).join(', ')})</button>}
    </div>
  </section>;
}

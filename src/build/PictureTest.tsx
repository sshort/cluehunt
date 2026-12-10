// Builder → a Sight or Photo checkpoint → Test with your own pictures: drop in pictures (a phone
// photo of the printed jigsaw, the other team's picture, something nearby) and see, for each, what
// the players' camera would make of it: this checkpoint's score against everything it must not take
// for it (other Sight checkpoints, decoys, other teams' versions of this one). Nothing is saved.
import { useEffect, useState } from 'react';
import { getEmbedder, loadImage } from '../components/embedder';
import { pictureViews } from '../components/sightViews';
import { rivalVersions, stopVersion } from '../shared/clueSets';
import { guideRect, scoreFrame, THRESHOLDS } from '../shared/photomatch';
import { cosine, decodeEmbedding, SIGHT_DEFAULTS, SIGHT_LEAD, SIGHT_VERSION_LEAD, validEmbedding } from '../shared/sight';
import type { Hunt, Stop } from '../shared/types';

interface Score { name: string; score: number; lead?: number }
interface Tested { id: string; url: string; label: string; own: number; others: Score[]; pass: boolean; why: string }

const refsOf = (s: Stop['sight']) => (s?.refs ?? []).flatMap((r) => [r.emb, ...(r.zoom ?? [])]).filter(validEmbedding).map(decodeEmbedding);
/** "Team Elves’" or "Red’s". */
const their = (name: string) => (name.endsWith('s') ? `${name}’` : `${name}’s`);
const pct = (x: number) => `${Math.round(Math.max(0, x) * 100)}%`;

/** `stop`: the checkpoint as the hunt stores it (its default version); `teamId`: whose version to test ('' the default). */
export function PictureTest({ kind, hunt, stop, teamId }: { kind: 'sight' | 'photo'; hunt: Hunt; stop: Stop; teamId: string }) {
  const [rows, setRows] = useState<Tested[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => () => rows.forEach((r) => URL.revokeObjectURL(r.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = stopVersion(hunt, stop, teamId);
  const rivals = rivalVersions(hunt, stop, teamId);

  async function sightTest(img: HTMLImageElement): Promise<Omit<Tested, 'id' | 'url' | 'label'>> {
    const embedder = await getEmbedder();
    const live = pictureViews(img).map((c) => embedder.embed(c));
    const best = (refs: Float32Array[]) => refs.reduce((m, r) => live.reduce((n, l) => Math.max(n, cosine(r, l)), m), 0);
    const threshold = mine.sight?.threshold || SIGHT_DEFAULTS.threshold;
    const own = best(refsOf(mine.sight));
    const others: Score[] = [
      ...rivals.map((r) => ({ name: `${their(r.name)} version of this checkpoint`, score: best(refsOf(r.sight)), lead: SIGHT_VERSION_LEAD })),
      ...hunt.stops.filter((s) => s.id !== stop.id && s.type === 'Sight').map((s) => ({ name: s.name, score: best(refsOf(stopVersion(hunt, s, teamId).sight)), lead: SIGHT_LEAD })).filter((x) => x.score > 0),
    ].sort((a, b) => b.score - a.score);
    const top = others[0];
    const close = others.find((o) => own - o.score < (o.lead ?? SIGHT_LEAD));
    const pass = own >= threshold && !close;
    const why = pass ? `Would match: ${pct(own)} (needs ${pct(threshold)}), ${top ? `${Math.round((own - top.score) * 100)} points ahead of ${top.name}` : 'nothing else close'}.`
      : own < threshold ? `Wouldn’t match: ${pct(own)}, below ${pct(threshold)}.`
      : `Wouldn’t match: ${pct(own)} is too close to ${close!.name} (${pct(close!.score)}); it needs a ${Math.round((close!.lead ?? SIGHT_LEAD) * 100)}-point lead.`;
    return { own, others, pass, why };
  }

  async function photoTest(img: HTMLImageElement): Promise<Omit<Tested, 'id' | 'url' | 'label'>> {
    const p = mine.photo;
    if (!p?.target) throw new Error('Upload the photo to find first.');
    const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const frame = ctx.getImageData(0, 0, c.width, c.height);
    // The picture as if the player had fitted it inside the frame: most of it, the target's shape.
    const named = [
      { id: 't', name: 'this photo', ref: p.target },
      ...p.decoys.map((d, i) => ({ id: `d${i}`, name: `decoy ${i + 1}${d.label ? ` (${d.label})` : ''}`, ref: d })),
      ...rivals.flatMap((r, i) => (r.photo?.target ? [{ id: `r${i}`, name: `${their(r.name)} photo`, ref: r.photo.target }] : [])),
    ];
    const scores = scoreFrame(frame, guideRect(c.width, c.height, p.target.aspect, 0.92), named.map((n) => ({ id: n.id, sig: n.ref.sig, aspect: n.ref.aspect })));
    const t = THRESHOLDS[p.strictness];
    const own = scores.get('t') ?? 0;
    const others = named.slice(1).map((n) => ({ name: n.name, score: scores.get(n.id) ?? 0 })).sort((a, b) => b.score - a.score);
    const top = others[0];
    const pass = own >= t.score && (!top || own - top.score >= t.margin);
    const wins = top && top.score >= t.score && top.score - Math.max(own, others[1]?.score ?? 0) >= t.margin;
    const why = pass ? `Would match: ${pct(own)} (needs ${pct(t.score)}), ${top ? `${Math.round((own - top.score) * 100)} points ahead of ${top.name}` : 'no decoys'}.`
      : wins ? `Would be taken for ${top.name} (${pct(top.score)}).`
      : own < t.score ? `Wouldn’t match: ${pct(own)}, below ${pct(t.score)}.`
      : `Wouldn’t match: ${pct(own)} is too close to ${top!.name} (${pct(top!.score)}).`;
    return { own, others, pass, why };
  }

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr('');
    setBusy(kind === 'sight' ? 'Recognising… (the first time loads about 8 MB)' : 'Reading…');
    try {
      const out: Tested[] = [];
      for (const f of [...files].slice(0, 12)) {
        const url = URL.createObjectURL(f);
        const img = await loadImage(url);
        out.push({ id: `${Date.now()}-${out.length}`, url, label: f.name, ...(kind === 'sight' ? await sightTest(img) : await photoTest(img)) });
      }
      setRows((r) => [...out, ...r]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t test that picture.');
    } finally {
      setBusy('');
    }
  };

  return (
    <details className="col" style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 15 }}>Test with your own pictures</summary>
      <div className="col" style={{ gap: 10, marginTop: 10 }}>
      <span className="small muted" style={{ lineHeight: 1.5 }}>
        Add pictures to see what the players’ camera would make of each: a phone photo of the real thing (or the printed puzzle), and things it mustn’t accept, such as {rivals.length ? `${rivals.map((r) => `${their(r.name)} picture`).join(' or ')}, ` : ''}something nearby or a look-alike. Each is scored against {teamId ? 'this team’s version' : 'this checkpoint'}{rivals.length ? ', the other teams’ versions' : ''}{kind === 'sight' ? ' and the other Sight checkpoints' : ' and its decoys'}. One still picture is one camera frame; players need a few in a row. Nothing is saved.
      </span>
      <label className="ghost" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
        + Add pictures to test
        <input type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      </label>
      {busy && <span className="small" role="status">{busy}</span>}
      {err && <span className="small err" role="alert">{err}</span>}
      {rows.map((r) => (
        <div key={r.id} className="row" style={{ gap: 12, alignItems: 'flex-start', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <img src={r.url} alt={r.label} style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)', flex: 'none' }} />
          <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
            <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
            <b className="small" style={{ color: r.pass ? 'var(--green-hover)' : 'var(--brass-text)' }}>{r.pass ? '✓' : '✗'} {r.why}</b>
            <span className="small muted">This {kind === 'sight' ? 'checkpoint' : 'photo'}: {pct(r.own)}{r.others.slice(0, 4).map((o) => ` · ${o.name}: ${pct(o.score)}`).join('')}</span>
          </div>
          <button className="mini" onClick={() => { URL.revokeObjectURL(r.url); setRows((x) => x.filter((y) => y.id !== r.id)); }}>Remove</button>
        </div>
      ))}
      </div>
    </details>
  );
}

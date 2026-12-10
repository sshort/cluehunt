import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { isKitFile, printableAssetUrl, printableDownloadName } from '../shared/printableCatalog';
import type { PrintableFile } from '../shared/types';
import { zipFiles } from '../shared/zip';

const SPARE = 'Spare team files';

const isCutFile = (file: PrintableFile) => /cricut|cut file/i.test(`${file.label} ${file.description ?? ''}`);

/**
 * `onHide` (the Builder's draft only): take a bundled or uploaded file off the list, or put it back.
 * `onAssign`, with `teams` and `checkpoints`: which team's pack a kit or uploaded file is in, and its checkpoint.
 * `puzzlesHref`: where a made puzzle's files are changed (they go when the puzzle does).
 */
export function PrintableDownloads({ files: all, slug, onHide, onAssign, teams = [], checkpoints = [], puzzlesHref }: {
  files: PrintableFile[]; slug: string;
  onHide?: (file: PrintableFile, hide: boolean) => void;
  /** The Builder's draft only: give a kit or uploaded file to a team ('' shared) or a checkpoint ('' none). */
  onAssign?: (file: PrintableFile, change: { teamPack?: string; checkpointId?: string }) => void;
  teams?: { id: string; name: string }[];
  checkpoints?: { id: string; label: string }[];
  puzzlesHref?: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A bundled file for a checkpoint the hunt no longer has isn't offered at all; one the organiser
  // removed waits under Removed, to put back.
  const files = all.filter((file) => !file.unused && !file.hidden);
  const removed = all.filter((file) => !file.unused && file.hidden);
  const hasCarolFiles = files.some((file) => file.path.startsWith('/printables/christmas-carol/'));
  const hasPresentFiles = files.some((file) => file.path.startsWith('/printables/christmas-present/'));
  const shared = files.filter((file) => !file.teamPack && !file.spareFor);
  const spare = files.filter((file) => file.spareFor);
  const packs = new Map<string, PrintableFile[]>();
  for (const file of files) if (file.teamPack) packs.set(file.teamPack, [...(packs.get(file.teamPack) ?? []), file]);
  // Filters: whose files (all teams, one team with the shared files it needs too, only shared, spare) and what kind.
  const [team, setTeam] = useState('');
  const [kind, setKind] = useState('');
  const [use, setUse] = useState<'' | 'print' | 'cut'>('');
  const teamChoices: [string, string, number][] = [
    ['', 'All teams', shared.length + [...packs.values()].reduce((n, items) => n + items.length, 0)],
    ...[...packs].map(([name, items]): [string, string, number] => [`pack:${name}`, name, shared.length + items.length]),
    ...(packs.size && shared.length ? [['shared', 'Shared only', shared.length] as [string, string, number]] : []),
    ...(spare.length ? [['spare', 'Spare', spare.length] as [string, string, number]] : []),
    ...(removed.length ? [['removed', 'Removed', removed.length] as [string, string, number]] : []),
  ];
  const teamNow = teamChoices.some(([k]) => k === team) ? team : '';
  const byTeam = (file: PrintableFile) => teamNow === 'spare' ? !!file.spareFor
    : file.spareFor ? false
    : teamNow === 'shared' ? !file.teamPack
    : teamNow.startsWith('pack:') ? !file.teamPack || file.teamPack === teamNow.slice(5)
    : true;
  const kinds = [...new Set(files.filter(byTeam).map((file) => file.kind || 'Other'))];
  const kindNow = kinds.includes(kind) ? kind : '';
  const shows = (file: PrintableFile) => byTeam(file)
    && (!kindNow || (file.kind || 'Other') === kindNow)
    && (!use || (use === 'cut') === isCutFile(file));
  const visible = files.filter(shows);
  const chosen = files.filter((file) => selected.includes(file.path));
  const sections = [
    ...(packs.size || spare.length ? [{ name: 'Shared files', items: shared }, ...[...packs].map(([name, items]) => ({ name, items }))] : [{ name: 'Files', items: files }]),
    ...(spare.length ? [{ name: SPARE, items: spare }] : []),
  ].map((section) => ({ ...section, items: section.items.filter(shows) })).filter((s) => s.items.length);
  const toggle = (path: string) => setSelected((before) => before.includes(path) ? before.filter((p) => p !== path) : [...before, path]);

  const downloadZip = async (items: PrintableFile[], name = `${slug}-printables.zip`) => {
    if (!items.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const entries = await Promise.all(items.map(async (file) => {
        const blob = await selfContained(printableAssetUrl(file.path)).catch(() => { throw new Error(`Could not fetch ${file.label}.`); });
        return { name: printableDownloadName(file), data: new Uint8Array(await blob.arrayBuffer()) };
      }));
      const url = URL.createObjectURL(new Blob([zipFiles(entries)], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the ZIP download.');
    } finally {
      setBusy(false);
    }
  };

  // A made puzzle's file is a data: URL, which browsers won't open in a new tab, and its pictures
  // are links to this site, which a file on its own can't reach: either way a blank page. So a
  // preview or download is built with its pictures inside, and opened or saved as a blob: URL.
  const preview = (url: string) => (e: ReactMouseEvent) => {
    if (!needsBuilding(url)) return;
    e.preventDefault();
    const tab = window.open('', '_blank'); // now, while it's still the click: a popup blocker allows it
    if (tab) tab.opener = null;
    void selfContained(url).then((blob) => {
      const blobUrl = URL.createObjectURL(blob);
      if (tab) tab.location.href = blobUrl; else window.open(blobUrl, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    }, () => { tab?.close(); setError('Could not open that file.'); });
  };
  const download = (url: string, name: string) => (e: ReactMouseEvent) => {
    if (!needsBuilding(url)) return;
    e.preventDefault();
    void selfContained(url).then((blob) => {
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    }, () => setError('Could not prepare that download.'));
  };

  // Under its checkpoint's heading, a card needn't repeat the checkpoint.
  const renderFile = (file: PrintableFile) => {
    const title = file.group && file.label.startsWith(`${file.group} · `) ? file.label.slice(file.group.length + 3) : file.label;
    const checked = selected.includes(file.path);
    const format = file.path.toLowerCase().endsWith('.pdf') ? 'PDF' : 'SVG';
    const assetUrl = printableAssetUrl(file.path);
    return <article key={file.path} className={`printable-file${checked ? ' selected' : ''}`}>
      <label className="row" style={{ alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={checked} onChange={() => toggle(file.path)} style={{ marginTop: 2 }} />
        <b style={{ fontSize: 13, lineHeight: 1.3 }} title={file.label}>{title}</b>
      </label>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
        <a className="printable-thumb" href={assetUrl} target="_blank" rel="noreferrer" onClick={preview(assetUrl)} aria-label={`Preview ${file.label}`}>
          {format === 'SVG' ? <img src={assetUrl} alt="" loading="lazy" /> : <span className="small">PDF</span>}
        </a>
        <div className="col" style={{ gap: 6, minWidth: 0 }}>
          <span className="small muted" style={{ lineHeight: 1.35 }}>{file.description || `Open the ${format} to inspect it at full size.`}</span>
          <div className="row wrap" style={{ gap: 9, fontSize: 12 }}>
            <a href={assetUrl} target="_blank" rel="noreferrer" onClick={preview(assetUrl)}>Full preview</a>
            <a href={assetUrl} download={printableDownloadName(file)} onClick={download(assetUrl, printableDownloadName(file))}>Download {format}</a>
          </div>
          {onAssign && !file.puzzleId && !file.hidden && <div className="row wrap" style={{ gap: 6 }}>
            {teams.length > 0 && <select className="fld sm" style={{ height: 28, width: 'auto', fontSize: 12 }} aria-label={`Which team gets ${title}`}
              value={file.teamPack ? teams.find((t) => t.name === file.teamPack)?.id ?? '' : file.spareFor ? '__spare' : ''}
              onChange={(e) => { if (e.target.value !== '__spare') onAssign(file, { teamPack: e.target.value }); }}>
              <option value="">For: every team (shared)</option>
              {teams.map((t) => <option key={t.id} value={t.id}>For: {t.name}</option>)}
              {file.spareFor && <option value="__spare">Spare (made for {file.spareFor})</option>}
            </select>}
            {checkpoints.length > 0 && <select className="fld sm" style={{ height: 28, width: 'auto', fontSize: 12 }} aria-label={`Which checkpoint ${title} is for`}
              value={file.checkpointId ?? ''} onChange={(e) => onAssign(file, { checkpointId: e.target.value })}>
              {/* A kit file always belongs to a checkpoint: Not needed takes one off. */}
              {(!isKitFile(file.path) || !file.checkpointId) && <option value="">No checkpoint</option>}
              {checkpoints.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>}
          </div>}
          {/* Where it comes from, so a file nobody needs can be traced and taken off. */}
          <div className="row wrap small muted" style={{ gap: 8, alignItems: 'center' }}>
            <span>{file.puzzleId ? `From a ${file.kind ?? 'made'} puzzle` : file.kind === 'Uploaded' ? 'Uploaded file' : `Christmas kit · ${file.kind ?? 'bundled'}`}</span>
            {file.puzzleId
              ? puzzlesHref && <Link to={`${puzzlesHref}?open=${encodeURIComponent(file.puzzleId)}`}>Change or remove on Puzzles</Link>
              : onHide && (file.hidden
                ? <button type="button" className="mini" style={{ height: 26 }} onClick={() => onHide(file, false)}>Put back</button>
                : <button type="button" className="mini" style={{ height: 26 }} title="Take it off Downloads and the team packs. It can be put back under Removed." onClick={() => onHide(file, true)}>Not needed</button>)}
          </div>
        </div>
      </div>
    </article>;
  };

  return (
    <section className="card col" style={{ gap: 12 }} aria-label="Downloadable files">
      <div className="col" style={{ gap: 3 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Downloadable files</h2>
        <span className="small muted">Open a full preview or select several files to download in one ZIP.</span>
      </div>
      {(hasCarolFiles || hasPresentFiles) && (
        <details className="col" style={{ gap: 8 }} aria-label="Recommended Cricut materials">
          <summary style={{ fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Recommended materials</summary>
          <div className="printable-materials">
            {hasCarolFiles && <>
              <div><b>Carol masks</b><span>Dark, opaque matte cardstock, about 216 gsm (80 lb), so other grid letters stay hidden.</span></div>
              <div><b>Letter grids and team cards</b><span>White matte 160–220 gsm cardstock for clear printing and a flat surface.</span></div>
            </>}
            {hasPresentFiles && <>
              <div><b>Parcel net</b><span>Smooth, uncoated 216 gsm cardstock. Score the fold lines before folding.</span></div>
              <div><b>Parcel inserts</b><span>Opaque white matte 120–160 gsm paper or card per face. Join with thin double-sided adhesive and check that hidden letters cannot show through.</span></div>
            </>}
          </div>
          <p className="small muted">Print at 100% size. Use a StandardGrip mat for 216 gsm cardstock and a scoring tool that fits your machine. Test one complete set before cutting for every team. <a href="https://help.cricut.com/hc/en-us/articles/20870548437527-Cricut-Cardstock-Instructions" target="_blank" rel="noreferrer">Cricut cardstock guide</a></p>
        </details>
      )}
      <div className="row wrap" style={{ gap: '8px 14px', alignItems: 'center' }} role="group" aria-label="Filter the files">
        {teamChoices.length > 1 && <div className="row wrap" style={{ gap: 6 }}>
          {teamChoices.map(([key, name, n]) => <button key={key} type="button" className="mini" aria-pressed={teamNow === key} onClick={() => setTeam(key)}>{name} ({n})</button>)}
        </div>}
        {kinds.length > 1 && <select className="fld sm" style={{ width: 'auto', height: 32 }} aria-label="Type of file" value={kindNow} onChange={(e) => setKind(e.target.value)}>
          <option value="">Every type</option>
          {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>}
        <select className="fld sm" style={{ width: 'auto', height: 32 }} aria-label="Print or cut" value={use} onChange={(e) => setUse(e.target.value as '' | 'print' | 'cut')}>
          <option value="">Print and cut files</option>
          <option value="print">To print</option>
          <option value="cut">Cut files (Cricut)</option>
        </select>
        {teamNow !== 'removed' && visible.length < files.length && <span className="small muted">Showing {visible.length} of {files.length}</span>}
      </div>
      {teamNow === 'spare' && <span className="small muted">Made for teams this hunt doesn’t have ({[...new Set(spare.map((f) => f.spareFor))].join(', ')}): kits for an extra table. Give them to one of your teams on Builder → Teams if you like.</span>}
      {teamNow.startsWith('pack:') && <span className="small muted">Everything {teamNow.slice(5)} needs: their own files and the shared ones.</span>}
      <div className="row wrap" style={{ gap: 6 }}>
        <button type="button" className="mini" onClick={() => setSelected((before) => [...new Set([...before, ...visible.map((file) => file.path)])])} disabled={visible.every((file) => selected.includes(file.path))}>Select {visible.length < files.length ? 'these' : 'all'}</button>
        <button type="button" className="mini" onClick={() => setSelected([])} disabled={!chosen.length}>Clear</button>
        <button type="button" className="primary-sm" onClick={() => void downloadZip(chosen)} disabled={!chosen.length || busy}>
          {busy ? 'Preparing ZIP…' : `Download selected (${chosen.length})`}
        </button>
      </div>
      {error && <span className="small err" role="alert">{error}</span>}
      {teamNow === 'removed' && <div className="col" style={{ gap: 8 }}>
        <span className="small muted">Files you marked not needed: they’re left out of the lists and team packs.</span>
        <div className="printable-grid">{removed.map(renderFile)}</div>
      </div>}
      <div className="printable-list col" style={{ gap: 22 }} hidden={teamNow === 'removed'}>
        {sections.map(({ name, items }) => {
          const pack = name !== 'Shared files' && packs.has(name);
          const zipItems = pack ? [...shared, ...packs.get(name)!] : items;
          const groups = new Map<string, PrintableFile[]>();
          for (const file of items) groups.set(file.group || 'Files', [...(groups.get(file.group || 'Files') ?? []), file]);
          // In checkpoint order (the bundled files come before the puzzles' own); the rest after.
          const at = (group: string) => Number(group.match(/^Checkpoint (\d+) · /)?.[1] ?? 1e6);
          const ordered = [...groups].sort(([a], [b]) => at(a) - at(b));
          return <section key={name} className="col" style={{ gap: 10 }} aria-label={name}>
            <div className="row wrap" style={{ gap: 8 }}>
              <h3 style={{ fontSize: 16, fontWeight: 650, marginRight: 'auto' }}>{name}</h3>
              {pack && <>
                <button type="button" className="mini" onClick={() => setSelected((before) => [...new Set([...before, ...zipItems.map((file) => file.path)])])}>Select pack</button>
                <button type="button" className="mini" disabled={busy} onClick={() => void downloadZip(zipItems, `${slug}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pack.zip`)}>Download pack ({zipItems.length})</button>
              </>}
            </div>
            {pack && <span className="small muted">The pack includes the shared files{teamNow ? '' : ' above'}.</span>}
            {ordered.map(([group, groupFiles]) => <div key={group} className="col" style={{ gap: 8 }}>
              {(() => {
                // Every kit or uploaded file here, in every pack: one click when the checkpoint doesn't use them.
                const here = files.filter((f) => (f.group || 'Files') === group && !f.puzzleId);
                const heading = packs.size > 0 || spare.length > 0;
                if (!heading && !(onHide && here.length > 1)) return null;
                return <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                  {heading && <h4 style={{ fontSize: 13, fontWeight: 700 }}>{group}</h4>}
                  {onHide && here.length > 1 && <button type="button" className="mini" style={{ height: 26 }} title={`Take all ${here.length} kit or uploaded files for ${group} off Downloads and every team pack`}
                    onClick={() => confirm(`Mark all ${here.length} kit or uploaded files for ${group} not needed (in every team’s pack)? They can be put back under Removed.`) && here.forEach((f) => onHide(f, true))}>None of these needed ({here.length})</button>}
                </div>;
              })()}
              <div className="printable-grid">{groupFiles.map(renderFile)}</div>
            </div>)}
          </section>;
        })}
      </div>
    </section>
  );
}

/** A data: URL's contents as a Blob (base64 or percent-encoded). */
export function dataUrlBlob(url: string): Blob {
  const comma = url.indexOf(',');
  const head = url.slice(5, comma);
  const body = url.slice(comma + 1);
  const type = head.split(';')[0] || 'text/plain';
  if (head.endsWith(';base64')) return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type });
  return new Blob([decodeURIComponent(body)], { type });
}

/** Made puzzles' files (data: URLs) need building before they open or save on their own. */
const needsBuilding = (url: string) => url.startsWith('data:');

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/** A file as a Blob that works on its own: an SVG's pictures on this site (/api/media/…) put inside it. */
export async function selfContained(url: string): Promise<Blob> {
  let blob: Blob;
  if (url.startsWith('data:')) blob = dataUrlBlob(url);
  else {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    blob = await r.blob();
  }
  if (!blob.type.includes('svg')) return blob;
  let text = await blob.text();
  for (const ref of new Set(text.match(/\/api\/media\/[A-Za-z0-9_-]+/g) ?? [])) {
    const r = await fetch(ref).catch(() => null);
    if (!r?.ok) continue;
    const inline = await asDataUrl(await r.blob());
    text = text.replace(new RegExp(`(["'])${ref}\\1`, 'g'), (_, q: string) => `${q}${inline}${q}`);
  }
  return new Blob([text], { type: 'image/svg+xml' });
}

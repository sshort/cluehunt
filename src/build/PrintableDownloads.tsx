import { useState } from 'react';
import { printableAssetUrl, printableDownloadName } from '../shared/printableCatalog';
import type { PrintableFile } from '../shared/types';
import { zipFiles } from '../shared/zip';

const SPARE = 'Spare team files';

export function PrintableDownloads({ files, slug }: { files: PrintableFile[]; slug: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = files.filter((file) => selected.includes(file.path));
  const allPaths = [...new Set(files.map((file) => file.path))];
  const hasCarolFiles = files.some((file) => file.path.startsWith('/printables/christmas-carol/'));
  const hasPresentFiles = files.some((file) => file.path.startsWith('/printables/christmas-present/'));
  const shared = files.filter((file) => !file.teamPack && !file.spareFor);
  const spare = files.filter((file) => file.spareFor);
  const packs = new Map<string, PrintableFile[]>();
  for (const file of files) if (file.teamPack) packs.set(file.teamPack, [...(packs.get(file.teamPack) ?? []), file]);
  const sections = [
    ...(packs.size || spare.length ? [{ name: 'Shared files', items: shared }, ...[...packs].map(([name, items]) => ({ name, items }))] : [{ name: 'Files', items: files }]),
    ...(spare.length ? [{ name: SPARE, items: spare }] : []),
  ].filter((s) => s.items.length);
  const toggle = (path: string) => setSelected((before) => before.includes(path) ? before.filter((p) => p !== path) : [...before, path]);

  const downloadZip = async (items: PrintableFile[], name = `${slug}-printables.zip`) => {
    if (!items.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const entries = await Promise.all(items.map(async (file) => {
        const response = await fetch(printableAssetUrl(file.path));
        if (!response.ok) throw new Error(`Could not fetch ${file.label}.`);
        return { name: printableDownloadName(file), data: new Uint8Array(await response.arrayBuffer()) };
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

  const renderFile = (file: PrintableFile) => {
    const checked = selected.includes(file.path);
    const format = file.path.toLowerCase().endsWith('.pdf') ? 'PDF' : 'SVG';
    const assetUrl = printableAssetUrl(file.path);
    return <article key={file.path} className={`printable-file${checked ? ' selected' : ''}`}>
      <label className="row" style={{ alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={checked} onChange={() => toggle(file.path)} style={{ marginTop: 2 }} />
        <b style={{ fontSize: 13, lineHeight: 1.3 }}>{file.label}</b>
      </label>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
        <a className="printable-thumb" href={assetUrl} target="_blank" rel="noreferrer" aria-label={`Preview ${file.label}`}>
          {format === 'SVG' ? <img src={assetUrl} alt="" loading="lazy" /> : <span className="small">PDF</span>}
        </a>
        <div className="col" style={{ gap: 6, minWidth: 0 }}>
          <span className="small muted" style={{ lineHeight: 1.35 }}>{file.description || `Open the ${format} to inspect it at full size.`}</span>
          <div className="row wrap" style={{ gap: 9, fontSize: 12 }}>
            <a href={assetUrl} target="_blank" rel="noreferrer">Full preview</a>
            <a href={assetUrl} download={printableDownloadName(file)}>Download {format}</a>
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
        <section className="col" style={{ gap: 8 }} aria-label="Recommended Cricut materials">
          <h3 style={{ fontSize: 14 }}>Recommended materials</h3>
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
        </section>
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        <button type="button" className="mini" onClick={() => setSelected(allPaths)} disabled={chosen.length === files.length}>Select all</button>
        <button type="button" className="mini" onClick={() => setSelected([])} disabled={!chosen.length}>Clear</button>
        <button type="button" className="primary-sm" onClick={() => void downloadZip(chosen)} disabled={!chosen.length || busy}>
          {busy ? 'Preparing ZIP…' : `Download selected (${chosen.length})`}
        </button>
      </div>
      {error && <span className="small err" role="alert">{error}</span>}
      <div className="printable-list col" style={{ gap: 22 }}>
        {sections.map(({ name, items }) => {
          const pack = name !== 'Shared files' && packs.has(name);
          const zipItems = pack ? [...shared, ...items] : items;
          const groups = new Map<string, PrintableFile[]>();
          for (const file of items) groups.set(file.group || 'Files', [...(groups.get(file.group || 'Files') ?? []), file]);
          return <section key={name} className="col" style={{ gap: 10 }} aria-label={name}>
            <div className="row wrap" style={{ gap: 8 }}>
              <h3 style={{ fontSize: 16, fontWeight: 650, marginRight: 'auto' }}>{name}</h3>
              {pack && <>
                <button type="button" className="mini" onClick={() => setSelected((before) => [...new Set([...before, ...zipItems.map((file) => file.path)])])}>Select pack</button>
                <button type="button" className="mini" disabled={busy} onClick={() => void downloadZip(zipItems, `${slug}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pack.zip`)}>Download pack ({zipItems.length})</button>
              </>}
            </div>
            {pack && <span className="small muted">Includes the shared files above.</span>}
            {name === SPARE && <span className="small muted">Made for teams this hunt doesn’t have ({[...new Set(items.map((f) => f.spareFor))].join(', ')}). Use them for an extra table, or give them to one of your teams on Builder → Teams.</span>}
            {[...groups].map(([group, groupFiles]) => <div key={group} className="col" style={{ gap: 8 }}>
              {(packs.size > 0 || spare.length > 0) && <h4 style={{ fontSize: 13, fontWeight: 700 }}>{group}</h4>}
              <div className="printable-grid">{groupFiles.map(renderFile)}</div>
            </div>)}
          </section>;
        })}
      </div>
    </section>
  );
}

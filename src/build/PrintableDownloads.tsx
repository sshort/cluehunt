import { useState } from 'react';
import type { PrintableFile } from '../shared/types';
import { zipFiles } from '../shared/zip';

export function PrintableDownloads({ files, slug }: { files: PrintableFile[]; slug: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = files.filter((file) => selected.includes(file.path));
  const allPaths = [...new Set(files.map((file) => file.path))];
  const groups = new Map<string, PrintableFile[]>();
  for (const file of files) groups.set(file.group || 'Files', [...(groups.get(file.group || 'Files') ?? []), file]);
  const toggle = (path: string) => setSelected((before) => before.includes(path) ? before.filter((p) => p !== path) : [...before, path]);

  const downloadZip = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const entries = await Promise.all(chosen.map(async (file) => {
        const response = await fetch(file.path);
        if (!response.ok) throw new Error(`Could not fetch ${file.label}.`);
        return { name: file.path.split('/').at(-1)!, data: new Uint8Array(await response.arrayBuffer()) };
      }));
      const url = URL.createObjectURL(new Blob([zipFiles(entries)], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slug}-printables.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the ZIP download.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card col" style={{ gap: 12 }} aria-label="Downloadable files">
      <div className="col" style={{ gap: 3 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Downloadable files</h2>
        <span className="small muted">Open a full preview or select several files to download in one ZIP.</span>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <button type="button" className="mini" onClick={() => setSelected(allPaths)} disabled={chosen.length === files.length}>Select all</button>
        <button type="button" className="mini" onClick={() => setSelected([])} disabled={!chosen.length}>Clear</button>
        <button type="button" className="primary-sm" onClick={downloadZip} disabled={!chosen.length || busy}>
          {busy ? 'Preparing ZIP…' : `Download selected (${chosen.length})`}
        </button>
      </div>
      {error && <span className="small err" role="alert">{error}</span>}
      <div className="printable-list col">
        {[...groups].map(([group, items]) => (
          <div key={group} className="col" style={{ gap: 8 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700 }}>{group}</h3>
            <div className="printable-grid">
              {items.map((file) => {
                const checked = selected.includes(file.path);
                const format = file.path.toLowerCase().endsWith('.pdf') ? 'PDF' : 'SVG';
                return (
                  <article key={file.path} className={`printable-file${checked ? ' selected' : ''}`}>
                    <label className="row" style={{ alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input type="checkbox" checked={checked} onChange={() => toggle(file.path)} style={{ marginTop: 2 }} />
                      <b style={{ fontSize: 13, lineHeight: 1.3 }}>{file.label}</b>
                    </label>
                    <div className="row" style={{ alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
                      <a className="printable-thumb" href={file.path} target="_blank" rel="noreferrer" aria-label={`Preview ${file.label}`}>
                        {format === 'SVG' ? <img src={file.path} alt="" loading="lazy" /> : <span className="small">PDF</span>}
                      </a>
                      <div className="col" style={{ gap: 6, minWidth: 0 }}>
                        <span className="small muted" style={{ lineHeight: 1.35 }}>{file.description || `Open the ${format} to inspect it at full size.`}</span>
                        <div className="row wrap" style={{ gap: 9, fontSize: 12 }}>
                          <a href={file.path} target="_blank" rel="noreferrer">Full preview</a>
                          <a href={file.path} download={file.path.split('/').at(-1)}>Download {format}</a>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// Builder import / export: hunt file (JSON) in and out, plus a stops CSV.
// Importing replaces the draft only; live play changes when you publish.
import { useRef, useState } from 'react';
import { downloadText, tagUrl } from '../components/Qr';
import { challengeName } from '../shared/challenges';
import { exportPackage, parseHuntFile, stopsCsv, type ImportResult } from '../shared/io';
import { saveDraft, update, useDB, useOpenGame } from '../shared/store';

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hunt';
}

export function useHuntFiles() {
  const db = useDB();
  const game = useOpenGame();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ImportResult | null>(null);

  const [exporting, setExporting] = useState(false);
  /** The whole game as one file, pictures included. `withSetup` false: the hunt alone. */
  const exportJson = async (withSetup = true) => {
    if (exporting) return;
    setExporting(true);
    try {
      const pkg = withSetup ? { hunt: db.draft, setup: db.setup, kit: db.kit, teams: db.teams.filter((t) => t.session === 'live'), scheduled: db.scheduled } : { hunt: db.draft };
      downloadText(`${slug(db.draft.title)}.hunt.json`, await exportPackage(pkg, fetchAsDataUrl), 'application/json');
    } finally {
      setExporting(false);
    }
  };
  const exportCsv = () => downloadText(`${slug(db.draft.title)}-stops.csv`, stopsCsv(db.draft, (code) => tagUrl(game.slug, code)), 'text/csv');
  const pick = () => input.current?.click();
  const read = async (f?: File) => {
    if (!f) return;
    setPending(parseHuntFile(await f.text(), db.draft));
    if (input.current) input.current.value = '';
  };

  const ui = (
    <>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => read(e.target.files?.[0])} />
      {pending && <ImportDialog result={pending} onClose={() => setPending(null)} />}
    </>
  );
  return { exportJson, exportCsv, pick, ui, exporting };
}

/** An uploaded picture, as a data URL to carry inside a hunt file. */
async function fetchAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function ImportDialog({ result, onClose }: { result: ImportResult; onClose: () => void }) {
  const db = useDB();
  const [withSetup, setWithSetup] = useState(true);
  const apply = () => {
    if (!result.ok) return;
    saveDraft(result.hunt);
    if (withSetup && (result.setup || result.kit)) {
      update((d) => {
        if (result.setup) d.setup = result.setup;
        if (result.kit) d.kit = result.kit;
      });
    }
    onClose();
  };
  const challenges = result.ok ? result.hunt.stops.filter((s) => s.challenge) : [];

  return (
    <div role="dialog" aria-modal="true" aria-label="Import a hunt" onKeyDown={(e) => e.key === 'Escape' && onClose()} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(31,42,36,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div className="card r16" style={{ width: 'min(560px, 100%)', maxHeight: '90vh', overflow: 'auto', gap: 12 }}>
        <h2 className="display" style={{ fontSize: 22 }}>Import a hunt</h2>
        {!result.ok ? (
          <>
            <div className="err" style={{ fontSize: 14 }}>{result.error}</div>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="primary-sm" autoFocus onClick={onClose}>OK</button></div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 14, lineHeight: 1.5 }}>
              <b>{result.hunt.title}</b> · {result.hunt.venue} · {result.hunt.stops.length} stops
              {challenges.length > 0 && <> · {challenges.length} with a challenge ({[...new Set(challenges.map((s) => challengeName(s.challenge!.kind)))].join(', ')})</>}
            </p>
            <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.6, maxHeight: 180, overflow: 'auto' }}>
              {result.hunt.stops.map((s) => <li key={s.id}>{s.name} <span className="muted">· {s.type} · {s.code}{s.challenge ? ` · ${challengeName(s.challenge.kind)}` : ''}</span></li>)}
            </ol>
            {result.warnings.length > 0 && (
              <div className="note" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', flexDirection: 'column', gap: 2 }}>
                <b>Check these</b>
                {result.warnings.slice(0, 8).map((w, i) => <span key={i}>{w}</span>)}
                {result.warnings.length > 8 && <span>…and {result.warnings.length - 8} more</span>}
              </div>
            )}
            {(result.setup || result.kit) && (
              <label className="row" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={withSetup} onChange={(e) => setWithSetup(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
                Also replace the setup plan ({result.setup?.length ?? 0} items) and kit list ({result.kit?.length ?? 0})
              </label>
            )}
            {!!result.teams?.length && <span className="small muted">The file’s {result.teams.length} team{result.teams.length === 1 ? '' : 's'} and announcements aren’t imported into an existing game; start a new game from the file to bring them in.</span>}
            <span className="small muted" style={{ lineHeight: 1.45 }}>This replaces the draft ({db.draft.stops.length} stops). Live play keeps running on the published version until you press Publish. Export first if you want a backup.</span>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="ghost" onClick={onClose}>Cancel</button>
              <button className="primary-sm" autoFocus onClick={apply}>Replace draft</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

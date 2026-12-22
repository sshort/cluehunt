// Print → Tags: pick checkpoints, then print their QR cards or write their NFC tags one at a time.
// What was made, and with which code, is kept on the setup items, so everyone running the game sees it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadText, Qr, qrSvg, tagUrl } from '../components/Qr';
import { stopLabel } from '../shared/engine';
import { tagCardsHtml, type PrintOptions } from '../shared/print';
import { slugify } from '../shared/slug';
import { getDB, update } from '../shared/store';
import { canTag, madeTag, markTags, needsTag, TAG_ARRIVALS, tagArrivals, tagKinds, titleLetter, unpublishedCodes, type TagKind } from '../shared/tags';
import type { Hunt, SetupItem, Stop } from '../shared/types';
import { zipFiles } from '../shared/zip';
import { CheckpointPicker } from './CheckpointPicker';

const COLORS = [['Ink', '#1F2A24'], ['Sage', '#2F6B4F'], ['Brass', '#B5832A']] as const;
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const names = (stops: Stop[]) => stops.map((s) => s.name).join(', ');
const cards = (n: number) => `${n} card${n === 1 ? '' : 's'}`;

export function TagsForm({ hunt, live, setup, slug, options, onOptions }: {
  hunt: Hunt;
  live?: Hunt; // the published hunt, which is what a scan opens
  setup: SetupItem[];
  slug: string;
  options: PrintOptions;
  onOptions: (o: Partial<PrintOptions>) => void;
}) {
  const kinds = tagKinds(hunt);
  const [asked, setKind] = useState<TagKind>('qr');
  const kind = kinds.includes(asked) ? asked : kinds[0];
  const [picks, setPicks] = useState<Record<TagKind, string[]>>(() => ({
    qr: hunt.stops.filter((s) => needsTag(hunt, s, 'qr')).map((s) => s.id),
    nfc: hunt.stops.filter((s) => needsTag(hunt, s, 'nfc')).map((s) => s.id),
  }));
  if (!kind) return <p className="muted">This hunt doesn’t use QR codes or NFC tags, so players type each code. Turn either on in Settings → Features.</p>;

  const verb = kind === 'qr' ? 'Printed' : 'Written';
  const rows = hunt.stops.filter((s) => canTag(hunt, s, kind)).map((stop) => {
    const made = madeTag(setup, slug, stop, kind);
    return {
      stop,
      kinds: [...tagArrivals(stop), ...(!made || made.old ? ['todo'] : [])],
      note: made && (made.old
        ? <span className="err" style={{ fontWeight: 600 }}> · Code changed since {verb.toLowerCase()}: {kind === 'qr' ? 'print' : 'write'} it again</span>
        : <span className="ok"> · {verb} {day(made.at)}</span>),
    };
  });
  const chosen = rows.filter((r) => picks[kind].includes(r.stop.id)).map((r) => r.stop);
  const pending = unpublishedCodes(chosen, live);
  const mark = (stops: Stop[], at: number | undefined) => update((d) => markTags(d.setup, slug, stops, kind, at));
  // A checkpoint added since the last publish has no setup item yet, so there's nowhere to record its tag.
  const markable = chosen.every((s) => getDB().setup.some((i) => i.stopId === s.id));

  return (
    <div className="col" style={{ gap: 14 }}>
      {kinds.length > 1 && (
        <div className="row wrap" role="group" aria-label="What to make" style={{ gap: 8, marginTop: 14 }}>
          {([['qr', 'Print QR cards'], ['nfc', 'Write NFC tags']] as const).map(([k, label]) => (
            <button key={k} type="button" className={`chip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} style={{ fontSize: 14, padding: '8px 14px' }}>{label}</button>
          ))}
        </div>
      )}
      {pending.length > 0 && (
        <div className="note" role="status" style={{ background: '#FBF5E8', color: 'var(--brass-text)' }}>
          <span>{live ? <><b>Not published yet:</b> {names(pending)}. {pending.length === 1 ? 'Its code is' : 'Their codes are'} new or changed</> : <><b>This game isn’t published yet</b></>}, so scanning won’t work until you publish. Publish first if you can.</span>
        </div>
      )}
      <div className="split" style={{ alignItems: 'flex-start' }}>
        <div className="side col" style={{ gap: 14, flex: '0 1 380px' }}>
          <CheckpointPicker key={kind} hunt={hunt} rows={rows} kinds={[...TAG_ARRIVALS, { kind: 'todo', label: 'Still to do', filterOnly: true }]} picked={picks[kind]} onPick={(ids) => setPicks((p) => ({ ...p, [kind]: ids }))} />
        </div>
        {kind === 'qr'
          ? <QrCards hunt={hunt} stops={chosen} slug={slug} options={options} onOptions={onOptions} onMade={markable ? () => mark(chosen, Date.now()) : undefined} />
          : <NfcWriter hunt={hunt} stops={chosen} slug={slug} setup={setup} onMark={(stop, on) => mark([stop], on ? Date.now() : undefined)} />}
      </div>
    </div>
  );
}

function QrCards({ hunt, stops, slug, options: o, onOptions, onMade }: { hunt: Hunt; stops: Stop[]; slug: string; options: PrintOptions; onOptions: (o: Partial<PrintOptions>) => void; onMade?: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const color = COLORS.some(([, c]) => c === o.tagColor) ? o.tagColor! : COLORS[0][1];
  const letter = o.tagLetter ?? titleLetter(hunt.title);
  const html = useMemo(() => tagCardsHtml(hunt, stops, { paper: o.paper, url: (c) => tagUrl(slug, c), qr: (t) => qrSvg(t, color, letter, 300) }), [hunt, stops.map((s) => s.id).join(), o.paper, slug, color, letter]);
  // Which cards the "did they print?" question is about: gone once the ticks change.
  const key = stops.map((s) => `${s.id}:${s.code}`).join();
  const [printed, setPrinted] = useState('');
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
    setPrinted(key);
  };
  const download = () => {
    const files = stops.map((s) => ({ name: `${stopLabel(hunt, hunt.stops.indexOf(s))}-${slugify(s.name)}-${s.code.replace(/[^A-Za-z0-9-]/g, '')}.svg`.replace('★', 'finale'), text: cardSvg(s.code, tagUrl(slug, s.code), color, letter) }));
    if (files.length === 1) return downloadText(files[0].name, files[0].text);
    const url = URL.createObjectURL(new Blob([zipFiles(files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) })))], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-qr-cards.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <section className="main col" style={{ gap: 14 }} aria-label="QR cards">
      <div className="card row wrap" style={{ gap: '12px 20px', alignItems: 'center', flexDirection: 'row' }}>
        <span className="row" role="group" aria-label="QR code colour" style={{ gap: 6 }}>
          {COLORS.map(([name, c]) => (
            <button key={c} type="button" aria-label={name} title={name} aria-pressed={color === c} onClick={() => onOptions({ tagColor: c })} style={{ width: 28, height: 28, borderRadius: 14, background: c, border: color === c ? '2px solid var(--ink)' : '1px solid var(--border)', outline: color === c ? '2px solid #fff' : 'none', outlineOffset: -4 }} />
          ))}
        </span>
        <label className="row small" style={{ gap: 8 }}>Letter in the middle
          <input className="fld sm" value={letter} maxLength={1} placeholder="None" style={{ width: 64, textAlign: 'center' }} onFocus={(e) => e.target.select()} onChange={(e) => onOptions({ tagLetter: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
        </label>
        <span className="row small" style={{ gap: 12 }}>
          {(['A4', 'Letter'] as const).map((p) => <label key={p} className="row" style={{ gap: 6 }}><input type="radio" name="tag-paper" checked={o.paper === p} onChange={() => onOptions({ paper: p })} />{p}</label>)}
        </span>
      </div>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <button type="button" className="primary-sm" style={{ height: 44 }} disabled={!stops.length} onClick={print}>Print {cards(stops.length)}</button>
        <button type="button" className="ghost" disabled={!stops.length} onClick={download}>{stops.length === 1 ? 'Download the card' : 'Download as separate files'}</button>
        {onMade && printed === key && stops.length > 0 && (
          <span className="row small" role="status" style={{ gap: 8 }}>Did they print?
            <button type="button" className="mini" onClick={() => { onMade(); setPrinted(''); }}>Yes, mark {cards(stops.length)} printed</button>
          </span>
        )}
      </div>
      <div className="card flush" style={{ overflow: 'hidden' }}>
        <iframe ref={frame} title="QR card preview" srcDoc={html} style={{ width: '100%', height: 'min(75vh, 1000px)', border: 0, display: 'block', background: '#E8E4DA' }} />
      </div>
      <span className="small muted" style={{ lineHeight: 1.45 }}>Print at 100% scale. The checkpoint’s name sits outside the cut line, so players don’t see it. Test one card with a phone before cutting them all.</span>
    </section>
  );
}

/** One card on its own, 4 cm QR with its code under it, for a design or label app. */
function cardSvg(code: string, url: string, color: string, letter: string) {
  const qr = qrSvg(url, color, letter, 151); // ~4 cm at 96 dpi
  const text = code.replace(/[&<>"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="220" viewBox="0 0 200 220"><rect width="200" height="220" fill="#fff"/><g transform="translate(24 16)">${qr.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g><text x="100" y="196" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" font-weight="600" letter-spacing="1.5" fill="#1F2A24">${text}</text></svg>`;
}

/** Tags one at a time. Moving on is always a tap, so the tag still at the phone never gets the next checkpoint's link. */
function NfcWriter({ hunt, stops, slug, setup, onMark }: { hunt: Hunt; stops: Stop[]; slug: string; setup: SetupItem[]; onMark: (stop: Stop, on: boolean) => void }) {
  const [at, setAt] = useState('');
  const [state, setState] = useState<{ id: string; text: string; bad?: boolean; busy?: boolean }>({ id: '', text: '' });
  const [copied, setCopied] = useState('');
  const writing = useRef<AbortController | null>(null);
  const stop = stops.find((s) => s.id === at) ?? stops[0];
  // Leaving a checkpoint (or the page) stops waiting for its tag.
  useEffect(() => () => writing.current?.abort(), [stop?.id, stop?.code]);
  if (!stop) return <section className="main card" aria-label="NFC tags"><span className="muted">Tick the checkpoints whose tags you want to write.</span></section>;

  const i = stops.indexOf(stop);
  const url = tagUrl(slug, stop.code);
  const made = madeTag(setup, slug, stop, 'nfc');
  const done = !!made && !made.old;
  const left = stops.filter((s) => { const m = madeTag(setup, slug, s, 'nfc'); return !m || m.old; }).length;
  const now = state.id === stop.id ? state : undefined;
  const canWrite = 'NDEFReader' in window;
  const go = (d: number) => setAt(stops[i + d].id);
  const write = async () => {
    const ctl = new AbortController();
    writing.current?.abort();
    writing.current = ctl;
    setState({ id: stop.id, text: 'Hold the tag against the back of the phone…', busy: true });
    try {
      // @ts-expect-error Web NFC is Android Chrome only
      await new window.NDEFReader().write({ records: [{ recordType: 'url', data: url }] }, { signal: ctl.signal });
      onMark(stop, true);
      setState({ id: stop.id, text: 'Written. Take the tag away and label it, then go on to the next one.' });
    } catch (e) {
      if (ctl.signal.aborted) setState((s) => (s.id === stop.id ? { id: '', text: '' } : s));
      else setState({ id: stop.id, text: `Not written: ${e instanceof Error ? e.message : 'the phone couldn’t write to that tag.'}`, bad: true });
    }
  };
  return (
    <section className="main card col" style={{ gap: 14 }} aria-label="NFC tags">
      <div className="spread wrap">
        <span className="small muted">Tag {i + 1} of {stops.length}{` · ${left ? `${left} still to write` : 'all written'}`}</span>
        {made && <span className={`small ${made.old ? 'err' : 'ok'}`} style={{ fontWeight: 600 }}>{made.old ? 'Code changed: write it again' : `Written ${day(made.at)}`}</span>}
      </div>
      <h2 className="display" style={{ fontSize: 24 }}>{stopLabel(hunt, hunt.stops.indexOf(stop))} · {stop.name}</h2>
      <span className="small" style={{ overflowWrap: 'anywhere' }}><b style={{ letterSpacing: '.06em' }}>{stop.code}</b> · {url}</span>
      {canWrite ? (
        <div className="row wrap" style={{ gap: 10 }}>
          {now?.busy
            ? <button type="button" className="ghost" style={{ height: 48 }} onClick={() => writing.current?.abort()}>Cancel</button>
            : <button type="button" className="primary-sm" style={{ height: 48 }} onClick={() => void write()}>{done ? 'Write it again' : 'Write this tag'}</button>}
        </div>
      ) : (
        <div className="row wrap" style={{ gap: 14, alignItems: 'center' }}>
          <Qr text={url} color="#1F2A24" size={140} label={`The link for ${stop.name}’s tag`} />
          <span className="small muted" style={{ flex: '1 1 220px', lineHeight: 1.5 }}>This browser can’t write tags: only Chrome on an Android phone can. Or use a free app such as NFC Tools: copy the link (or scan this code to get it on your phone), then Write → Add a record → URL.</span>
        </div>
      )}
      {now?.text && <span className={`small ${now.bad ? 'err' : ''}`} role="status" style={{ fontWeight: 600 }}>{now.text}</span>}
      <div className="row wrap" style={{ gap: 8 }}>
        <button type="button" className="mini" onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopied(stop.id))}>{copied === stop.id ? 'Copied' : 'Copy link'}</button>
        <a className="mini" href={url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Test link</a>
        {setup.some((x) => x.stopId === stop.id) && <button type="button" className="mini" onClick={() => onMark(stop, !done)}>{done ? 'Mark as not written' : 'Mark as written'}</button>}
      </div>
      <div className="row" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
        <button type="button" className="ghost" disabled={i === 0} onClick={() => go(-1)}>← Previous</button>
        <button type="button" className={done ? 'primary-sm' : 'ghost'} disabled={i === stops.length - 1} onClick={() => go(1)}>{done ? 'Next tag →' : 'Skip →'}</button>
      </div>
      <span className="small muted" style={{ lineHeight: 1.45 }}>Use NTAG213 tags, or on-metal ones for metal surfaces.</span>
    </section>
  );
}

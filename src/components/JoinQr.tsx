import { useEffect, useRef, useState } from 'react';
import { downloadDataUrl, downloadText, joinUrl, printQrCard, Qr, qrPngDataUrl, qrSvg } from './Qr';

type ShareFn = (data: { title: string; text: string; url: string }) => Promise<void>;

/** Copy, share, print and download actions for a game's join link. */
export function JoinQrActions({ slug, title, color = '#2F6B4F', starterKey }: { slug: string; title: string; color?: string; starterKey?: string }) {
  const url = joinUrl(slug, starterKey);
  const [note, setNote] = useState('');
  const share = (navigator as unknown as { share?: ShareFn }).share;
  const canShare = typeof share === 'function';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setNote('Link copied.');
    } catch {
      setNote('Could not copy. Select the link above instead.');
    }
  };
  const doShare = async () => {
    if (!share) return;
    try {
      await share({ title: `${title} — join the hunt`, text: `Join ${title}`, url });
    } catch {
      // The player dismissed the share sheet; nothing to report.
    }
  };
  const png = async () => {
    try {
      downloadDataUrl(`${slug}-join-qr.png`, await qrPngDataUrl(url, color));
    } catch {
      setNote('Could not make the PNG. Try the SVG instead.');
    }
  };
  const print = () => {
    if (!printQrCard({ title, url, color })) setNote('Allow pop-ups to print the join card.');
  };
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="ghost" onClick={() => void copy()}>Copy link</button>
        {canShare && <button className="ghost" onClick={() => void doShare()}>Share…</button>}
        <button className="ghost" onClick={print}>Print card</button>
        <button className="ghost" onClick={() => void png()}>Download PNG</button>
        <button className="ghost" onClick={() => downloadText(`${slug}-join-qr.svg`, qrSvg(url, color, '', 480))}>Download SVG</button>
      </div>
      {note && <span className="small muted">{note}</span>}
    </div>
  );
}

/** The join QR on the door: show it, or print/share it. */
export function JoinQrDialog({ slug, title, onClose, starterKey }: { slug: string; title: string; onClose: () => void; starterKey?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const url = joinUrl(slug, starterKey);
  return (
    <dialog ref={ref} className="install-dialog" style={{ width: 'min(520px, calc(100vw - 32px))', maxWidth: 'none' }} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 14 }}>
        <div className="col" style={{ gap: 2 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Players join here</h2>
          <span className="small muted">Show this QR at the door, or print it for invitations and team cards.</span>
        </div>
        <div className="row wrap" style={{ gap: 16, alignItems: 'center' }}>
          <Qr text={url} size={168} label={`QR code for ${title} join link`} />
          <div className="col" style={{ gap: 6, minWidth: 220, flex: 1 }}>
            <b style={{ fontSize: 15 }}>{title}</b>
            <a href={url} target="_blank" rel="noreferrer" className="small" style={{ overflowWrap: 'anywhere' }}>{url}</a>
            <span className="small muted">{starterKey ? <>Scanning it fills in the starter key <b style={{ color: 'var(--ink)', letterSpacing: '.08em' }}>{starterKey.toUpperCase()}</b>: guests only add their name (and a team code, for a team).</> : 'Guests enter their name and team code after scanning.'}</span>
          </div>
        </div>
        <JoinQrActions slug={slug} title={title} starterKey={starterKey} />
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="primary-sm" onClick={() => ref.current?.close()}>Done</button>
        </div>
      </div>
    </dialog>
  );
}

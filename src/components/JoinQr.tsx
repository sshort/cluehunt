import { useEffect, useRef, useState } from 'react';
import { downloadDataUrl, downloadText, joinUrl, printQrCard, Qr, qrPngDataUrl, qrSvg } from './Qr';

type ShareFn = (data: { title: string; text: string; url: string }) => Promise<void>;

/** Copy, share, print and download actions for a game's join link. */
export function JoinQrActions({ slug, title, color = '#2F6B4F', starterKey, team }: { slug: string; title: string; color?: string; starterKey?: string; team?: JoinQrTeam }) {
  const url = joinUrl(slug, starterKey, team?.code);
  const fileName = `${slug}${team ? `-${team.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : ''}-join-qr`;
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
      await share({ title: `${title} — join the hunt`, text: team ? `Join ${team.label} in ${title}` : `Join ${title}`, url });
    } catch {
      // The player dismissed the share sheet; nothing to report.
    }
  };
  const png = async () => {
    try {
      downloadDataUrl(`${fileName}.png`, await qrPngDataUrl(url, color));
    } catch {
      setNote('Could not make the PNG. Try the SVG instead.');
    }
  };
  const print = () => {
    const card = team ? { lead: `Scan to join ${team.label}`, foot: `Or open the link and enter your name and team code ${team.code}.` } : {};
    if (!printQrCard({ title, url, color, ...card })) setNote('Allow pop-ups to print the join card.');
  };
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="ghost" onClick={() => void copy()}>Copy link</button>
        {canShare && <button className="ghost" onClick={() => void doShare()}>Share…</button>}
        <button className="ghost" onClick={print}>Print card</button>
        <button className="ghost" onClick={() => void png()}>Download PNG</button>
        <button className="ghost" onClick={() => downloadText(`${fileName}.svg`, qrSvg(url, color, '', 480))}>Download SVG</button>
      </div>
      {note && <span className="small muted">{note}</span>}
    </div>
  );
}

/** A team code the Join QR can carry: a live team's, or a printed code nobody has used yet. */
export interface JoinQrTeam {
  label: string;
  code: string;
  note?: string; // e.g. "not used yet"
}

/** The join QR on the door: show it, or print/share it. Pick a team to show a QR that joins that team. */
export function JoinQrDialog({ slug, title, onClose, starterKey, teams = [] }: { slug: string; title: string; onClose: () => void; starterKey?: string; teams?: JoinQrTeam[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [picked, pick] = useState('');
  const team = teams.find((t) => t.code === picked);
  const url = joinUrl(slug, starterKey, team?.code);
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
            <b style={{ fontSize: 15 }}>{title}{team && <> · {team.label}</>}</b>
            <a href={url} target="_blank" rel="noreferrer" className="small" style={{ overflowWrap: 'anywhere' }}>{url}</a>
            <span className="small muted">{team
              ? <>Scanning it joins <b style={{ color: 'var(--ink)' }}>{team.label}</b> (code <b style={{ color: 'var(--ink)', letterSpacing: '.06em' }}>{team.code}</b>){starterKey ? ' with the starter key filled in' : ''}: guests only add their name.</>
              : starterKey ? <>Scanning it fills in the starter key <b style={{ color: 'var(--ink)', letterSpacing: '.08em' }}>{starterKey.toUpperCase()}</b>: guests only add their name (and a team code, for a team).</> : 'Guests enter their name and team code after scanning.'}</span>
          </div>
        </div>
        {teams.length > 0 && <div className="col" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Team codes: pick one to show a QR that joins that team</span>
          <div role="radiogroup" aria-label="Join QR for" className="col" style={{ gap: 4, maxHeight: 220, overflowY: 'auto' }}>
            {[{ label: 'Everyone', code: '', note: 'players type their own team code' }, ...teams].map((t) => (
              <label key={t.code || 'everyone'} className="row" style={{ gap: 10, padding: '6px 8px', borderRadius: 8, background: picked === t.code ? 'var(--tint)' : undefined, cursor: 'pointer' }}>
                <input type="radio" name="join-qr-team" checked={picked === t.code} onChange={() => pick(t.code)} />
                <span style={{ flex: 1 }}>{t.label}{t.note && <span className="small muted"> · {t.note}</span>}</span>
                {t.code && <code style={{ letterSpacing: '.06em', userSelect: 'all' }}>{t.code}</code>}
              </label>
            ))}
          </div>
        </div>}
        <JoinQrActions slug={slug} title={title} starterKey={starterKey} team={team} />
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="primary-sm" onClick={() => ref.current?.close()}>Done</button>
        </div>
      </div>
    </dialog>
  );
}

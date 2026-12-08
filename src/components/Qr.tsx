import QRCode from 'qrcode';
import { useMemo } from 'react';
import { joinPath, tagPath } from '../shared/slug';

/** Styled QR as an SVG string: rounded modules in a palette colour, optional monogram. */
export function qrSvg(text: string, color = '#2F6B4F', monogram = '', size = 240): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: monogram ? 'H' : 'M' });
  const n = qr.modules.size;
  const quiet = 2;
  const total = n + quiet * 2;
  const cell = size / total;
  const parts: string[] = [];
  const c = n / 2;
  const hole = monogram ? n * 0.22 : 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      if (hole && Math.abs(x + 0.5 - c) < hole / 2 + 0.5 && Math.abs(y + 0.5 - c) < hole / 2 + 0.5) continue;
      parts.push(`<rect x="${((x + quiet) * cell).toFixed(2)}" y="${((y + quiet) * cell).toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}" rx="${(cell * 0.3).toFixed(2)}"/>`);
    }
  }
  const mono = monogram
    ? `<circle cx="${size / 2}" cy="${size / 2}" r="${(hole * cell) / 2}" fill="#B5832A"/><text x="${size / 2}" y="${size / 2}" text-anchor="middle" dominant-baseline="central" font-family="Fraunces, Georgia, serif" font-weight="600" font-size="${(hole * cell) / 2.2}" fill="#fff">${monogram}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#fff"/><g fill="${color}">${parts.join('')}</g>${mono}</svg>`;
}

export function Qr({ text, color, monogram, size = 112, label }: { text: string; color?: string; monogram?: string; size?: number; label: string }) {
  const svg = useMemo(() => qrSvg(text, color, monogram, 240), [text, color, monogram]);
  return <div role="img" aria-label={label} style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', flex: 'none', border: '1px solid var(--border)' }} dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', `<svg style="width:100%;height:100%;display:block" `) }} />;
}

export function downloadText(filename: string, text: string, type = 'image/svg+xml') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDataUrl(filename: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
}

/** A square PNG of the join QR, for sharing in chat or dropping into a poster. */
export function qrPngDataUrl(text: string, color = '#2F6B4F', size = 1024): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: size,
    color: { dark: color, light: '#FFFFFF' },
  });
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A print-ready join card (QR, title and link). Returns false if the pop-up was blocked. */
export function printQrCard({ title, url, color = '#2F6B4F', lead = 'Scan to join the hunt on your phone', foot = 'Or open the link and enter your name and team code.' }: { title: string; url: string; color?: string; lead?: string; foot?: string }): boolean {
  const tab = window.open('', '_blank');
  if (!tab) return false;
  tab.document.write(`<!doctype html><meta charset="utf-8"><title>Join ${escapeHtml(title)}</title><style>
    @page { margin: 18mm; }
    body { font: 16px/1.45 Inter, system-ui, sans-serif; color: #1F2A24; margin: 0; padding: 24px; text-align: center; }
    .card { border: 2px solid ${color}; border-radius: 18px; padding: 32px; max-width: 620px; margin: 0 auto; }
    h1 { font-family: Fraunces, Georgia, serif; font-size: 30px; margin: 0 0 4px; }
    p { margin: 6px 0; }
    svg { width: 320px; height: 320px; max-width: 70vw; }
    code { font: 600 13px/1.4 ui-monospace, monospace; overflow-wrap: anywhere; }
    .hint { color: #56645B; font-size: 14px; }
  </style><div class="card"><h1>${escapeHtml(title)}</h1><p class="hint">${escapeHtml(lead)}</p>${qrSvg(url, color, '', 640)}<p><code>${escapeHtml(url)}</code></p><p class="hint">${escapeHtml(foot)}</p></div><script>window.onload=()=>{window.focus();window.print();}</script>`);
  tab.document.close();
  return true;
}

/** What a stop's QR code and NFC tag open: https://<domain>/g/<slug>/t/<CODE>. */
export function tagUrl(slug: string, code: string) {
  return `${location.origin}${tagPath(slug, code)}`;
}

/**
 * The game's join link, behind the QR at the door and on invitations and team cards.
 * With the hunt's starter key it fills the key in (?key=), so scanning it is all a guest needs.
 */
/** A game's join link: with the starter key filled in, and optionally a team's code (it joins that team). */
export function joinUrl(slug: string, starterKey?: string, teamCode?: string) {
  const key = (starterKey ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const params = [key.length === 4 ? `key=${key}` : '', teamCode ? `team=${encodeURIComponent(teamCode)}` : ''].filter(Boolean).join('&');
  return `${location.origin}${joinPath(slug)}${params ? `?${params}` : ''}`;
}

/** The key a game's join links should carry: its starter key, when that feature is on. */
export function doorKey(hunt: { starterKey: string; features?: { starterKey?: boolean } }): string | undefined {
  return hunt.features?.starterKey === false ? undefined : hunt.starterKey || undefined;
}

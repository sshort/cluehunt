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

/** What a stop's QR code and NFC tag open: https://<domain>/g/<slug>/t/<CODE>. */
export function tagUrl(slug: string, code: string) {
  return `${location.origin}${tagPath(slug, code)}`;
}

/** The game's join link, behind the QR on invitations and team cards. */
export function joinUrl(slug: string) {
  return `${location.origin}${joinPath(slug)}`;
}

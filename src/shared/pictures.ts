// Pictures a game uses (venue site plan, jigsaw pictures). They're shrunk on
// this device first. A server game's picture is uploaded and referred to by its
// /api/media/… URL; a game that lives only on this device keeps a data URL.
import { api } from './api';
import { openGame } from './store';

export interface Shrunk {
  type: 'image/jpeg' | 'image/png';
  base64: string;
  dataUrl: string;
  bytes: number;
}

/** Fit inside maxSide pixels and re-encode as JPEG. */
export async function shrinkPicture(file: Blob, maxSide = 1600, quality = 0.82): Promise<Shrunk> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return { type: 'image/jpeg', base64, dataUrl, bytes: Math.floor((base64.length * 3) / 4) };
}

const MAX_BYTES = 1_400_000; // under the server's 1.5 MB, with room to spare

/**
 * A drawing (SVG), as a sharp picture: drawn at up to 3200 px and kept as PNG (crisp lines), smaller
 * or as JPEG if that's too big. Never stored as SVG: one can carry scripts.
 */
export async function rasterizeSvg(file: Blob, longSide = 3200): Promise<Shrunk> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1000; const h = img.naturalHeight || 1000;
    for (const [side, type] of [[longSide, 'image/png'], [2400, 'image/png'], [2400, 'image/jpeg'], [1800, 'image/jpeg']] as const) {
      const scale = side / Math.max(w, h);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL(type, 0.9);
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const bytes = Math.floor((base64.length * 3) / 4);
      if (bytes <= MAX_BYTES || side === 1800) return { type, base64, dataUrl, bytes };
    }
    throw new Error('unreachable'); // the last size always returns
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Store a picture for the open game; returns the URL to put in the hunt.
 * Throws an Error with a message to show if it can't.
 */
/** Where an upload goes instead of the open game (the Workshop: your account). */
export type PictureUpload = (type: string, base64: string) => Promise<{ url: string }>;

export async function storePicture(file: Blob, maxSide = 1600, upload?: PictureUpload): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Pick a picture file (JPEG, PNG, WebP, HEIC or an SVG drawing).');
  let pic: Shrunk;
  try {
    pic = file.type === 'image/svg+xml' ? await rasterizeSvg(file) : await shrinkPicture(file, maxSide);
  } catch {
    throw new Error('This browser can’t read that picture. Try a JPEG or PNG.');
  }
  if (upload) return (await upload(pic.type, pic.base64)).url;
  const meta = openGame();
  if (!meta.cloud) return pic.dataUrl;
  if (meta.cloud.role !== 'owner' && meta.cloud.role !== 'editor') throw new Error('Only the game’s owner and editors can add pictures.');
  const r = await api.uploadMedia(meta.slug, pic.type, pic.base64);
  return r.url;
}

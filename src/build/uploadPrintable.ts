// A printable the organiser made elsewhere (a PDF, or a picture), added to the hunt's files.
// Print studio prints by building a web page, which can't hold a PDF's pages, so each page is
// drawn here as a picture (pdf.js, loaded only when a PDF is added) and kept with the size it
// prints at. The PDF itself is kept too, for Downloads. A game kept only on this device keeps
// data URLs; a server game uploads everything to its pictures.
import { api } from '../shared/api';
import { openGame } from '../shared/store';
import type { PrintPage, PrintableFile } from '../shared/types';

const PAGE_MAX_BYTES = 1_400_000; // a page picture: under the server's 1.5 MB picture limit
const PDF_MAX_BYTES = 5_000_000; // the server's PDF limit
const MM_PER_PT = 25.4 / 72;

interface Encoded { type: string; base64: string; dataUrl: string }

function encode(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality = 0.9): Encoded & { bytes: number } {
  const dataUrl = canvas.toDataURL(type, quality);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return { type, base64, dataUrl, bytes: Math.floor((base64.length * 3) / 4) };
}

/** A page as sharp a picture as fits: PNG at 300 dpi (crisp text), else JPEG, else JPEG at a lower resolution. */
async function pagePicture(draw: (canvas: HTMLCanvasElement, dpi: number) => Promise<void>): Promise<Encoded> {
  for (const [dpi, type] of [[300, 'image/png'], [300, 'image/jpeg'], [200, 'image/jpeg'], [150, 'image/jpeg']] as const) {
    const canvas = document.createElement('canvas');
    await draw(canvas, dpi);
    const out = encode(canvas, type);
    canvas.width = 0; canvas.height = 0;
    if (out.bytes <= PAGE_MAX_BYTES || dpi === 150) return out;
  }
  throw new Error('unreachable');
}

function white(canvas: HTMLCanvasElement, w: number, h: number) {
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return ctx;
}

async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Keep one file (a page picture or the PDF) with the open game: its address for the hunt. */
async function keep(e: Encoded): Promise<string> {
  const meta = openGame();
  if (!meta.cloud) return e.dataUrl;
  return (await api.uploadMedia(meta.slug, e.type, e.base64)).url;
}

/** The pages of a PDF, drawn, with their printed sizes. */
async function pdfPages(file: File, progress: (text: string) => void): Promise<{ pages: Encoded[]; sizes: { w: number; h: number }[] }> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    if (doc.numPages > 40) throw new Error(`That PDF has ${doc.numPages} pages; the most is 40.`);
    const pages: Encoded[] = [];
    const sizes: { w: number; h: number }[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      progress(`Drawing page ${n} of ${doc.numPages}…`);
      const page = await doc.getPage(n);
      const at1 = page.getViewport({ scale: 1 }); // in points
      sizes.push({ w: at1.width * MM_PER_PT, h: at1.height * MM_PER_PT });
      pages.push(await pagePicture(async (canvas, dpi) => {
        const viewport = page.getViewport({ scale: dpi / 72 });
        white(canvas, viewport.width, viewport.height);
        await page.render({ canvas, viewport, background: '#fff' }).promise;
      }));
      page.cleanup();
    }
    return { pages, sizes };
  } finally {
    await task.destroy();
  }
}

/** A picture's page: kept sharp (up to 300 dpi at the width asked), at `widthMm` wide. */
async function picturePage(file: File, widthMm: number): Promise<{ page: Encoded; size: { w: number; h: number } }> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = { w: widthMm, h: (widthMm * bitmap.height) / bitmap.width };
    const page = await pagePicture(async (canvas, dpi) => {
      const scale = Math.min(1, (widthMm / 25.4) * dpi / bitmap.width);
      white(canvas, bitmap.width * scale, bitmap.height * scale).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    });
    return { page, size };
  } finally {
    bitmap.close();
  }
}

/** A picture's width at 300 dpi, mm: a starting guess for the size field. */
export async function pictureWidthMm(file: File): Promise<number> {
  const bitmap = await createImageBitmap(file);
  const mm = Math.round((bitmap.width / 300) * 25.4);
  bitmap.close();
  return Math.max(20, Math.min(190, mm));
}

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/**
 * Store a PDF or picture for the open game and describe it as a printable. Throws an Error
 * with a message to show if it can't.
 */
export async function uploadPrintable(file: File, opts: { label: string; pack: 'player' | 'crew' | 'organiser'; perTeam: boolean; widthMm?: number }, progress: (text: string) => void = () => {}): Promise<PrintableFile> {
  const meta = openGame();
  if (meta.cloud && meta.cloud.role !== 'owner' && meta.cloud.role !== 'editor') throw new Error('Only the game’s owner and editors can add files.');
  let pageFiles: Encoded[];
  let sizes: { w: number; h: number }[];
  let original: Encoded | null = null;
  if (isPdf(file)) {
    if (file.size > PDF_MAX_BYTES) throw new Error(`That PDF is too big (${Math.round(file.size / 1000)} KB; the most is ${PDF_MAX_BYTES / 1000} KB).`);
    try {
      ({ pages: pageFiles, sizes } = await pdfPages(file, progress));
    } catch (e) {
      throw new Error(e instanceof Error && /pages; the most/.test(e.message) ? e.message : 'This browser couldn’t read that PDF.');
    }
    const base64 = await base64Of(file);
    original = { type: 'application/pdf', base64, dataUrl: `data:application/pdf;base64,${base64}` };
  } else if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
    try {
      const { page, size } = await picturePage(file, opts.widthMm ?? 100);
      pageFiles = [page];
      sizes = [size];
    } catch {
      throw new Error('This browser can’t read that picture. Try a PNG, JPEG or PDF.');
    }
  } else {
    throw new Error('Add a PDF, or a PNG or JPEG picture.');
  }
  const pages: PrintPage[] = [];
  for (let i = 0; i < pageFiles.length; i++) {
    progress(pageFiles.length > 1 ? `Saving page ${i + 1} of ${pageFiles.length}…` : 'Saving…');
    pages.push({ src: await keep(pageFiles[i]), w: Math.round(sizes[i].w * 10) / 10, h: Math.round(sizes[i].h * 10) / 10 });
  }
  // Downloads offers the PDF as it was; a picture downloads as its page.
  const path = original ? (meta.cloud ? await keep(original) : original.dataUrl) : pages[0].src;
  const stem = file.name.replace(/\.[^.]+$/, '').replace(/[^\w .()-]/g, '').slice(0, 90) || 'file';
  const ext = original ? 'pdf' : pageFiles[0].type === 'image/png' ? 'png' : 'jpg';
  return { label: opts.label.trim().slice(0, 80) || stem, path, fileName: `${stem}.${ext}`, checkpointId: '', teamPack: '', pages, pack: opts.pack, ...(opts.perTeam ? { perTeam: true } : {}) };
}

// Print one downloadable file straight from the page, at its real size: our SVGs give their width and
// height in mm, so the browser prints them 1:1 (as long as the print dialog's scale stays at 100%).
//
// The file goes on this page, shown only in print, with everything else hidden for the printout. Printing
// it from a hidden frame is simpler, but phones and tablets (and some computers) ignore the frame and
// print the page around it.
import type { PrintableFile } from '../shared/types';
import { printableAssetUrl } from '../shared/printableCatalog';
import { dataUrlBlob } from './PrintableDownloads';

const PRINT_ONLY = `@media screen{.print-only{display:none}}
@media print{@page{margin:10mm}html,body{margin:0!important;padding:0!important;background:#fff!important}body>*:not(.print-only){display:none!important}.print-only{display:block}}`;

let clear: (() => void) | undefined;

/** Print a file from this page (no pop-up to allow). Rejects if one of its pictures can't be loaded. */
export async function printFile(file: PrintableFile): Promise<void> {
  clear?.();
  const text = file.path.startsWith('data:') ? await dataUrlBlob(file.path).text() : '';
  const at = text.search(/<svg[\s>]/);
  const host = document.createElement('div');
  host.className = 'print-only';
  // Kept apart from the page: neither's styles nor ids reach the other.
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>svg,img{display:block;max-width:none}</style>${at >= 0 ? text.slice(at) : '<img alt="">'}`;
  if (at < 0) root.querySelector('img')!.src = printableAssetUrl(file.path);

  // Nothing prints until its pictures are in: a blank jigsaw wastes good card.
  const pictures = [...root.querySelectorAll('image, img')].map((x) => x.getAttribute('href') ?? x.getAttribute('xlink:href') ?? x.getAttribute('src')).filter((x): x is string => !!x);
  await Promise.all([...new Set(pictures)].map((src) => {
    const img = new Image();
    img.src = src;
    return img.decode();
  }));

  const style = document.createElement('style');
  style.textContent = PRINT_ONLY;
  const title = document.title;
  document.title = file.fileName ?? file.label; // what "Save as PDF" calls it
  document.head.append(style);
  document.body.append(host);
  // Some phones draw the printout after print() returns, or say they've finished before they have, so the
  // file stays (unseen) until the page is next used.
  const events = ['pointerdown', 'keydown'] as const;
  clear = () => {
    clear = undefined;
    for (const e of events) window.removeEventListener(e, clean, true);
    host.remove();
    style.remove();
    document.title = title;
  };
  const clean = () => clear?.();
  // One frame for the pictures to be laid out.
  await new Promise((done) => setTimeout(done, 100));
  window.print();
  for (const e of events) window.addEventListener(e, clean, true);
}

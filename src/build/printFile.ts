// Print one downloadable file straight from the page, at its real size: our SVGs give their width and
// height in mm, so the browser prints them 1:1 (as long as the print dialog's scale stays at 100%).
import type { PrintableFile } from '../shared/types';
import { dataUrlBlob } from './PrintableDownloads';

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Print a file in a hidden frame (no pop-up to allow). */
export async function printFile(file: PrintableFile): Promise<void> {
  const svg = file.path.startsWith('data:') ? await dataUrlBlob(file.path).text() : '';
  const body = svg.trimStart().startsWith('<svg') || svg.includes('<svg') ? svg : `<img src="${escapeHtml(file.path)}" alt="">`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  frame.srcdoc = `<!doctype html><title>${escapeHtml(file.fileName ?? file.label)}</title><style>@page{margin:10mm}html,body{margin:0}svg,img{display:block;max-width:none}</style>${body}`;
  await new Promise<void>((done) => {
    frame.onload = () => {
      const w = frame.contentWindow!;
      // Let embedded pictures decode first.
      setTimeout(() => {
        w.focus();
        w.print();
        setTimeout(() => { frame.remove(); done(); }, 1000);
      }, 300);
    };
    document.body.appendChild(frame);
  });
}

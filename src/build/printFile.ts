// Print one downloadable file straight from the page, at its real size: our SVGs give their width and
// height in mm, so the browser prints them 1:1 (as long as the print dialog's scale stays at 100%).
import type { PrintableFile } from '../shared/types';
import { printableAssetUrl } from '../shared/printableCatalog';
import { dataUrlBlob } from './PrintableDownloads';
import { loadPictures, printOnly } from './printPage';

/** Print a file (no pop-up to allow). Rejects if one of its pictures can't be loaded: a blank jigsaw wastes good card. */
export async function printFile(file: PrintableFile): Promise<void> {
  const text = file.path.startsWith('data:') ? await dataUrlBlob(file.path).text() : '';
  const at = text.search(/<svg[\s>]/);
  await printOnly(file.fileName ?? file.label, '@page{margin:10mm}', async (root) => {
    root.innerHTML = `<style>svg,img{display:block;max-width:none}</style>${at >= 0 ? text.slice(at) : '<img alt="">'}`;
    if (at < 0) root.querySelector('img')!.src = printableAssetUrl(file.path);
    await loadPictures(root);
  });
}

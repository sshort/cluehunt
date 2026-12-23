// Print something other than the page you're on: a puzzle's file, a sheet of stickers, a pack.
//
// It goes on this page, shown only in print, with everything else hidden for the printout. Printing a
// preview frame (iframe) is simpler, but phones and tablets (and some computers) ignore the frame and
// print the page around it. So nothing here should call print() on a frame.

const HIDE_REST = `@media screen{.print-only{display:none}}
@media print{html,body{margin:0!important;padding:0!important;background:#fff!important}body>*:not(.print-only){display:none!important}.print-only{display:block}}`;

let clear: (() => void) | undefined;

/** Print what `fill` puts in the root. `page`: its @page rules, which only count on the page itself. */
export async function printOnly(title: string, page: string, fill: (root: ShadowRoot) => Promise<void>): Promise<void> {
  clear?.();
  const host = document.createElement('div');
  host.className = 'print-only';
  // Kept apart from the page: neither's styles nor ids reach the other.
  const root = host.attachShadow({ mode: 'open' });
  await fill(root);

  const style = document.createElement('style');
  style.textContent = `${page}\n${HIDE_REST}`;
  const was = document.title;
  document.title = title; // what "Save as PDF" calls it
  document.head.append(style);
  document.body.append(host);
  // Some phones draw the printout after print() returns, or say they've finished before they have, so it
  // stays (unseen) until the page is next used.
  const events = ['pointerdown', 'keydown'] as const;
  const clean = () => clear?.();
  clear = () => {
    clear = undefined;
    for (const e of events) window.removeEventListener(e, clean, true);
    host.remove();
    style.remove();
    document.title = was;
  };
  // One moment for the pictures to be laid out.
  await new Promise((done) => setTimeout(done, 100));
  window.print();
  for (const e of events) window.addEventListener(e, clean, true);
}

const load = (src: string) => { const img = new Image(); img.src = src; return img.decode(); };

/** Load every picture in what's being printed. Rejects if one can't be. */
export const loadPictures = (root: ParentNode) => Promise.all([...new Set([...root.querySelectorAll('image, img')]
  .map((x) => x.getAttribute('href') ?? x.getAttribute('xlink:href') ?? x.getAttribute('src'))
  .filter((x): x is string => !!x))].map(load));

/** Print a whole document (print.ts makes them): the one its preview shows, with its own page size and margins. */
export function printDocument(html: string): Promise<void> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const css = [...doc.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
  const PAGE = /@page[^{]*\{[^}]*\}/g;
  return printOnly(doc.title, (css.match(PAGE) ?? []).join('\n'), async (root) => {
    const style = document.createElement('style');
    style.textContent = `:host{all:initial}\n${css.replace(PAGE, '')}`;
    // Its own <body>, so its styles for one still apply.
    root.append(style, document.importNode(doc.body, true));
    // The preview shows a picture that's missing (a team's logo, say): that doesn't stop the rest. Nor does a slow one.
    await Promise.race([loadPictures(root).catch(() => undefined), new Promise((done) => setTimeout(done, 8000))]);
  });
}

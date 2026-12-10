// The pictures a Sight checkpoint fingerprints. The model squeezes whatever it gets into a
// square, so a portrait camera frame or a wide photo comes out stretched, and a picture held
// at a slight angle or a landmark further away fills less of the frame than its reference.
// So the camera's view is fingerprinted as square middles at several sizes, and each
// reference also as square views (cropped, and padded whole) besides the photo as it is.
// Measured on the Christmas hunt's two pictures, shown smaller, tilted, turned and dimmer on
// a table: 35 of 36 views matched, against 10 with the whole stretched frame, and unrelated
// scenes stayed far below the threshold.
import { LIVE_CROPS, ZOOMS } from '../shared/sight';

const SIDE = 224; // the model's input size: draw no bigger

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** The middle `k` of a picture (as if zoomed in), keeping its shape. */
function middle(img: HTMLImageElement, k: number): HTMLCanvasElement {
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  const c = canvas(w, h);
  c.getContext('2d')!.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, c.width, c.height);
  return c;
}

/** Draw the square middle of a picture `w`×`h`, `k` of its shorter side, onto `out`. */
function squareInto(out: HTMLCanvasElement, src: CanvasImageSource, w: number, h: number, k: number) {
  const s = Math.min(w, h) * k;
  out.getContext('2d')!.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, out.width, out.height);
}

/** The whole picture in a square, with grey bars: nothing cut off, nothing stretched. */
function padded(img: HTMLImageElement): HTMLCanvasElement {
  const n = Math.max(img.naturalWidth, img.naturalHeight), k = Math.min(1, SIDE * 2 / n);
  const c = canvas(n * k, n * k), x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, (c.width - img.naturalWidth * k) / 2, (c.height - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  return c;
}

/** A reference photo's extra views, after the photo itself: its middles (ZOOMS), padded square, square middles. */
export function referenceViews(img: HTMLImageElement): HTMLCanvasElement[] {
  const squares = [1, 0.75].map((k) => {
    const c = canvas(SIDE * 2, SIDE * 2);
    squareInto(c, img, img.naturalWidth, img.naturalHeight, k);
    return c;
  });
  return [...ZOOMS.map((k) => middle(img, k)), padded(img), ...squares];
}

/** Square middles of the camera's frame (LIVE_CROPS), on canvases made once and redrawn each frame. */
export function cameraViews(): (v: HTMLVideoElement) => HTMLCanvasElement[] {
  const outs = LIVE_CROPS.map(() => canvas(SIDE, SIDE));
  return (v) => {
    LIVE_CROPS.forEach((k, i) => squareInto(outs[i], v, v.videoWidth, v.videoHeight, k));
    return outs;
  };
}

/** A still picture seen as a camera frame: the same square middles the scanner fingerprints (for testing with pictures). */
export function pictureViews(img: HTMLImageElement): HTMLCanvasElement[] {
  return LIVE_CROPS.map((k) => {
    const c = canvas(SIDE, SIDE);
    squareInto(c, img, img.naturalWidth, img.naturalHeight, k);
    return c;
  });
}

// The image embedder behind Sight checkpoints: MediaPipe's Image Embedder running
// MobileNet-V3 small. It turns a picture into a fingerprint (1,024 numbers) that
// src/shared/sight.ts compares. Everything is served from this site as hashed build
// assets (cached for offline play by the service worker), and loaded only when a
// Sight camera opens: the engine (~4 MB gzipped) and the model (~4 MB).
// Pictures never leave the phone.
import modelUrl from '../assets/models/mobilenet_v3_small.tflite?url';
import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

export interface Embedder {
  /** The picture's fingerprint, unit length. */
  embed(image: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement | ImageBitmap): Float32Array;
}

let loading: Promise<Embedder> | null = null;

/** Load (once) and return the embedder. Rejects with a message to show if this phone can't run it. */
export function getEmbedder(): Promise<Embedder> {
  loading ??= (async () => {
    const { ImageEmbedder } = await import('@mediapipe/tasks-vision');
    const abs = (u: string) => new URL(u, location.href).href;
    const make = (delegate: 'GPU' | 'CPU') => ImageEmbedder.createFromOptions(
      { wasmLoaderPath: abs(wasmLoaderUrl), wasmBinaryPath: abs(wasmBinaryUrl) },
      { baseOptions: { modelAssetPath: abs(modelUrl), delegate }, runningMode: 'IMAGE', l2Normalize: true, quantize: false },
    );
    let task;
    try {
      task = await make('GPU');
    } catch {
      task = await make('CPU'); // no WebGL here (or it failed): slower, still fine at two frames a second
    }
    return {
      embed(image: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement | ImageBitmap) {
        const e = task.embed(image).embeddings[0];
        return Float32Array.from(e?.floatEmbedding ?? []);
      },
    };
  })().catch((err) => {
    loading = null; // let a later attempt retry
    throw new Error(`This phone couldn’t start picture recognition (${err instanceof Error ? err.message : 'unknown error'}). Type the checkpoint’s code instead.`);
  });
  return loading;
}

/** A picture (a URL: uploaded, data or web) as an image element, ready to embed or trace. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Couldn’t load that picture.'));
    img.src = src;
  });
}

// The recognition model behind Sight checkpoints. It's the website's own file, so a picture gets the same
// fingerprint here as it did when the organiser added it (src/shared/sight.ts compares them).
// It comes inside the app: nothing to download, and it works without signal.
import { Asset } from 'expo-asset';
import { loadTensorflowModel } from 'react-native-fast-tflite';
import { squareMiddle, VIEWS, type Frame } from './frames';

/** The fingerprints of a frame's square middles. */
export type Recogniser = (frame: Frame) => Promise<Float32Array[]>;

const breathe = () => new Promise<void>((r) => setTimeout(r, 0));
let loading: Promise<Recogniser> | null = null;

/** Load it (once). Rejects with a message to show if this phone can't run it. */
export function getRecogniser(): Promise<Recogniser> {
  loading ??= (async (): Promise<Recogniser> => {
    const file = Asset.fromModule(require('../../../src/assets/models/mobilenet_v3_small.tflite') as number);
    await file.downloadAsync(); // from inside the app to a file the model runner can open
    const model = await loadTensorflowModel({ url: file.localUri! }, []);
    return async (frame) => {
      const out: Float32Array[] = [];
      for (const k of VIEWS) {
        const [print] = await model.run([squareMiddle(frame, k).buffer as ArrayBuffer]);
        out.push(new Float32Array(print.slice(0))); // the model writes its next answer over this one
        await breathe(); // let a tap through between views
      }
      return out;
    };
  })().catch(() => {
    loading = null; // another try may work
    throw new Error('This phone couldn’t start picture recognition. Type the checkpoint’s code instead.');
  });
  return loading;
}

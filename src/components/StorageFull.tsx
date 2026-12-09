// A warning strip when this browser's storage for the hunt app is full: the open game's copy isn't
// being kept here (a server game is still safe on the server).
import { useStorageFull } from '../shared/store';

export function StorageFullNote() {
  if (!useStorageFull()) return null;
  return (
    <div role="alert" style={{ background: 'var(--error-bg, #FBE9E7)', color: 'var(--error, #B3261E)', fontSize: 13, padding: '8px 24px', textAlign: 'center', lineHeight: 1.45 }}>
      <b style={{ fontWeight: 600 }}>This browser’s storage is full.</b> Changes still go to the hunt server, but this browser can’t keep its own copy, so it may be slow and won’t work offline.
      To make room: move or delete the older games saved only in this browser (Builder → Games), or, as a last resort, clear this site’s data in the browser’s settings (you’ll need to sign in again).
    </div>
  );
}

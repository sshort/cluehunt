// On the join page: let the player allow the camera once, before the hunt,
// instead of at the first stop. On iPhone, how to make Safari stop asking.
import { useEffect, useState } from 'react';
import { platform } from '../shared/install';
import { cameraAllowed, openCamera, releaseCamera } from './camera';

export function CameraCheck() {
  const [state, setState] = useState<'unknown' | 'ask' | 'asking' | 'ready' | 'declined'>('unknown');
  useEffect(() => {
    let on = true;
    void cameraAllowed().then((ok) => on && setState(ok ? 'ready' : 'ask'));
    return () => {
      on = false;
    };
  }, []);
  const allow = async () => {
    setState('asking');
    try {
      await openCamera();
      releaseCamera(); // kept open briefly, closed after a minute if the hunt doesn't use it
      setState('ready');
    } catch {
      setState('declined');
    }
  };
  if (state === 'unknown') return null;
  const ios = platform() === 'ios';
  return (
    <section className="card r16" style={{ gap: 8 }} aria-label="Camera">
      <div className="spread" style={{ gap: 10 }}>
        <span style={{ fontSize: 14, lineHeight: 1.4 }}>
          {state === 'ready' ? <><b style={{ fontWeight: 600 }}>Camera ready ✓</b> for scanning codes.</> : state === 'declined' ? <><b style={{ fontWeight: 600 }}>Camera not allowed.</b> You can still type the codes.</> : <>Scanning codes uses the camera. Allow it now, so it’s ready at the first checkpoint.</>}
        </span>
        {(state === 'ask' || state === 'asking' || state === 'declined') && (
          <button className="primary-sm nowrap" disabled={state === 'asking'} onClick={allow}>{state === 'asking' ? 'Asking…' : state === 'declined' ? 'Try again' : 'Allow camera'}</button>
        )}
      </div>
      {ios && (
        <span className="small muted" style={{ lineHeight: 1.45 }}>
          iPhone: so Safari stops asking, tap <b>aA</b> in the address bar → <b>Website Settings</b> → <b>Camera</b> → <b>Allow</b>.
        </span>
      )}
    </section>
  );
}

// On the join page: the camera and location the hunt needs, allowed before
// joining rather than at the first checkpoint. Joining waits until each one is
// allowed, or the phone can't offer it at all (no camera, no location).
import { useEffect, useState } from 'react';
import { platform } from '../shared/install';
import { cameraAllowed, openCamera, releaseCamera } from './camera';

/** unknown: still checking · ask: not allowed yet · ready: allowed · declined: refused · missing: this phone can't */
export type PermState = 'unknown' | 'ask' | 'asking' | 'ready' | 'declined' | 'missing';
export const permOk = (s: PermState | undefined) => s === undefined || s === 'ready' || s === 'missing';

const LOCATION_OK = 'cluehunt.location.ok'; // this browser has shared its location with the hunt before

async function queryPermission(name: 'camera' | 'geolocation'): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions?.query({ name: name as PermissionName }))?.state ?? null;
  } catch {
    return null; // Firefox can't be asked about the camera; older Safari about either
  }
}

async function cameraState(): Promise<PermState> {
  if (!navigator.mediaDevices?.getUserMedia) return 'missing';
  if ((await queryPermission('camera')) === 'denied') return 'declined';
  return (await cameraAllowed()) ? 'ready' : 'ask';
}

async function locationState(): Promise<PermState> {
  if (!('geolocation' in navigator)) return 'missing';
  const s = await queryPermission('geolocation');
  if (s === 'granted') return 'ready';
  if (s === 'denied') return 'declined';
  return s === null && localStorage.getItem(LOCATION_OK) === '1' ? 'ready' : 'ask';
}

async function askCamera(): Promise<PermState> {
  try {
    await openCamera();
    releaseCamera(); // kept open briefly, closed after a minute if the hunt doesn't use it
    return 'ready';
  } catch (err) {
    const name = (err as DOMException)?.name;
    return name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'missing' : 'declined';
  }
}

function askLocation(): Promise<PermState> {
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      () => {
        localStorage.setItem(LOCATION_OK, '1');
        resolve('ready');
      },
      // Allowed but no fix yet (indoors, timeout) still counts: the hunt asks again where it's needed.
      (e) => {
        if (e.code === e.PERMISSION_DENIED) return resolve('declined');
        localStorage.setItem(LOCATION_OK, '1');
        resolve('ready');
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000 },
    ),
  );
}

export interface Needs {
  camera: boolean;
  location: boolean;
}

/** The state of each permission the hunt needs (undefined where it doesn't need it). */
export function usePermissions(needs: Needs) {
  const [camera, setCamera] = useState<PermState | undefined>(needs.camera ? 'unknown' : undefined);
  const [location, setLocation] = useState<PermState | undefined>(needs.location ? 'unknown' : undefined);
  useEffect(() => {
    let on = true;
    if (needs.camera) void cameraState().then((s) => on && setCamera(s));
    else setCamera(undefined);
    if (needs.location) void locationState().then((s) => on && setLocation(s));
    else setLocation(undefined);
    return () => {
      on = false;
    };
  }, [needs.camera, needs.location]);

  const allow = {
    camera: async () => {
      setCamera('asking');
      setCamera(await askCamera());
    },
    location: async () => {
      setLocation('asking');
      setLocation(await askLocation());
    },
  };
  return { camera, location, allow, ok: permOk(camera) && permOk(location) };
}

export function PermissionsCheck({ camera, location, allow }: ReturnType<typeof usePermissions>) {
  if (camera === undefined && location === undefined) return null;
  if (camera === 'unknown' || location === 'unknown') return null;
  const ios = platform() === 'ios';
  const declined = camera === 'declined' || location === 'declined';
  return (
    <section className="card r16" style={{ gap: 10 }} aria-label="Camera and location">
      <span style={{ fontSize: 15, fontWeight: 600 }}>Before you join</span>
      {camera !== undefined && (
        <Row
          state={camera}
          onAllow={allow.camera}
          label="Allow camera"
          ready={<><b style={{ fontWeight: 600 }}>Camera ready ✓</b> for scanning codes and pictures.</>}
          ask="The hunt uses the camera to scan codes and spot checkpoints."
          declined={<><b style={{ fontWeight: 600 }}>Camera blocked.</b> The hunt needs it.</>}
          missing="No camera on this device. You can type the codes instead."
        />
      )}
      {location !== undefined && (
        <Row
          state={location}
          onAllow={allow.location}
          label="Allow location"
          ready={<><b style={{ fontWeight: 600 }}>Location ready ✓</b> for hot or cold and nearby checkpoints.</>}
          ask="The hunt uses your location to tell you when you’re getting warmer."
          declined={<><b style={{ fontWeight: 600 }}>Location blocked.</b> The hunt needs it.</>}
          missing="This device can’t share its location."
        />
      )}
      {declined && (
        <span className="small muted" style={{ lineHeight: 1.45 }}>
          {ios
            ? <>To allow it: tap <b>aA</b> in Safari’s address bar → <b>Website Settings</b> → set <b>Camera</b> and <b>Location</b> to <b>Allow</b>. If Location stays blocked, check <b>Settings → Privacy &amp; Security → Location Services → Safari Websites</b>. Then tap Try again.</>
            : <>To allow it: tap the icon at the left of the address bar → <b>Permissions</b> (or <b>Site settings</b>) → allow <b>Camera</b> and <b>Location</b>. Then tap Try again.</>}
        </span>
      )}
      {!declined && ios && (camera === 'ask' || location === 'ask') && (
        <span className="small muted" style={{ lineHeight: 1.45 }}>
          iPhone: so Safari stops asking during the hunt, tap <b>aA</b> in the address bar → <b>Website Settings</b> → <b>Allow</b> for each.
        </span>
      )}
    </section>
  );
}

function Row({ state, onAllow, label, ready, ask, declined, missing }: { state: PermState; onAllow: () => void; label: string; ready: React.ReactNode; ask: React.ReactNode; declined: React.ReactNode; missing: React.ReactNode }) {
  return (
    <div className="spread" style={{ gap: 10 }}>
      <span style={{ fontSize: 14, lineHeight: 1.4 }}>{state === 'ready' ? ready : state === 'declined' ? declined : state === 'missing' ? missing : ask}</span>
      {(state === 'ask' || state === 'asking' || state === 'declined') && (
        <button className="primary-sm nowrap" disabled={state === 'asking'} onClick={onAllow}>{state === 'asking' ? 'Asking…' : state === 'declined' ? 'Try again' : label}</button>
      )}
    </div>
  );
}

// One camera for the whole page. Scanners share it, and it stays open for a
// minute after the last one closes, so moving between screens doesn't open the
// camera again (which is when Safari tends to ask for permission again).

let stream: MediaStream | null = null;
let pending: Promise<MediaStream> | null = null;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
let users = 0;
const ALLOWED = 'cluehunt.camera.ok'; // this browser has given the camera to the hunt before

/** How long the camera stays open after the last scanner closes. */
export const HOLD_MS = 60_000;

const live = (s: MediaStream | null) => !!s && s.getVideoTracks().some((t) => t.readyState === 'live');

function stopNow() {
  clearTimeout(stopTimer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

/** The camera stream, opening it if needed. Pair every call with releaseCamera(). */
export async function openCamera(): Promise<MediaStream> {
  clearTimeout(stopTimer);
  users++;
  try {
    if (live(stream)) return stream!;
    if (!pending) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t open the camera here. Type the code instead.');
      // Ask for a sharp picture: phones otherwise default to 640×480, too coarse for a code across the room.
      pending = navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
        .then(async (s) => {
          stream = s;
          localStorage.setItem(ALLOWED, '1');
          await s.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
          return s;
        })
        .finally(() => {
          pending = null;
        });
    }
    return await pending;
  } catch (e) {
    users = Math.max(0, users - 1);
    throw e;
  }
}

/** A scanner is done with the camera: close it after HOLD_MS unless another opens it first. */
export function releaseCamera(holdMs = HOLD_MS) {
  users = Math.max(0, users - 1);
  if (users > 0) return;
  clearTimeout(stopTimer);
  stopTimer = setTimeout(stopNow, holdMs);
}

/** Whether this browser has already allowed the camera, so a scanner can start without a tap. */
export async function cameraAllowed(): Promise<boolean> {
  if (live(stream)) return true;
  try {
    const r = await navigator.permissions?.query({ name: 'camera' as PermissionName });
    if (r) return r.state === 'granted';
  } catch {
    /* Safari before 16 and others can't be asked; fall back to what we saw */
  }
  return localStorage.getItem(ALLOWED) === '1';
}

// Never keep the camera running in a hidden tab or after leaving the page.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && users === 0) stopNow();
  });
  window.addEventListener('pagehide', stopNow);
}

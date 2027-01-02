// Camera and location. iOS and Android keep the player's answer for the app itself, so it's asked
// once. The app always reads the phone's own answer and never keeps a copy of it.
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';
import { Button, Card, H2, P, Row } from './ui';

export interface Permission {
  state: 'checking' | 'ask' | 'ready' | 'blocked';
  ask: () => void;
}

interface Answer {
  granted: boolean;
  canAskAgain: boolean;
}

function toPermission(answer: Answer | null, request: () => Promise<unknown>): Permission {
  const state = !answer ? 'checking' : answer.granted ? 'ready' : answer.canAskAgain ? 'ask' : 'blocked';
  // Once refused for good, the phone won't show its question again: only Settings can change it.
  return { state, ask: () => void (state === 'blocked' ? Linking.openSettings() : request()) };
}

/** Look again when the player comes back, perhaps from Settings. */
function useRecheck(check: () => Promise<unknown>) {
  useEffect(() => {
    const s = AppState.addEventListener('change', (now) => {
      if (now === 'active') void check();
    });
    return () => s.remove();
  }, [check]);
}

export function useCamera(): Permission {
  const [answer, request, check] = useCameraPermissions();
  useRecheck(check);
  return toPermission(answer, request);
}

export function useLocation(): Permission {
  const [answer, request, check] = Location.useForegroundPermissions();
  useRecheck(check);
  return toPermission(answer, request);
}

const WHY = {
  camera: 'The hunt uses the camera to recognise what’s at each checkpoint: a code, a photo or a place. Pictures stay on this phone.',
  location: 'The hunt uses your location to tell you when you’re getting warmer. How close you get is saved with your team’s progress.',
};
// Said before the phone asks, not only in its own question.
const SHARED = 'This hunt shows your team’s position to the Games Master while the app is open, and uses it to tell you when you’re getting warmer. Other teams never see it.';
const NAME = { camera: 'Camera', location: 'Location' };

/** `shared`: the hunt shows positions to the Games Master (trackTeams). */
export function PermissionRow({ kind, permission, shared }: { kind: 'camera' | 'location'; permission: Permission; shared?: boolean }) {
  const { state, ask } = permission;
  if (state === 'checking') return null;
  return (
    <Row>
      <P style={{ flex: 1 }}>
        {state === 'ready' ? `${NAME[kind]} ready ✓` : state === 'blocked' ? `${NAME[kind]} is turned off for Cluehunt. Turn it on in Settings, then come back.` : kind === 'location' && shared ? SHARED : WHY[kind]}
      </P>
      {state !== 'ready' && <Button small title={state === 'blocked' ? 'Open Settings' : 'Continue'} onPress={ask} />}
    </Row>
  );
}

/** Before joining: what this hunt uses. Never a condition of joining, and the button leads to the phone's own question
 *  (Apple turns down apps that insist, or whose own button says Allow). */
export function PermissionsCard({ camera, location, shared }: { camera?: Permission; location?: Permission; shared?: boolean }) {
  if (!camera && !location) return null;
  return (
    <Card>
      <H2>Before you join</H2>
      {camera && <PermissionRow kind="camera" permission={camera} />}
      {location && <PermissionRow kind="location" permission={location} shared={shared} />}
    </Card>
  );
}

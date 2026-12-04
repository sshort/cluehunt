// The player's sound and vibration switches, as one small button that cycles:
// sound and clicks → clicks only → off.
import { setHaptics, setSound, useFeedbackPrefs } from '../shared/feedback';

export function SoundToggle() {
  const { sound, haptics } = useFeedbackPrefs();
  const label = sound ? 'Sound on' : haptics ? 'Vibrate only' : 'Silent';
  const next = () => {
    if (sound) setSound(false);
    else if (haptics) setHaptics(false);
    else {
      setHaptics(true);
      setSound(true);
    }
  };
  return (
    <button className="mini" onClick={next} aria-label={`${label}. Tap to change`} title="Sound and vibration" style={{ height: 28, fontSize: 12 }}>
      {sound ? '🔊' : haptics ? '📳' : '🔇'} {label}
    </button>
  );
}

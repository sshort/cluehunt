// The mini-games' sounds and taps. Sounds follow the phone's silent switch and can be turned off here;
// taps follow the phone's own setting. Every game can be played without either.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useSyncExternalStore } from 'react';
import { store } from './game';

const FILES = {
  tick: require('../assets/sounds/tick.wav'), knock: require('../assets/sounds/knock.wav'), toggle: require('../assets/sounds/toggle.wav'),
  swap: require('../assets/sounds/swap.wav'), bump: require('../assets/sounds/bump.wav'), step: require('../assets/sounds/step.wav'),
  fail: require('../assets/sounds/fail.wav'), snap: require('../assets/sounds/snap.wav'), twinkle: require('../assets/sounds/twinkle.wav'),
  jingle: require('../assets/sounds/jingle.wav'), fold: require('../assets/sounds/fold.wav'), fanfare: require('../assets/sounds/fanfare.wav'),
  pad0: require('../assets/sounds/pad0.wav'), pad1: require('../assets/sounds/pad1.wav'), pad2: require('../assets/sounds/pad2.wav'), pad3: require('../assets/sounds/pad3.wav'),
  bell0: require('../assets/sounds/bell0.wav'), bell1: require('../assets/sounds/bell1.wav'), bell2: require('../assets/sounds/bell2.wav'), bell3: require('../assets/sounds/bell3.wav'),
  bell4: require('../assets/sounds/bell4.wav'), bell5: require('../assets/sounds/bell5.wav'), bell6: require('../assets/sounds/bell6.wav'), bell7: require('../assets/sounds/bell7.wav'),
} as const;
export type Sound = keyof typeof FILES;

const KEY = 'cluehunt.sound';
const listeners = new Set<() => void>();
const isOn = () => store.get(KEY) !== 'off';
export const useSoundOn = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), isOn);
export function setSoundOn(on: boolean) {
  store.set(KEY, on ? 'on' : 'off');
  listeners.forEach((l) => l());
}

const players = new Map<Sound, AudioPlayer>();
function play(name: Sound) {
  if (!isOn()) return;
  try {
    let p = players.get(name);
    if (!p) {
      // Alongside the player's own music, and quiet when the phone is on silent.
      if (!players.size) void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined);
      players.set(name, (p = createAudioPlayer(FILES[name])));
    } else void p.seekTo(0).catch(() => undefined);
    p.play();
  } catch {
    // No sound is never a reason to stop a game.
  }
}

let lastTick = 0;
/** A game's sound, with the tap that goes with it. `quiet`: the game is playing it, not the player, so no tap. */
export function fx(name: Sound, quiet = false) {
  if (name === 'tick') {
    const now = performance.now();
    if (now - lastTick < 40) return; // a fast spin shouldn't turn into a buzz
    lastTick = now;
  }
  play(name);
  if (quiet) return;
  void (name === 'fanfare' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : name === 'fail' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    : name === 'tick' ? Haptics.selectionAsync()
    : Haptics.impactAsync(name === 'knock' || name === 'bump' || name === 'snap' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light)).catch(() => undefined);
}

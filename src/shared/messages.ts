import type { QuickMessage, QuickMessageFor, StopType } from './types';

/** Available in Games Master for every hunt, including older published hunts. */
export const STANDARD_MESSAGES: readonly QuickMessage[] = [
  { id: 'qm-hint', for: 'team', label: 'Try a hint', text: '{team}, tap “Hint” on your clue screen for a nudge.' },
  { id: 'qm-close', for: 'team', label: 'Look carefully', text: 'Look carefully around your checkpoint: high, low and behind things.' },
  { id: 'qm-coming', for: 'team', label: 'Help is coming', text: 'Help is on the way. Stay where you are and we’ll find you.' },
  { id: 'qm-checking', for: 'team', label: 'Checking the tag', text: 'We’re checking the tag at your checkpoint. If it won’t scan, type the code printed beside it on the Scan screen.' },
  { id: 'qm-unlocked', for: 'team', label: 'Unlocked for you', text: 'We’ve unlocked that checkpoint for you. Your next clue is ready.' },
  { id: 'std-camera', for: 'team', label: 'Camera help', text: 'Check camera permission and lighting, then try again. If it still fails, tell us what you can see.' },
  { id: 'std-staff', for: 'team', label: 'Finding staff', text: 'We’re checking where the staff member is. Stay at the checkpoint and we’ll update you.' },
  { id: 'std-answer', for: 'team', label: 'Answer help', text: 'Check spelling and the clue wording. We’re reviewing your answer and will help if the game is rejecting the right one.' },
  { id: 'qm-pause', for: 'all', label: 'Pausing soon', text: 'The hunt pauses in 10 minutes. We’ll tell you when it starts again.' },
  { id: 'std-paused', for: 'all', label: 'Paused', text: 'The hunt is paused. Please wait for the next announcement.' },
  { id: 'std-resume', for: 'all', label: 'Resuming', text: 'The hunt is resuming. Carry on from your current clue.' },
  { id: 'qm-last', for: 'all', label: '15 minutes left', text: 'Fifteen minutes left! Keep going and watch the clock.' },
  { id: 'std-five', for: 'all', label: '5 minutes left', text: 'Five minutes left! Finish your current checkpoint and get ready to wrap up.' },
  { id: 'qm-weather', for: 'all', label: 'Weather change', text: 'The weather plan has changed. Please follow the Games Master’s instructions for your next checkpoint.' },
];

/** Older games stored these original templates in the hunt. Ignore unchanged copies. */
const LEGACY_DEFAULTS: readonly QuickMessage[] = [
  { id: 'qm-hint', for: 'team', label: 'Try a hint', text: '{team}, you’ve been at {stop} a while. Tap “Hint” on your clue screen for a nudge.' },
  { id: 'qm-close', for: 'team', label: 'You’re close', text: 'You’re very close! Look carefully around {stop}: high, low and behind things.' },
  { id: 'qm-coming', for: 'team', label: 'Help is coming', text: 'Help is on the way. Stay where you are and we’ll find you.' },
  { id: 'qm-checking', for: 'team', label: 'Checking the tag', text: 'We’re checking the tag at {stop}. If it won’t scan, type the code printed beside it on the Scan screen.' },
  { id: 'qm-unlocked', for: 'team', label: 'Unlocked for you', text: 'We’ve unlocked that checkpoint for you. Your next clue is ready.' },
  { id: 'qm-pause', for: 'all', label: 'Pausing soon', text: 'The hunt pauses in 10 minutes for an announcement. We’ll tell you when it starts again.' },
  { id: 'qm-last', for: 'all', label: '15 minutes left', text: 'Fifteen minutes left! Head for the finale.' },
  { id: 'qm-weather', for: 'all', label: 'Rain plan', text: 'Rain on the way: outdoor checkpoints are paused. Stay inside and keep going with the indoor checkpoints.' },
];

export function gameMessages(list: readonly QuickMessage[] = []): QuickMessage[] {
  return list.filter((m) => !LEGACY_DEFAULTS.some((old) => old.id === m.id && old.for === m.for && old.label === m.label && old.text === m.text));
}

export function standardMessagesFor(target: QuickMessageFor): QuickMessage[] {
  return STANDARD_MESSAGES.filter((m) => m.for === target);
}

/** Editable text choices for common player help requests. */
export function playerHelpChoices(started: boolean, type?: StopType): string[] {
  if (!started) return ['I have a question before we start', 'I can’t join or find my team'];
  return [
    'I’m stuck on the clue',
    ...(type === 'QR' || type === 'NFC' || type === 'QR + NFC' ? ['The QR code or NFC tag won’t scan'] : []),
    ...(type === 'Sight' || type === 'Photo' ? ['The camera won’t recognise the image'] : []),
    ...(type === 'Live staff' ? ['I can’t find the staff member'] : []),
    'My answer or code isn’t accepted',
    'Something at this checkpoint is missing',
  ];
}

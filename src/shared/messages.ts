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

/** The standard messages for one kind of send: one team, or everyone. `list`: the site's (siteMessages). */
export function standardMessagesFor(target: QuickMessageFor, list: readonly QuickMessage[] = STANDARD_MESSAGES): QuickMessage[] {
  return list.filter((m) => m.for === target);
}

/**
 * What players can pick when they ask the Games Master for help, before they edit it: `before` the
 * hunt starts; `during` it, at any checkpoint (the first leads the list); and, after the first, the
 * ones for the checkpoint's kind.
 */
export interface HelpChoices {
  before: string[];
  during: string[];
  scan: string[]; // QR and NFC checkpoints
  camera: string[]; // Photo and Sight checkpoints
  staff: string[]; // Live staff checkpoints
}

export const DEFAULT_HELP: HelpChoices = {
  before: ['I have a question before we start', 'I can’t join or find my team'],
  during: ['I’m stuck on the clue', 'My answer or code isn’t accepted', 'Something at this checkpoint is missing'],
  scan: ['The QR code or NFC tag won’t scan'],
  camera: ['The camera won’t recognise the image'],
  staff: ['I can’t find the staff member'],
};

/** The messages every hunt shares, set by site administrators (Site settings → Messages). */
export interface SiteMessages {
  standard: QuickMessage[];
  help: HelpChoices;
}

export const DEFAULT_SITE_MESSAGES: SiteMessages = { standard: [...STANDARD_MESSAGES], help: DEFAULT_HELP };

export const SITE_MESSAGE_LIMITS = { standard: 40, label: 40, text: 500, help: 12, choice: 120 };

export const HELP_KINDS: { key: keyof HelpChoices; label: string }[] = [
  { key: 'before', label: 'Before the hunt starts' },
  { key: 'during', label: 'At any checkpoint' },
  { key: 'scan', label: 'Also at QR and NFC checkpoints' },
  { key: 'camera', label: 'Also at Photo and Sight checkpoints' },
  { key: 'staff', label: 'Also at Live staff checkpoints' },
];

/** Editable text choices for common player help requests. `help`: the site's (siteMessages). */
export function playerHelpChoices(started: boolean, type?: StopType, help: HelpChoices = DEFAULT_HELP): string[] {
  if (!started) return help.before;
  const own = type === 'QR' || type === 'NFC' || type === 'QR + NFC' ? help.scan
    : type === 'Sight' || type === 'Photo' ? help.camera
    : type === 'Live staff' ? help.staff : [];
  return [...help.during.slice(0, 1), ...own, ...help.during.slice(1)];
}

/**
 * The site's messages from a request or the database, tidied: blank ones dropped, text trimmed and
 * cut to the limits, ids made unique. Anything missing or unreadable falls back to the built-in list.
 */
export function cleanSiteMessages(v: unknown): SiteMessages {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const L = SITE_MESSAGE_LIMITS;
  const text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const ids = new Set<string>();
  const standard = Array.isArray(o.standard) ? o.standard.flatMap((raw, i): QuickMessage[] => {
    const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const body = text(m.text, L.text);
    if (!body) return [];
    let id = text(m.id, 40).replace(/[^\w-]/g, '') || `site-${i + 1}`;
    while (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    return [{ id, for: m.for === 'all' ? 'all' : 'team', label: text(m.label, L.label) || body.slice(0, 24), text: body }];
  }).slice(0, L.standard) : [...STANDARD_MESSAGES];
  const h = (o.help && typeof o.help === 'object' ? o.help : {}) as Record<string, unknown>;
  const list = (k: keyof HelpChoices) => (Array.isArray(h[k])
    ? [...new Set((h[k] as unknown[]).map((x) => text(x, L.choice)).filter(Boolean))].slice(0, L.help)
    : DEFAULT_HELP[k]);
  return { standard, help: { before: list('before'), during: list('during'), scan: list('scan'), camera: list('camera'), staff: list('staff') } };
}

// The one status line in a game's header (GameHeader.tsx): in the Builder, whether the draft is saved
// and whether players have it; in the Games Master, where the run is and whether this device is in step.
import type { CloudStatus } from './store';

export type Tone = 'ok' | 'busy' | 'warn' | 'bad' | 'plain';
export interface StatusPart { text: string; tone: Tone }
type Sync = Pick<CloudStatus, 'cloud' | 'waiting' | 'conflict' | 'error' | 'signedOut' | 'lastSync'>;

/** Whether the draft has reached the server. */
export function saveState(c: Sync): StatusPart {
  if (!c.cloud) return { text: 'Saved on this device', tone: 'ok' };
  if (c.signedOut) return { text: 'Not saved: sign in again', tone: 'bad' };
  if (c.conflict) return { text: 'Not saved: someone else changed the draft', tone: 'bad' };
  if (c.waiting) return c.error ? { text: 'Not saved yet: retrying', tone: 'warn' } : { text: 'Saving…', tone: 'busy' };
  return { text: 'Saved', tone: 'ok' };
}

/** The Builder's: trouble saving on its own, as nothing else matters until it's sorted out. */
export function buildStatus(c: Sync, version: number | undefined, unpublished: boolean, demo = false): StatusPart[] {
  const save = saveState(c);
  const first: StatusPart[] = demo ? [{ text: 'Demo game', tone: 'warn' }, save] : [save];
  if (save.tone === 'bad' || save.tone === 'warn') return first;
  if (!version) return [...first, { text: 'not published', tone: 'plain' }];
  return [...first, unpublished ? { text: 'unpublished changes', tone: 'warn' } : { text: `live v${version}`, tone: 'plain' }];
}

/** The Games Master's. */
export function gmStatus(c: Sync, run: { published: boolean; started: boolean; paused: boolean; ended: boolean }, demo = false): StatusPart[] {
  const word = !run.published ? 'Not published' : run.ended ? 'Ended' : run.paused ? 'Paused' : run.started ? 'Live' : 'Not started';
  const parts: StatusPart[] = demo ? [{ text: 'Demo game', tone: 'warn' }] : [];
  parts.push({ text: word, tone: word === 'Live' ? 'ok' : word === 'Paused' ? 'warn' : 'plain' });
  if (!c.cloud) return parts;
  if (c.signedOut) return [...parts, { text: 'not syncing: sign in again', tone: 'bad' }];
  if (c.error || c.conflict) return [...parts, { text: 'not syncing', tone: 'bad' }];
  return c.lastSync ? [...parts, { text: 'synced', tone: 'plain' }] : parts;
}

/** For a phone's narrow bar: saved is taken as read when there are changes still to publish. */
export function shortStatus(parts: StatusPart[]): StatusPart[] {
  const todo = parts.find((p) => p.text === 'unpublished changes');
  return todo && parts.some((p) => p.tone === 'ok') ? [{ ...todo, text: 'Unpublished changes' }] : parts;
}

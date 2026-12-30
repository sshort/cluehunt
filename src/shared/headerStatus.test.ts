import { describe, expect, it } from 'vitest';
import { buildStatus, gmStatus, saveState, shortStatus, type StatusPart } from './headerStatus';

const fine = { cloud: true, waiting: 0, conflict: false, signedOut: false, lastSync: 1 };
const line = (parts: StatusPart[]) => parts.map((p) => p.text).join(' · ');

describe('the Builder’s status', () => {
  it('says whether players have what is saved', () => {
    expect(line(buildStatus(fine, 1, false))).toBe('Saved · live v1');
    expect(line(buildStatus(fine, 1, true))).toBe('Saved · unpublished changes');
    expect(line(buildStatus(fine, undefined, true))).toBe('Saved · not published');
    expect(line(buildStatus({ ...fine, waiting: 1 }, 1, true))).toBe('Saving… · unpublished changes');
  });
  it('shows only the trouble when an edit isn’t saved', () => {
    expect(line(buildStatus({ ...fine, signedOut: true, waiting: 1, error: 'x' }, 1, true))).toBe('Not saved: sign in again');
    expect(line(buildStatus({ ...fine, conflict: true }, 1, true))).toBe('Not saved: someone else changed the draft');
    expect(line(buildStatus({ ...fine, waiting: 2, error: 'offline' }, 1, true))).toBe('Not saved yet: retrying');
  });
  it('covers a game on this device only, and a demo', () => {
    expect(saveState({ ...fine, cloud: false }).text).toBe('Saved on this device');
    expect(line(buildStatus(fine, 2, false, true))).toBe('Demo game · Saved · live v2');
  });
  it('is shorter on a phone, but never hides an edit still being saved', () => {
    expect(line(shortStatus(buildStatus(fine, 1, true)))).toBe('Unpublished changes');
    expect(line(shortStatus(buildStatus(fine, 1, false)))).toBe('Saved · live v1');
    expect(line(shortStatus(buildStatus({ ...fine, waiting: 1 }, 1, true)))).toBe('Saving… · unpublished changes');
  });
});

describe('the Games Master’s status', () => {
  const run = { published: true, started: false, paused: false, ended: false };
  it('says where the run is', () => {
    expect(line(gmStatus(fine, run))).toBe('Not started · synced');
    expect(line(gmStatus(fine, { ...run, started: true }))).toBe('Live · synced');
    expect(line(gmStatus(fine, { ...run, started: true, paused: true }))).toBe('Paused · synced');
    expect(line(gmStatus(fine, { ...run, started: true, paused: true, ended: true }))).toBe('Ended · synced');
    expect(line(gmStatus(fine, { ...run, published: false }))).toBe('Not published · synced');
  });
  it('says when this device is out of step', () => {
    expect(line(gmStatus({ ...fine, error: 'offline' }, run))).toBe('Not started · not syncing');
    expect(line(gmStatus({ ...fine, signedOut: true }, run))).toBe('Not started · not syncing: sign in again');
  });
});

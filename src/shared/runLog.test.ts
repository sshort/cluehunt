import { expect, it } from 'vitest';
import { describeDevice } from './deviceLabel';
import { runLogText } from './runLog';

it('names the device, telling an iPad from a Mac', () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  expect([describeDevice(safari, 5), describeDevice(safari, 0)]).toEqual(['iPad · Safari', 'Mac · Safari']);
  expect(describeDevice('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36')).toBe('Android phone · Chrome');
  expect(describeDevice('')).toBe('Device');
});

it('says who ended a hunt, on what, and whether it was used', () => {
  const entry = { id: 1, at: 0, kind: 'command' as const, data: { action: 'end', by: 'Olive', device: 'iPad · Safari · K7QF', waitedMs: 100, pressedAt: 1, result: 'used' as const } };
  expect(runLogText(entry)).toBe('End hunt pressed by Olive on iPad · Safari · K7QF');
  const late = runLogText({ ...entry, data: { ...entry.data, waitedMs: 3_600_000, result: 'too late' } });
  expect(late).toContain('later · IGNORED: it took too long to arrive');
});

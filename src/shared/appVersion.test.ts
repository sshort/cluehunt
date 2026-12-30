import { describe, expect, it } from 'vitest';
import { appVersion } from './appVersion';

describe('appVersion', () => {
  it('ends in the deploy’s number, or says it’s a development build', () => {
    expect(appVersion('1.0.0', '312')).toBe('1.0.312');
    expect(appVersion('2.3.0', undefined)).toBe('2.3-dev');
    expect(appVersion('1.0.0', '')).toBe('1.0-dev');
  });
});

import { describe, expect, it } from 'vitest';
import { browser, permissionFixSteps } from './permissionHelp';

const IOS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('permission help', () => {
  it('tells which browser the page is in', () => {
    expect(browser(IOS_CHROME, 5)).toBe('ios-chrome');
    expect(browser(IOS_SAFARI, 5)).toBe('ios-safari');
    expect(browser(ANDROID, 5)).toBe('android-chrome');
  });
  it('Chrome on iPhone: the phone’s Settings → Apps → Chrome switch', () => {
    const steps = permissionFixSteps(['camera'], 'ios-chrome').join(' ');
    expect(steps).toContain('Settings app → Apps → Chrome');
    expect(steps).toContain('Turn on Camera');
    expect(steps).not.toContain('Location');
  });
  it('location adds Location Services', () => {
    expect(permissionFixSteps(['camera', 'location'], 'ios-chrome').join(' ')).toContain('Location Services');
  });
  it('Safari: the site switch first, then the app switch', () => {
    const [first, second] = permissionFixSteps(['camera'], 'ios-safari');
    expect(first).toContain('Website Settings');
    expect(second).toContain('Apps → Safari');
  });
});

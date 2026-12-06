// How to unblock the camera or location, for the browser this page is open in.
// A blocked permission can sit in two places: the site's setting in the browser,
// and (on iPhone, and Android) the phone's own setting for the browser app.
// On iPhone, Chrome, Firefox and Edge have no per-site switch: only the phone's
// Settings → Apps → <browser> → Camera / Location.

export type Browser = 'ios-safari' | 'ios-chrome' | 'ios-firefox' | 'ios-edge' | 'android-chrome' | 'android-samsung' | 'android-firefox' | 'desktop';
export type Perm = 'camera' | 'location';

export function browser(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints): Browser {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (ios) return /CriOS/.test(ua) ? 'ios-chrome' : /FxiOS/.test(ua) ? 'ios-firefox' : /EdgiOS/.test(ua) ? 'ios-edge' : 'ios-safari';
  if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? 'android-samsung' : /Firefox/.test(ua) ? 'android-firefox' : 'android-chrome';
  return 'desktop';
}

const APP_NAME: Partial<Record<Browser, string>> = {
  'ios-safari': 'Safari', 'ios-chrome': 'Chrome', 'ios-firefox': 'Firefox', 'ios-edge': 'Edge',
  'android-chrome': 'Chrome', 'android-samsung': 'Samsung Internet', 'android-firefox': 'Firefox',
};

const names = (what: Perm[]) => what.map((p) => (p === 'camera' ? 'Camera' : 'Location')).join(' and ');

/** Steps, in order, to allow `what` again. */
export function permissionFixSteps(what: Perm[], b: Browser = browser()): string[] {
  if (!what.length) return [];
  const app = APP_NAME[b] ?? 'your browser';
  const loc = what.includes('location');
  const cam = what.includes('camera');
  // The phone's own switch for the browser app (iPhone: Settings → Apps → Chrome).
  const iosApp = [
    `Open the iPhone Settings app → Apps → ${app} (on older iOS: Settings → ${app}).`,
    [cam && 'turn on Camera', loc && 'set Location to “While Using the App”'].filter(Boolean).join(' and ').replace(/^./, (c) => c.toUpperCase()) + '.',
    ...(loc ? ['Also check Settings → Privacy & Security → Location Services is on.'] : []),
  ];
  const back = `Come back to ${app} and tap Try again. If it asks, tap Allow. Still blocked? Reload the page.`;
  switch (b) {
    case 'ios-safari':
      return [
        `In Safari, tap aA in the address bar → Website Settings → set ${names(what)} to Allow.`,
        `If it’s still blocked: iPhone Settings app → Apps → Safari → ${names(what)} → Ask or Allow.`,
        ...(loc ? ['Also check Settings → Privacy & Security → Location Services is on, and that Safari Websites is set to “While Using the App”.'] : []),
        back,
      ];
    case 'ios-chrome':
    case 'ios-firefox':
    case 'ios-edge':
      return [...iosApp, back];
    case 'android-chrome':
    case 'android-samsung':
    case 'android-firefox':
      return [
        `Tap the icon at the left of the address bar → Permissions (or Site settings) → allow ${names(what)}.`,
        `If it’s still blocked: Android Settings → Apps → ${app} → Permissions → allow ${names(what)}.`,
        ...(loc ? ['Also check that Location is turned on in the quick settings.'] : []),
        back,
      ];
    default:
      return [
        `Click the icon at the left of the address bar → Site settings → allow ${names(what)}.`,
        `If it’s still blocked, allow your browser in the computer’s privacy settings (Mac: System Settings → Privacy & Security → ${cam ? 'Camera' : 'Location Services'}).`,
        'Then click Try again, or reload the page.',
      ];
  }
}

/** One sentence for a scanner's error line: how to unblock the camera here. */
export function cameraFixText(): string {
  return permissionFixSteps(['camera']).slice(0, -1).join(' ');
}

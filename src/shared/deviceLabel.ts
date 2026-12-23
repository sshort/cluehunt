// A short name for this device in the Games Master's diagnostic log: "iPad · Safari · K7QF".
// The last part is random, made once per browser, so two iPads can be told apart.
const TAG = 'cluehunt.deviceTag.v1';

export function describeDevice(ua: string, touchPoints = 0): string {
  const kind = /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'iPad' // iPads call themselves Macs
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const app = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return app ? `${kind} · ${app}` : kind;
}

export function deviceLabel(): string {
  if (typeof navigator === 'undefined') return '';
  let tag = '';
  try {
    tag = localStorage.getItem(TAG) ?? '';
    if (!tag) localStorage.setItem(TAG, (tag = Math.random().toString(36).slice(2, 6).toUpperCase()));
  } catch { /* no storage: the kind of device alone */ }
  return [describeDevice(navigator.userAgent, navigator.maxTouchPoints), tag].filter(Boolean).join(' · ');
}

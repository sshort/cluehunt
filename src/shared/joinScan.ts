// What a QR scanned on the join page means. Players point the in-game scanner
// at whatever card is in front of them, so read every kind the app prints:
//   STARTER-NOEL / NOEL                   the starter key
//   https://…/g/<slug>/join?key=NOEL      the printed starter card (key built in)
//   https://…/g/<slug>/join?team=CODE     a team or SOLO code
//   https://…/g/<slug>/join               the plain join QR (nothing to fill in)
//   https://…/g/<slug>/t/<CODE>, /t/CODE  a stop's card: keep it for after joining
import { normalizeCode } from './engine';

export type JoinScan =
  | { kind: 'key'; key: string }
  | { kind: 'team'; code: string }
  | { kind: 'join' } // this hunt's join link, with nothing in it
  | { kind: 'tag'; code: string }
  | { kind: 'other-hunt'; slug: string }
  | { kind: 'unknown'; text: string };

export function readJoinScan(raw: string, slug: string): JoinScan {
  const text = raw.trim();
  const starter = text.toUpperCase().match(/^STARTER[-:/ ]?([A-Z0-9]{4})$/) ?? text.toUpperCase().match(/^([A-Z0-9]{4})$/);
  if (starter) return { kind: 'key', key: starter[1] };
  let url: URL | null = null;
  try {
    url = new URL(text);
  } catch {
    url = null;
  }
  if (url && /^https?:$/.test(url.protocol)) {
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 't' && parts[1]) return { kind: 'tag', code: normalizeCode(parts[1]) }; // an old /t/<CODE> link
    if (parts[0] === 'g' && parts[1]) {
      if (parts[1] !== slug) return { kind: 'other-hunt', slug: parts[1] };
      if (parts[2] === 't' && parts[3]) return { kind: 'tag', code: normalizeCode(parts[3]) };
      const key = (url.searchParams.get('key') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (key.length === 4) return { kind: 'key', key };
      const team = (url.searchParams.get('team') ?? '').trim().toUpperCase();
      if (team) return { kind: 'team', code: team };
      return { kind: 'join' };
    }
  }
  return { kind: 'unknown', text: text.slice(0, 60) };
}

/** The starter card's link: the join page with the key filled in. */
export function starterPath(joinPath: string, key: string): string {
  return `${joinPath}?key=${encodeURIComponent(key.toUpperCase())}`;
}

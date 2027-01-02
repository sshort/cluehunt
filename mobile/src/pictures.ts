// Pictures the hunt needs on screen (jigsaws, outlines to line the camera up, the venue's plan, team logos), kept on the phone so it can be played without signal.
import { Directory, File, Paths } from 'expo-file-system';
import { SITE } from './game';
import { E, type Hunt } from './shared';

const fileFor = (url: string) => new File(new Directory(Paths.document, 'pictures'), url.replace(/[^A-Za-z0-9]+/g, '-').slice(-80));
const online = (url: string) => (url.startsWith('/') ? SITE + url : url);

/** Where to show a picture from: this phone if it's here, the website if not. */
export function pictureUri(url: string): string {
  if (url.startsWith('data:')) return url;
  const f = fileFor(url);
  return f.exists ? f.uri : online(url);
}

/** Fetch the hunt's pictures while there's signal. One that fails is fetched when it's shown. */
export async function keepPictures(hunt: Hunt) {
  const plans = hunt.playerPlan ? E.floorsOf(hunt).map((f) => f.plan) : [];
  const logos = Object.values(hunt.teamMarks ?? {}).map((m) => m.logo);
  for (const url of new Set([...hunt.stops.flatMap((s) => [s.challenge?.image, s.sight?.ghost, s.photo?.ghost]), ...plans, ...logos])) {
    if (!url || url.startsWith('data:')) continue;
    const to = fileFor(url);
    if (to.exists) continue;
    // Under another name until it's all here, so half a picture is never used.
    const part = new File(to.parentDirectory, `${to.name}.part`);
    try {
      to.parentDirectory.create({ intermediates: true, idempotent: true });
      if (part.exists) part.delete();
      await File.downloadFileAsync(online(url), part);
      await part.move(to);
    } catch { /* next time */ }
  }
}

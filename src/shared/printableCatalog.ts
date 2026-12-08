import type { Hunt, PrintableFile } from './types';

const TEAMS = [
  { letter: 'A', seal: 'holly' },
  { letter: 'B', seal: 'bell' },
  { letter: 'C', seal: 'mitten' },
  { letter: 'D', seal: 'snowflake' },
] as const;

const carol = (name: string, label: string, description: string): PrintableFile => ({
  label, description, group: 'Checkpoint 5 · Carol masks', path: `/printables/christmas-carol/christmas-carol-${name}.svg`,
});
const present = (name: string, label: string, description: string): PrintableFile => ({
  label, description, group: 'Checkpoint 7 · Folded present', path: `/printables/christmas-present/christmas-present-${name}.svg`,
});

/** Bundled files can still be found from older copies of the Christmas game. */
export const CHRISTMAS_PRINTABLES: PrintableFile[] = [
  carol('team-cards', 'Team riddle cards', 'A4 sheet with four team riddles. Print at 100% and cut out the cards you need.'),
  ...TEAMS.flatMap(({ letter, seal }) => [
    carol(`grid-${seal}`, `Team ${letter} · ${seal} grid`, '100 × 100 mm printed letter grid. Pair it with this team’s mask.'),
    carol(`mask-${seal}`, `Team ${letter} · ${seal} mask`, '100 × 100 mm Cricut cut file with four answer windows and a top alignment hole.'),
  ]),
  present('net', 'Parcel net', '150 × 225 mm Cricut file with staggered windows. Set red SCORE lines to Score, then Attach to CUT. Use with the current letter faces.'),
  present('insert-back', 'Common symbol face', '60 × 100 mm print. Glue one to the back of each team’s hidden letter face.'),
  ...TEAMS.map(({ letter, seal }) => present(`insert-${seal}`, `Team ${letter} · hidden letter face`, '60 × 100 mm print with decoy letter rows. Pair with the common symbol face and the current parcel net.')),
];

// Bump this when a bundled SVG changes. Static printable URLs can be cached for hours.
const CHRISTMAS_PRINTABLE_VERSION = '9e7dcad';
const bundledPaths = new Set(CHRISTMAS_PRINTABLES.map((file) => file.path));

export function printableAssetUrl(path: string): string {
  return bundledPaths.has(path) ? `${path}?v=${CHRISTMAS_PRINTABLE_VERSION}` : path;
}

export function printablesForHunt(hunt: Hunt): PrintableFile[] {
  const oldChristmasCopy = hunt.stops.some((s) => s.id === 'carols' && s.code === 'XMS-05')
    && hunt.stops.some((s) => s.id === 'present' && s.code === 'XMS-07');
  const files = hunt.printables?.length ? hunt.printables : oldChristmasCopy ? CHRISTMAS_PRINTABLES : [];
  const descriptions = new Map(CHRISTMAS_PRINTABLES.map((file) => [file.path, file]));
  return files.map((file) => {
    const known = descriptions.get(file.path);
    const group = known ? file.group?.replace(/^Stop ([57]) · /, 'Checkpoint $1 · ') || known.group : file.group;
    return { ...file,
      label: known ? file.label.replace(/^Stop ([57]) · /, 'Checkpoint $1 · ') : file.label,
      ...(file.description ? {} : known?.description ? { description: known.description } : {}),
      ...(group ? { group } : {}),
    };
  });
}

import type { Hunt, PrintableFile } from './types';

const TEAMS = [
  { letter: 'A', seal: 'holly' },
  { letter: 'B', seal: 'bell' },
  { letter: 'C', seal: 'mitten' },
  { letter: 'D', seal: 'snowflake' },
] as const;

const carol = (name: string, label: string, description: string, teamPack?: string): PrintableFile => ({
  label, description, group: 'Checkpoint 5 · Carol masks', checkpointId: 'carols', path: `/printables/christmas-carol/christmas-carol-${name}.svg`, ...(teamPack ? { teamPack } : {}),
});
const present = (name: string, label: string, description: string, teamPack?: string): PrintableFile => ({
  label, description, group: 'Checkpoint 7 · Folded present', checkpointId: 'present', path: `/printables/christmas-present/christmas-present-${name}.svg`, ...(teamPack ? { teamPack } : {}),
});

/** Bundled files can still be found from older copies of the Christmas game. */
export const CHRISTMAS_PRINTABLES: PrintableFile[] = [
  carol('team-cards', 'Team riddle cards', 'A4 sheet with four team riddles. Print at 100% and cut out the cards you need.'),
  ...TEAMS.flatMap(({ letter, seal }) => [
    carol(`grid-${seal}`, `Team ${letter} · ${seal} grid`, '100 × 100 mm printed letter grid. Pair it with this team’s mask.', `Team ${letter}`),
    carol(`mask-${seal}`, `Team ${letter} · ${seal} mask`, '100 × 100 mm Cricut cut file with four answer windows and a top alignment hole.', `Team ${letter}`),
  ]),
  present('net', 'Parcel net', '150 × 225 mm Cricut file with staggered windows. Set red SCORE lines to Score, then Attach to CUT. Use with the current letter faces.'),
  present('insert-back', 'Common symbol face', '60 × 100 mm print. Glue one to the back of each team’s hidden letter face.'),
  ...TEAMS.map(({ letter, seal }) => present(`insert-${seal}`, `Team ${letter} · hidden letter face`, '60 × 100 mm print with decoy letter rows. Pair with the common symbol face and the current parcel net.', `Team ${letter}`)),
];

// Bump this when a bundled SVG changes. Static printable URLs can be cached for hours.
const CHRISTMAS_PRINTABLE_VERSION = '9e7dcad';
const bundledPaths = new Set(CHRISTMAS_PRINTABLES.map((file) => file.path));

export function printableAssetUrl(path: string): string {
  return bundledPaths.has(path) ? `${path}?v=${CHRISTMAS_PRINTABLE_VERSION}` : path;
}

/** Preserve the original source filename while making the checkpoint visible in saved files. */
export function printableDownloadName(file: PrintableFile): string {
  if (file.fileName) return file.fileName;
  const prefix = file.label.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 96);
  return `${prefix}--${file.path.split('/').at(-1)}`;
}

export function printablesForHunt(hunt: Hunt): PrintableFile[] {
  const oldChristmasCopy = hunt.stops.some((s) => s.id === 'carols' && s.code === 'XMS-05')
    && hunt.stops.some((s) => s.id === 'present' && s.code === 'XMS-07');
  const files = hunt.printables?.length ? hunt.printables : oldChristmasCopy ? CHRISTMAS_PRINTABLES : [];
  const descriptions = new Map(CHRISTMAS_PRINTABLES.map((file) => [file.path, file]));
  return files.map((file) => {
    const known = descriptions.get(file.path);
    const inferredCheckpointId = known?.checkpointId || (() => {
      const match = file.label.match(/^(?:Stop|Checkpoint) (\d+) · /);
      return match ? hunt.stops[Number(match[1]) - 1]?.id : undefined;
    })();
    const checkpointId = file.checkpointId === undefined ? inferredCheckpointId : file.checkpointId || undefined;
    const checkpointIndex = hunt.stops.findIndex((stop) => stop.id === checkpointId);
    const checkpoint = checkpointIndex >= 0 ? hunt.stops[checkpointIndex] : undefined;
    const oldLabel = known ? file.label.replace(/^Stop ([57]) · /, 'Checkpoint $1 · ') : file.label;
    const originalName = known?.checkpointId === 'carols' ? 'The Carol Code' : known?.checkpointId === 'present' ? 'Wrap the Last Present' : '';
    const itemLabel = oldLabel.replace(/^(?:Stop|Checkpoint) \d+ · /, '').replace(originalName ? `${originalName} · ` : /^$/, '');
    const label = checkpoint ? `Checkpoint ${checkpointIndex + 1} · ${itemLabel.startsWith(`${checkpoint.name} ·`) ? itemLabel : `${checkpoint.name} · ${itemLabel}`}` : oldLabel;
    const oldGroup = known ? file.group?.replace(/^Stop ([57]) · /, 'Checkpoint $1 · ') || known.group : file.group;
    const group = checkpoint ? `Checkpoint ${checkpointIndex + 1} · ${checkpoint.name}` : oldGroup;
    const rawPack = file.teamPack === undefined ? known?.teamPack : file.teamPack;
    // With Builder teams, a pack is one of them (by id, or by name for the bundled "Team A"…); a file
    // tagged for any other team is spare, not a pack for a team that isn't there. With none, the
    // tags are the hunt's own kit sets (the Christmas game's four tables).
    const sets = hunt.clueSets ?? [];
    const team = rawPack ? sets.find((s) => s.id === rawPack) ?? sets.find((s) => s.name.trim().toLowerCase() === rawPack.trim().toLowerCase()) : undefined;
    const packName = !rawPack ? undefined : team ? team.name : sets.length ? undefined : rawPack;
    const spare = rawPack && !packName ? rawPack : undefined;
    // A bundled file says which of its four tables it was made for ("Team C mitten grid"). Unless it's
    // in that team's pack here, the name drops it: it's a "mitten grid", spare or given to Red.
    const madeFor = known?.teamPack;
    const shown = madeFor && packName !== madeFor ? label.replace(new RegExp(`\\b${madeFor}(?: ·)? `), '') : label;
    return { ...file,
      label: shown,
      ...(file.description ? {} : known?.description ? { description: known.description } : {}),
      ...(group ? { group } : {}),
      teamPack: packName,
      spareFor: spare,
      ...(checkpointId ? { checkpointId } : {}),
    };
  });
}

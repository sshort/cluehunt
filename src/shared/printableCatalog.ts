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
  present('net', 'Parcel wrapper (cut and score)', '150 × 225 mm Cricut file: the wrapper players fold round their insert card. Set the red SCORE lines to Score, then Attach to CUT. One per team.'),
  present('insert-back', 'Insert card: symbol side', '60 × 100 mm print showing the four team symbols. One per team: glue it back to back with that team’s letter side.'),
  ...TEAMS.map(({ letter, seal }) => present(`insert-${seal}`, `Team ${letter} insert card: ${seal} letter side`, `60 × 100 mm print with the hidden letters. Glue it back to back with a symbol side to make Team ${letter}’s insert card.`, `Team ${letter}`)),
];

// Bump this when a bundled SVG changes. Static printable URLs can be cached for hours.
const CHRISTMAS_PRINTABLE_VERSION = 'dc9c326';
const bundledPaths = new Set(CHRISTMAS_PRINTABLES.map((file) => file.path));

/** One of the Christmas kit's bundled files (not uploaded for this hunt, not a made puzzle's). */
export const isKitFile = (path: string) => bundledPaths.has(path);

export function printableAssetUrl(path: string): string {
  return bundledPaths.has(path) ? `${path}?v=${CHRISTMAS_PRINTABLE_VERSION}` : path;
}

/** What kind of file it is, for its Download button: a made puzzle's PNG, else by its name. */
export function printableFormat(file: PrintableFile): 'PNG' | 'PDF' | 'SVG' | 'JPEG' {
  if (file.png) return 'PNG';
  const name = (file.fileName || file.path).toLowerCase();
  if (name.endsWith('.pdf') || name.startsWith('data:application/pdf')) return 'PDF';
  if (/\.png$|^data:image\/png/.test(name)) return 'PNG';
  if (/\.jpe?g$|^data:image\/jpeg/.test(name)) return 'JPEG';
  return 'SVG';
}

/** Preserve the original source filename while making the checkpoint visible in saved files. */
export function printableDownloadName(file: PrintableFile): string {
  if (file.fileName) return file.fileName;
  const prefix = file.label.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 96);
  return `${prefix}--${file.path.split('/').at(-1)}`;
}

/** What the hunt's downloadable files are, as stored: its own list, or the bundled Christmas files for an old copy. */
export function storedPrintableFiles(hunt: Hunt): PrintableFile[] {
  const oldChristmasCopy = hunt.stops.some((s) => s.id === 'carols' && s.code === 'XMS-05')
    && hunt.stops.some((s) => s.id === 'present' && s.code === 'XMS-07');
  return hunt.printables?.length ? hunt.printables : oldChristmasCopy ? CHRISTMAS_PRINTABLES : [];
}

/** The parcel's earlier names for its bundled files. */
const OLD_NAMES = /^(?:Parcel net(?: \(cut and score\))?|Common symbol face|Team [A-D](?: ·)? (?:hidden letter face|(?:holly|bell|mitten|snowflake) letter face))$/;
const BUNDLED_KIND: Record<string, string> = { carols: 'Carol masks', present: 'Folded present' };
/** "Checkpoint 8 · " (or the older "Stop 8 · ") at the start of a label or group, from when it was saved. */
const PLACE = /^(?:Stop|Checkpoint) \d+ · /;

export function printablesForHunt(hunt: Hunt): PrintableFile[] {
  const files = storedPrintableFiles(hunt);
  const descriptions = new Map(CHRISTMAS_PRINTABLES.map((file) => [file.path, file]));
  return files.map((file) => {
    const known = descriptions.get(file.path);
    const inferredCheckpointId = known?.checkpointId || (() => {
      const match = file.label.match(/^(?:Stop|Checkpoint) (\d+) · /);
      return match ? hunt.stops[Number(match[1]) - 1]?.id : undefined;
    })();
    // A kit file saved with no checkpoint ('', how Builder → Teams once took a file off): removed, so it
    // shows under Removed to put back, still labelled with its own checkpoint.
    const cleared = !!known && file.checkpointId === '';
    const checkpointId = cleared ? known.checkpointId : file.checkpointId === undefined ? inferredCheckpointId : file.checkpointId || undefined;
    const checkpointIndex = hunt.stops.findIndex((stop) => stop.id === checkpointId);
    const checkpoint = checkpointIndex >= 0 ? hunt.stops[checkpointIndex] : undefined;
    const originalName = known?.checkpointId === 'carols' ? 'The Carol Code' : known?.checkpointId === 'present' ? 'Wrap the Last Present' : '';
    // The number saved in a label is from when it was saved: checkpoints move, so it's always worked out again.
    const saved = file.label.replace(PLACE, '').replace(originalName ? `${originalName} · ` : /^$/, '');
    // A bundled file saved under one of its earlier names takes its current one ("Common symbol face"
    // is now "Insert card: symbol side"; each "Team A hidden letter face" names its symbol too).
    const itemLabel = known && OLD_NAMES.test(saved) ? known.label : saved;
    const label = checkpoint ? `Checkpoint ${checkpointIndex + 1} · ${itemLabel.startsWith(`${checkpoint.name} ·`) ? itemLabel : `${checkpoint.name} · ${itemLabel}`}` : itemLabel;
    const kind = known ? BUNDLED_KIND[known.checkpointId ?? ''] : 'Uploaded';
    const group = checkpoint ? `Checkpoint ${checkpointIndex + 1} · ${checkpoint.name}` : file.group?.replace(PLACE, '') || kind || 'Not at a checkpoint';
    // A bundled file isn't wanted for a checkpoint the hunt no longer has (the Carol Code taken out), or
    // one that now has its own made puzzle (Puzzles): that puzzle's files replace the bundled props.
    const unused = !!known && (!checkpoint || !!hunt.puzzles?.some((p) => p.stopId === checkpoint.id));
    const rawPack = file.teamPack === undefined ? known?.teamPack : file.teamPack;
    // With Builder teams, a pack is one of them (by id, or by name). A bundled file still tagged for its
    // own table ("Team B") goes to the hunt's second team; with fewer teams than that, it's spare. With no
    // Builder teams, the tags are the hunt's own kit sets (the Christmas game's four tables).
    const sets = hunt.clueSets ?? [];
    const bundledTable = known?.teamPack && rawPack === known.teamPack ? 'ABCD'.indexOf(rawPack.slice(-1)) : -1;
    const team = rawPack
      ? sets.find((s) => s.id === rawPack) ?? sets.find((s) => s.name.trim().toLowerCase() === rawPack.trim().toLowerCase()) ?? (bundledTable >= 0 ? sets[bundledTable] : undefined)
      : undefined;
    const packName = !rawPack ? undefined : team ? team.name : sets.length ? undefined : rawPack;
    const spare = rawPack && !packName ? rawPack : undefined;
    // A bundled file says which of its four tables it was made for ("Team C mitten grid"). Unless it's
    // in that team's pack here, the name drops it: it's a "mitten grid", spare or given to Red.
    const madeFor = known?.teamPack;
    const shown = madeFor && packName !== madeFor ? label.replace(new RegExp(`\\b${madeFor}(?: ·)? `), '') : label;
    return { ...file,
      label: shown,
      ...(file.description ? {} : known?.description ? { description: known.description } : {}),
      group,
      teamPack: packName,
      spareFor: spare,
      ...(unused ? { unused } : {}),
      ...(cleared ? { hidden: true } : {}),
      ...(kind ? { kind } : {}),
      ...(checkpointId ? { checkpointId } : {}),
    };
  });
}

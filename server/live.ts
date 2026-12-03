// "This game changed" notices for organiser devices (Games Master console,
// Builder), sent as server-sent events. A notice carries no data: the device
// runs its usual sync (GET /organiser/games/:slug/sync) at once, so what it
// may see is still decided there. One API process, so an in-process list of
// listeners is enough; several processes would need Postgres LISTEN/NOTIFY.

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
let open = 0;

/** At most this many streams at once, over all games; more are refused (the device polls). */
export const MAX_STREAMS = 500;

export function streamCount(): number {
  return open;
}

/** Listen for changes to a game. Returns a stop function, or null when full. */
export function listen(gameId: string, fn: Listener): (() => void) | null {
  if (open >= MAX_STREAMS) return null;
  let set = listeners.get(gameId);
  if (!set) listeners.set(gameId, (set = new Set()));
  set.add(fn);
  open++;
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    open--;
    set!.delete(fn);
    if (!set!.size) listeners.delete(gameId);
  };
}

/** Something in this game changed (after it was committed). */
export function changed(gameId: string): void {
  for (const fn of listeners.get(gameId) ?? []) {
    try {
      fn();
    } catch {
      /* a closed stream: its own stop function tidies up */
    }
  }
}

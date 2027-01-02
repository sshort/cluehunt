// Players this phone has reported: their names aren't shown on it again.
import { store } from './game';

const key = (slug: string) => `cluehunt.hidden.${slug}`;
export const hiddenNames = (slug: string): ReadonlySet<string> => new Set(JSON.parse(store.get(key(slug)) ?? '[]') as string[]);
export const hideName = (slug: string, playerId: string) => store.set(key(slug), JSON.stringify([...new Set([...hiddenNames(slug), playerId])]));

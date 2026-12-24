// Your games (Builder and Games Master): the search box, filters and sort order above the list.
import { useState } from 'react';
import type { ServerGame } from '../shared/api';
import { allTags, filterGames, isFiltered, NO_FILTERS, sameTag, SORTS, sortGames, STATUS_NAMES, STATUSES, usableFilters, type GameFilters, type GameSort, type GameStatus } from '../shared/gameList';

/** Browser storage can be missing, full or hold anything: the list still works without it. */
function load(area: () => Storage, key: string): unknown {
  try {
    return JSON.parse(area().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function keep(area: () => Storage, key: string, value: unknown) {
  try {
    area().setItem(key, JSON.stringify(value));
  } catch {
    // Not kept: only the next visit notices.
  }
}

function savedFilters(key: string): GameFilters {
  const v = load(() => sessionStorage, key) as Partial<GameFilters> | null;
  return {
    text: typeof v?.text === 'string' ? v.text : '',
    status: STATUSES.includes(v?.status as GameStatus) ? (v!.status as GameStatus) : '',
    role: typeof v?.role === 'string' ? v.role : '',
    tags: Array.isArray(v?.tags) ? v.tags.filter((t) => typeof t === 'string') : [],
  };
}

/**
 * The list as filtered and sorted, and what the controls need. Filters last until the tab closes (so
 * they're still there on coming back from a game's page); the sort order stays on this device.
 */
export function useGameList(games: ServerGame[], app: 'build' | 'gm') {
  const filterKey = `cluehunt.games.filters.${app}`;
  const sortKey = `cluehunt.games.sort.${app}`;
  const [saved, setSaved] = useState(() => savedFilters(filterKey));
  const [sort, setSortState] = useState<GameSort>(() => {
    const v = load(() => localStorage, sortKey);
    return typeof v === 'string' && Object.hasOwn(SORTS, v) ? (v as GameSort) : 'edited';
  });
  const filters = usableFilters(saved, games);
  const setFilters = (f: GameFilters) => {
    setSaved(f);
    keep(() => sessionStorage, filterKey, f);
  };
  const setSort = (s: GameSort) => {
    setSortState(s);
    keep(() => localStorage, sortKey, s);
  };
  return { games, shown: sortGames(filterGames(games, filters), sort), filters, setFilters, sort, setSort };
}

export function GameListControls({ list, roleNames }: { list: ReturnType<typeof useGameList>; roleNames: Record<string, string> }) {
  const { games, shown, filters: f, setFilters, sort, setSort } = list;
  const tags = allTags(games);
  const roles = Object.keys(roleNames).filter((r) => games.some((g) => g.role === r));
  const picked = (t: string) => f.tags.some((x) => sameTag(x, t));
  return (
    <div className="game-filters" role="search" aria-label="Find a game">
      <div className="game-filter-row">
        <input className="fld sm game-search" type="search" aria-label="Search your games" placeholder="Search name, link or tag" value={f.text} onChange={(e) => setFilters({ ...f, text: e.target.value })} />
        <select className="fld sm" aria-label="Status" value={f.status} onChange={(e) => setFilters({ ...f, status: e.target.value as GameStatus | '' })}>
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
        </select>
        {roles.length > 1 && (
          <select className="fld sm" aria-label="Your role" value={f.role} onChange={(e) => setFilters({ ...f, role: e.target.value })}>
            <option value="">Any role</option>
            {roles.map((r) => <option key={r} value={r}>{roleNames[r]}</option>)}
          </select>
        )}
        <select className="fld sm" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as GameSort)}>
          {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      {tags.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Tags">
          {tags.map((t) => (
            <button key={t} type="button" className={`chip${picked(t) ? ' on' : ''}`} aria-pressed={picked(t)}
              onClick={() => setFilters({ ...f, tags: picked(t) ? f.tags.filter((x) => !sameTag(x, t)) : [...f.tags, t] })}>{t}</button>
          ))}
        </div>
      )}
      <div className="row wrap small muted" style={{ gap: 10, minHeight: 32 }}>
        <span role="status">{isFiltered(f) ? `${shown.length} of ${games.length} games` : `${games.length} games`}</span>
        {isFiltered(f) && <button type="button" className="mini" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>}
      </div>
    </div>
  );
}

// A game's tags, on its page: organisers' labels for finding it in Your games. Everyone on the game
// sees the same ones; owners and editors change them, and each change is saved straight away.
import { useState } from 'react';
import { api, type ServerGame } from '../shared/api';
import { addTags, MAX_TAG_LENGTH, MAX_TAGS, sameTag } from '../shared/gameList';

export function GameTags({ game, known, canEdit, onChange }: { game: ServerGame; known: string[]; canEdit: boolean; onChange: (tags: string[]) => void }) {
  const tags = game.tags ?? [];
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!canEdit && !tags.length) return null;
  const save = async (next: string[] | string): Promise<boolean> => {
    if (typeof next === 'string') {
      setError(next);
      return false;
    }
    setError('');
    setBusy(true);
    try {
      onChange((await api.setTags(game.slug, next)).tags);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (typed.trim() && !busy && (await save(addTags(tags, typed, known)))) setTyped('');
  };
  const unused = known.filter((k) => !tags.some((t) => sameTag(t, k)));
  return (
    <section className="card r16" style={{ gap: 10 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Tags</h2>
      {tags.length > 0 && (
        <ul className="game-tags" aria-label="Tags on this game">
          {tags.map((t) => (
            <li key={t} className="game-tag edit">{t}
              {canEdit && <button type="button" aria-label={`Remove tag ${t}`} disabled={busy} onClick={() => void save(tags.filter((x) => x !== t))}>×</button>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && tags.length < MAX_TAGS && (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input className="fld sm grow" aria-label="Add a tag" placeholder="e.g. Christmas" list="known-game-tags" maxLength={MAX_TAG_LENGTH * 4} value={typed} onChange={(e) => { setTyped(e.target.value); setError(''); }} />
          <datalist id="known-game-tags">{unused.map((t) => <option key={t} value={t} />)}</datalist>
          <button className="ghost" disabled={!typed.trim() || busy}>{busy ? 'Saving…' : 'Add'}</button>
        </form>
      )}
      {error && <span className="err small" role="alert">{error}</span>}
      <span className="small muted">For finding games in Your games. Everyone on this game sees them; players don’t.</span>
    </section>
  );
}

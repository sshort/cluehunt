// Who's signed in to the hunt server, for any organiser page.
import { useEffect, useState } from 'react';
import { api, ApiFailure, type Organiser } from '../shared/api';

/** Who's signed in to the hunt server: undefined while checking, null if nobody, 'offline' if the server can't be reached. */
export function useOrganiser() {
  const [who, setWho] = useState<Organiser | null | 'offline' | undefined>(undefined);
  const check = () =>
    api.me().then(
      (r) => setWho(r.organiser),
      (err) => setWho(err instanceof ApiFailure && err.status === 0 ? 'offline' : null),
    );
  useEffect(() => void check(), []);
  return { who, setWho, check };
}

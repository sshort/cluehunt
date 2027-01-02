import { useMemo, useState } from 'react';
import { standings } from '../../../../../src/core/standings';
import { useNow } from '../../../../../src/game';
import { hiddenNames } from '../../../../../src/hidden';
import { playing, type PlayingProps } from '../../../../../src/playing';
import { StandingsList } from '../../../../../src/Standings';
import { Choice, H1, Notice, Small } from '../../../../../src/ui';

export default playing(Ranks, { tabs: true });

function Ranks({ play, state }: PlayingProps) {
  const now = useNow(5000);
  const [view, setView] = useState<'teams' | 'players'>('teams');
  const s = useMemo(() => standings(play, view, now, hiddenNames(play.slug)), [play, state, view, now]);
  if (!s) return null;
  return (
    <>
      <H1>Leaderboard</H1>
      <Choice value={view} onChange={setView} options={[['teams', 'Teams'], ['players', 'Players']]} />
      <Small>Ranked by points. Fastest time breaks a tie, then fewest hot-or-cold pings. Hints cost points.</Small>
      <StandingsList rows={s.rows} />
      <Notice>{s.revealed ? 'Results revealed. Congratulations to the winners!' : s.hideAt ? `Top three are hidden after ${s.hideAt} and revealed at the toast.` : 'The winners are announced at the toast.'}</Notice>
    </>
  );
}

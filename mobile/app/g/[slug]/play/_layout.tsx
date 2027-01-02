import { Screens } from '../../../../src/Screens';
import { useGame } from '../../../../src/game';
import { useShareWhere } from '../../../../src/gps';
import { TimeCheck } from '../../../../src/TimeCheck';

// Opened from a link, the clue is still what's behind the screen.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function PlayLayout() {
  const play = useGame();
  const s = play.state;
  useShareWhere(play, !!s?.hunt.trackTeams && s.st.started && !s.st.finished && !s.session.ended && !s.session.paused);
  return <><Screens /><TimeCheck play={play} /></>;
}

import { Redirect } from 'expo-router';
import { useGame } from '../../../src/game';

export default function Hunt() {
  const play = useGame();
  return <Redirect href={`/g/${play.slug}/${play.me ? 'play/clue' : 'join'}`} />;
}

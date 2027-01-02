import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import type { Play } from '../../../src/core/play';
import { GameProvider, playFor, useGame, useOpenGame } from '../../../src/game';
import { keepPictures } from '../../../src/pictures';
import { Screens } from '../../../src/Screens';
import { Button, H1, P, Page, ThemeProvider } from '../../../src/ui';

/** Everything under /g/<slug>: one hunt, opened once and kept in step. */
export default function GameLayout() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const play = playFor(slug.toLowerCase());
  return <GameProvider key={play.slug} play={play}><Opened play={play} /></GameProvider>;
}

function Opened({ play }: { play: Play }) {
  const result = useOpenGame(play);
  useGame(); // draw again when the hunt arrives
  const { hunt } = play;
  useEffect(() => { if (hunt) void keepPictures(hunt); }, [hunt]);
  // Someone already playing never waits for signal, and a saved preview will do meanwhile.
  const ready = !!play.view.live.me || (!!play.hunt && result !== 'missing');
  return (
    <ThemeProvider hunt={play.hunt}>
      {ready ? <Screens /> : (
        <Page>
          {result === 'loading' ? <ActivityIndicator size="large" /> : (
            <>
              <H1>{result === 'missing' ? 'We can’t find that hunt' : 'No signal'}</H1>
              <P>{result === 'missing' ? 'Check the link or code with the Games Master.' : 'Find signal or Wi-Fi to open this hunt the first time, then come back to this screen.'}</P>
              {result === 'offline' && <Button title="Try again" onPress={() => void play.open()} />}
              <Button kind="outline" title="Back" onPress={() => router.dismissTo('/')} />
            </>
          )}
        </Page>
      )}
    </ThemeProvider>
  );
}

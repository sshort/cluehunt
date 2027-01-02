// The hunt's time limit: a pop-up with a sound and a buzz at 15 minutes, 5 minutes and time up, once each.
// Shown over whichever screen is open, so it lives in the layout that holds them all.
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Play } from './core/play';
import { store, useNow } from './game';
import { E } from './shared';
import { fx } from './sound';
import { Button, Card, H2, P, useColours } from './ui';

const WORDS = {
  15: '15 minutes left! Keep going, and keep an eye on the clock.',
  5: '5 minutes left! Finish this checkpoint and get ready to head back.',
  up: 'Time’s up! Head back to the Games Master.',
};

/** How long this team has, or null with no limit or nothing to count down. */
export function timeLeft(state: NonNullable<Play['state']>, play: Play, now: number): number | null {
  return state.session.ended ? null : E.timeLeftMs(state.hunt, state.st, now, E.eventDay(state.hunt, play.view.live.events).timeLimitMin);
}

export function TimeCheck({ play }: { play: Play }) {
  const c = useColours();
  const now = useNow(1000);
  const { view } = play;
  const state = useMemo(() => play.state, [play, view]);
  const stage = state && E.countdownStage(timeLeft(state, play, now));
  const key = stage && `cluehunt.countdown.${state.team.id}.${state.st.startedAt}.${stage}`;
  const [shown, setShown] = useState<keyof typeof WORDS | null>(null);
  useEffect(() => {
    if (!key || !stage || store.get(key)) return;
    store.set(key, '1');
    setShown(stage);
    fx(stage === 'up' ? 'fanfare' : 'jingle', true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown || !stage) return null;
  return (
    <SafeAreaView pointerEvents="box-none" edges={['top', 'left', 'right']} style={[StyleSheet.absoluteFill, { bottom: undefined, padding: 12 }]}>
      <Card style={{ borderColor: c.brass, borderWidth: 2, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
        <H2>Time check</H2>
        <P>{WORDS[shown]}</P>
        <Button small title="OK, got it" onPress={() => setShown(null)} />
      </Card>
    </SafeAreaView>
  );
}

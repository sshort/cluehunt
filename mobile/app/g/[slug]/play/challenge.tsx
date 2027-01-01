import * as Haptics from 'expo-haptics';
import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GAMES } from '../../../../src/games';
import { AnswerBox, OnWebsite, Steps } from '../../../../src/parts';
import { goTo, pathTo, playing, type PlayingProps } from '../../../../src/playing';
import { C, clueSteps } from '../../../../src/shared';
import { needsWebsite } from '../../../../src/supported';
import { Button, Card, H1, Notice, P, Small } from '../../../../src/ui';

export default playing(Challenge);

function Challenge({ play, state: { hunt, st } }: PlayingProps) {
  // Decided once, on arrival: once solved the puzzle stays up, as its word may be the answer to type.
  const [stop] = useState(() => (st.stop?.challenge && (st.found || st.stop.type === 'Mini-game') && !st.challengeDone ? st.stop : null));
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onDone = useCallback((proof: C.Proof) => {
    if (!stop) return;
    const r = play.challenge(proof);
    const ok = r.kind === 'solved' || r.kind === 'cleared';
    void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    if (!ok) {
      setMsg({ ok: false, text: ('reason' in r && r.reason) || 'That didn’t work. Try again.' });
      setAttempt((a) => a + 1);
    } else if (r.kind === 'cleared' && stop.answer && stop.type !== 'Lockbox') {
      setMsg(null);
      setAsking(true);
    } else {
      setMsg({ ok: true, text: r.kind === 'solved' ? `Solved! ${stop.name} done.` : stop.type === 'Lockbox' ? 'Unlocked! Now open the cryptex.' : 'Unlocked! One more step on the clue screen.' });
      timer.current = setTimeout(() => goTo(play.slug, r.kind === 'solved' ? 'done' : stop.type === 'Lockbox' ? 'finale' : 'clue'), 1200);
    }
  }, [play, stop]);

  if (!stop) return <Redirect href={pathTo(play.slug, 'clue')} />;
  const c = stop.challenge!;
  const Game = GAMES[c.kind];
  const website = needsWebsite(hunt, stop);
  return (
    <>
      <Card>
        <Small>{C.challengeName(c.kind)}</Small>
        <H1>{c.title}</H1>
        <P>{c.prompt}</P>
        {Game ? <Game key={attempt} challenge={c} seedKey={stop.code} onDone={onDone} /> : <OnWebsite play={play} what={website ?? 'this mini-game'} />}
        {asking && (
          <>
            <Steps steps={clueSteps(hunt, stop, { found: true, challengeDone: true })} />
            {!!stop.instruction && <Notice>{stop.instruction}</Notice>}
            <AnswerBox play={play} stop={stop} onSolved={() => goTo(play.slug, 'done')} />
          </>
        )}
        {msg && <Notice kind={msg.ok ? 'ok' : 'error'}>{msg.text}</Notice>}
      </Card>
      <Button kind="plain" title="Back to my clue" onPress={() => goTo(play.slug, 'clue')} />
    </>
  );
}

import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { AnswerBox, OnWebsite, PhaseClosed } from '../../../../src/parts';
import { useNow } from '../../../../src/game';
import { goTo, playing, type PlayingProps } from '../../../../src/playing';
import { E, lockType } from '../../../../src/shared';
import { needsWebsite } from '../../../../src/supported';
import { Button, Card, Field, H1, H2, Notice, P, Row } from '../../../../src/ui';

export default playing(Finale);

function Finale({ play, state: { hunt, st } }: PlayingProps) {
  const now = useNow(5000);
  const [combo, setCombo] = useState('');
  const [error, setError] = useState('');
  const lock = E.physicalLock(hunt); // a real lock, or null for the one on this screen
  const name = E.lockName(hunt);
  const word = E.finaleOpensWithWord(hunt); // letter wheels rather than numbers
  const slots = E.digitSlots(hunt);
  const pieces = word ? st.letters.map((l) => ({ label: l.stop.name, value: l.letter }))
    : slots.map(({ s, i }) => ({ label: s.name, value: st.digits.find((d) => d.stop.id === s.id)?.digit ?? '?', i }));
  const length = word ? hunt.stops.filter(E.hasLetter).length : slots.length;
  const here = st.index === E.finaleIndex(hunt);
  const phase = here ? E.phaseBlock(hunt, st.stop, play.clock === null ? null : now) : null;
  const website = st.stop && needsWebsite(hunt, st.stop);

  const back = <Button kind="plain" title={st.finished ? 'Back to the hunt' : 'Back to my clue'} onPress={() => goTo(play.slug, 'clue')} />;
  if (st.finished) return <><H1>It’s open!</H1><P>{hunt.prize}</P>{back}</>;
  if (!here) return <><H1>Not yet</H1><P>Finish the other checkpoints first. You’re on checkpoint {st.index + 1}.</P>{back}</>;
  if (website) return <><OnWebsite play={play} what={website} />{back}</>;

  const tryIt = () => {
    const r = play.finale(combo.trim().toUpperCase());
    void Haptics.notificationAsync(r.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    setError(r.ok ? '' : r.reason ?? 'Not quite.');
  };
  const code = word ? `your ${length} letters, unscrambled into a word` : `your ${length} digits, in the order below`;
  return (
    <>
      <H1>{lock ? `Open the real ${name}` : 'Open the cryptex'}</H1>
      <P>
        {lock ? `Set the real ${name} to ${code}. ${lock.finish === 'code' ? 'Once it’s open, enter the same code here to record your finish.' : lock.finish === 'word' ? 'Once it’s open, type the word you find inside.' : 'Once it’s open, show the host: they’ll mark you finished.'}` : `Enter ${code}.`}
      </P>
      <Card>
        <H2>{word ? 'Your letters' : 'Your digits'}</H2>
        {pieces.map((p, i) => <Row key={i}><P style={{ flex: 1 }}>{i + 1}. {p.label}</P><P style={{ fontWeight: '700' }}>{p.value}</P></Row>)}
      </Card>
      {phase ? <PhaseClosed block={phase} now={now} /> : lock?.finish === 'word' ? (
        <Card>
          <H2>The word inside the {lockType(lock).inside}</H2>
          <AnswerBox play={play} stop={st.stop!} onSolved={() => undefined} />
        </Card>
      ) : lock?.finish === 'host' ? <Notice>This screen updates when the host marks your team finished.</Notice> : (
        <Card>
          <Field label={word ? 'Your word' : 'Your code'} value={combo} onChangeText={(t) => { setCombo(t); setError(''); }} keyboardType={word ? 'default' : 'number-pad'} autoCapitalize="characters" maxLength={length} style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center' }} />
          <Button kind="brass" title={lock ? 'Record our finish' : 'Try it'} disabled={combo.trim().length < length} onPress={tryIt} />
          {!!error && <Notice kind="error">{error}</Notice>}
        </Card>
      )}
      {back}
    </>
  );
}

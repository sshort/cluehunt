import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { AnswerBox, PhaseClosed } from '../../../../src/parts';
import { useNow } from '../../../../src/game';
import { goTo, playing, type PlayingProps } from '../../../../src/playing';
import { E, lockType } from '../../../../src/shared';
import { fx } from '../../../../src/sound';
import { Button, Card, Field, H1, H2, Notice, P, Row, useColours } from '../../../../src/ui';

export default playing(Finale, { celebrate: ({ st, team }) => (st.finished ? { id: `${team.id}:${team.session}:finish`, big: true } : null) });

function Finale({ play, state: { hunt, st } }: PlayingProps) {
  const now = useNow(5000);
  const c = useColours();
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
  // A second lock on the box: the first team here opens the lock above, the rest a combination lock.
  const race = play.race;
  const deciding = !!race?.checking && !st.finished;
  const second = race?.lock === 'second';
  const [padlock, setPadlock] = useState<{ code: string; combo: string } | null>(null);
  useEffect(() => {
    if (!deciding) return;
    void play.sync();
    const t = setInterval(() => void play.sync(), 5000);
    return () => clearInterval(t);
  }, [deciding, play]);

  const back = <Button kind="plain" title={st.finished ? 'Back to the hunt' : 'Back to my clue'} onPress={() => goTo(play.slug, 'clue')} />;
  if (st.finished) return <><H1>{race ? 'The box is open!' : 'It’s open!'}</H1><P>{hunt.prize}</P>{back}</>;
  if (!here) return <><H1>Not yet</H1><P>Finish the other checkpoints first. You’re on checkpoint {st.index + 1}.</P>{back}</>;

  const finish = (code: string) => {
    const r = play.finale(code.trim().toUpperCase());
    fx(r.ok ? 'fanfare' : 'fail');
    setError(r.ok ? '' : r.reason ?? 'Not quite.');
  };
  const getCode = () => {
    const found = play.secondLockCode(combo);
    fx(found ? 'step' : 'fail');
    if (found) setPadlock({ code: found, combo });
    setError(found ? '' : word ? 'Not quite. Try your letters in another order.' : 'Not quite. Check the order of your digits.');
  };
  const code = word ? `your ${length} letters, unscrambled into a word` : `your ${length} digits, in the order below`;
  const then = lock?.finish === 'word' ? 'Once it’s open, type the word you find inside.' : 'Once it’s open, show the host: they’ll mark you finished.';
  const lead = !lock ? `Enter ${code}.`
    : deciding ? 'Checking which lock is yours… This needs signal: if it takes long, move to where you have some.'
    : !second ? `${!race ? '' : race.chosen ? `The ${name} is yours! ` : `You’re first: the ${name} is yours! `}Set the real ${name} to ${code}. ${lock.finish === 'code' ? 'Once it’s open, enter the same code here to record your finish.' : then}`
    : padlock ? `${padlock.code.includes('-') ? 'Dial' : 'Set'} the combination lock on the box to this. ${lock.finish === 'code' ? 'Once it’s open, record your finish.' : then}`
    : `${race?.first ?? 'Another team'} ${race?.chosen ? 'has' : 'got here first and has'} the ${name}, but there’s another way in. ${word ? 'Unscramble your letters and enter the word' : `Enter ${code},`} to get the code for the combination lock.`;
  return (
    <>
      <H1>{deciding ? 'Open the box' : second ? 'Open the combination lock' : lock ? `Open the real ${name}` : 'Open the cryptex'}</H1>
      <P>{lead}</P>
      {second && !deciding && padlock && (
        <Card>
          <P style={{ textAlign: 'center' }}>The combination</P>
          <Text accessibilityLabel={E.secondLockCodeText(padlock.code)} adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 40, fontWeight: '700', textAlign: 'center', letterSpacing: padlock.code.includes('-') ? 2 : 10, color: c.ink }}>{E.secondLockCodeText(padlock.code)}</Text>
        </Card>
      )}
      <Card>
        <H2>{word ? 'Your letters' : 'Your digits'}</H2>
        {pieces.map((p, i) => <Row key={i}><P style={{ flex: 1 }}>{i + 1}. {p.label}</P><P style={{ fontWeight: '700' }}>{p.value}</P></Row>)}
      </Card>
      {phase ? <PhaseClosed block={phase} now={now} /> : deciding ? null : second && padlock && lock?.finish === 'code' ? (
        <>
          <Button kind="brass" title="Record our finish" onPress={() => finish(padlock.combo)} />
          {!!error && <Notice kind="error">{error}</Notice>}
        </>
      ) : lock?.finish === 'word' && (!second || padlock) ? (
        <Card>
          <H2>The word inside the {race ? 'box' : lockType(lock).inside}</H2>
          <AnswerBox play={play} stop={st.stop!} onSolved={() => undefined} />
        </Card>
      ) : lock?.finish === 'host' && (!second || padlock) ? <Notice>This screen updates when the host marks your team finished.</Notice> : (
        <Card>
          <Field label={word ? 'Your word' : 'Your code'} value={combo} onChangeText={(t) => { setCombo(t); setError(''); }} keyboardType={word ? 'default' : 'number-pad'} autoCapitalize="characters" maxLength={length} style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center' }} />
          <Button kind="brass" title={second ? 'Get the combination' : lock ? 'Record our finish' : 'Try it'} disabled={combo.trim().length < length} onPress={() => (second ? getCode() : finish(combo))} />
          {!!error && <Notice kind="error">{error}</Notice>}
        </Card>
      )}
      {back}
    </>
  );
}

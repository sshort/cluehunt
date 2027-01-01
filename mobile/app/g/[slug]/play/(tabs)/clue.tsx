import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { Play } from '../../../../../src/core/play';
import { useNow } from '../../../../../src/game';
import { AnswerBox, ClueText, describe, OnWebsite, PhaseClosed, screenAfter, Steps } from '../../../../../src/parts';
import { goTo, pathTo, playing, type PlayingProps, type Screen } from '../../../../../src/playing';
import { clueSteps, E, featuresOf, findItText, missionLine, piecesTitle, playerHelpChoices } from '../../../../../src/shared';
import { needsWebsite, websiteOnly } from '../../../../../src/supported';
import { Button, Card, Field, H1, H2, Notice, P, Row, Small, useColours } from '../../../../../src/ui';

export default playing(Clue, { tabs: true });

function Clue({ play, state: { hunt, session, st, team } }: PlayingProps) {
  const now = useNow(1000);
  const f = featuresOf(hunt);
  const stop = st.stop;
  const missing = websiteOnly(hunt);
  const mission = missionLine(hunt);

  // Waiting for the Games Master's check: once they approve, show what the checkpoint gave.
  const waited = useRef<string | null>(null);
  useEffect(() => {
    if (st.awaiting) waited.current = st.awaiting.stopId;
    else if (waited.current) {
      const approved = st.solved.at(-1)?.stopId === waited.current;
      waited.current = null;
      if (approved) router.push(pathTo(play.slug, 'done'));
    }
  }, [st, play]);

  const slots = E.digitSlots(hunt);
  const letters = hunt.mysteryWord ? hunt.stops.filter(E.hasLetter).length : 0;
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <P style={{ fontWeight: '600', flexShrink: 1 }}>{st.finished ? 'Finished' : `Checkpoint ${E.stopLabel(hunt, st.index)} of ${hunt.stops.length}`} · {team.name}</P>
        <P style={{ fontWeight: '600' }}>{E.fmtDuration(E.elapsedMs(st, now))} · {st.score} pts</P>
      </Row>
      {mission && !st.finished && <Small>{mission}</Small>}
      {letters > 0 && <Pieces title={E.finaleOpensWithWord(hunt) ? piecesTitle(hunt) : E.mysteryTitle(hunt)} have={Array.from({ length: letters }, (_, i) => st.letters[i]?.letter)} />}
      {f.cryptex && slots.length > 0 && <Pieces title={piecesTitle(hunt)} have={slots.map(({ s }) => st.digits.find((d) => d.stop.id === s.id)?.digit)} />}
      {missing.length > 0 && !st.solved.length && (
        <Notice>{`This trial app can’t play all of this hunt yet. It’s missing: ${missing.join('; ')}. You can switch to the website when you get there.`}</Notice>
      )}

      {!st.started ? (
        <Card>
          <H1>Almost time</H1>
          <P>{E.eventDay(hunt, play.view.live.events).waves ? `You’re in wave ${team.wave}. The Games Master will start it soon` : 'The Games Master will start the hunt soon'}; your first clue appears here by itself.</P>
        </Card>
      ) : st.finished ? (
        <Card>
          <H1>You did it!</H1>
          <P>{hunt.prize}</P>
          <Small>Finished in {E.fmtDuration(E.elapsedMs(st, now))} with {st.score} pts and {st.hintsUsed} hints.</Small>
        </Card>
      ) : stop ? (
        <CurrentClue key={stop.id} play={play} state={{ hunt, session, st, team, player: play.me!.player }} now={now} />
      ) : null}

      {f.hints && stop && st.started && !st.finished && (
        <Card>
          <H2>Hints</H2>
          {stop.hints.map((h, i) => (
            <Row key={i}>
              <Small style={{ width: 48, fontWeight: '600' }}>Hint {i + 1}</Small>
              {i < st.hintsShown ? <P style={{ flex: 1 }}>{h}</P> : (
                <>
                  <Small style={{ flex: 1 }}>{hunt.scoring.hintCosts[i] ? `−${hunt.scoring.hintCosts[i]} pts` : 'Free'}</Small>
                  <Button small kind="outline" title="Reveal" disabled={i !== st.hintsShown || !!E.blockReason(st, session)} onPress={() => play.hint()} />
                </>
              )}
            </Row>
          ))}
        </Card>
      )}
      {!st.finished && <Help play={play} started={st.started} type={stop?.type} asked={!!st.helpAt} />}
      <Button kind="plain" small title="Change player or leave the hunt" onPress={() => router.push(`/g/${play.slug}/join`)} />
    </>
  );
}

function CurrentClue({ play, state: { hunt, session, st }, now }: PlayingProps & { now: number }) {
  const stop = st.stop!;
  const f = featuresOf(hunt);
  const [again, setAgain] = useState(false);
  const isFinale = st.index === E.finaleIndex(hunt);
  const steps = clueSteps(hunt, stop, st);
  const midway = !st.awaiting && steps.some((s) => s.isDone); // the next step leads; the clue folds away
  const phase = E.phaseBlock(hunt, stop, play.clock === null ? null : now);
  const blocked = E.blockReason(st, session) ?? phase?.message ?? null;
  const website = needsWebsite(hunt, stop);
  const open = (screen: Screen) => (screen === 'scan' ? goTo(play.slug, screen) : router.push(pathTo(play.slug, screen)));
  const solved = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    open('done');
  };

  const next = () => {
    if (st.awaiting) {
      return (
        <Notice>
          <H2>Solved! Now show the Games Master</H2>
          <P>They check this one before you move on. Your next clue appears here as soon as they approve it.</P>
          {!!stop.instruction && <P>{stop.instruction}</P>}
        </Notice>
      );
    }
    const game = stop.challenge && !st.challengeDone && (st.found || stop.type === 'Mini-game');
    // Photo and Sight checkpoints can still be reached with their printed or backup code.
    if (website && (game || isFinale || stop.type === 'Photo' || stop.type === 'Sight') && !(st.found && st.challengeDone && !isFinale)) {
      const typed = !game && !isFinale && !st.found;
      return <><OnWebsite play={play} what={website} />{typed && <Button kind="outline" title="I have its code" onPress={() => open('scan')} />}</>;
    }
    if (game) return <Button kind="brass" title={`${stop.type === 'Mini-game' ? 'Play' : 'Solve'}: ${stop.challenge!.title}`} disabled={!!blocked} onPress={() => open('challenge')} />;
    if (isFinale && !(stop.challenge && !st.found)) {
      return (
        <>
          {!!stop.instruction && <Notice>{stop.instruction}</Notice>}
          <Button kind="brass" title={E.physicalLock(hunt) ? `Your ${E.finaleOpensWithWord(hunt) ? 'letters' : 'digits'} for the ${E.lockName(hunt)}` : 'Open the cryptex'} onPress={() => open('finale')} />
        </>
      );
    }
    if ((st.found || stop.type === 'Clue') && stop.answer) {
      return (
        <>
          {!!stop.instruction && <Notice>{stop.instruction}</Notice>}
          <AnswerBox play={play} stop={stop} blocked={!!blocked} onSolved={solved} />
        </>
      );
    }
    if (stop.type === 'Live staff' || stop.type === 'Hidden cache') {
      return (
        <>
          {!!stop.instruction && <Notice>{stop.instruction}</Notice>}
          <CodeBox play={play} staff={stop.type === 'Live staff'} blocked={!!blocked} open={open} />
        </>
      );
    }
    return <Button title={findItText(f, stop)} onPress={() => open('scan')} />;
  };

  return (
    <Card>
      <H1>{st.found ? stop.name : isFinale ? 'The final clue' : `Clue ${st.index + 1}`}</H1>
      {!st.awaiting && <Steps steps={steps} />}
      {midway && <Button kind="plain" small title={again ? 'Hide the clue' : 'Read the clue again'} onPress={() => setAgain(!again)} />}
      {(!midway || again) && <ClueText text={stop.clue} />}
      {st.sentBack && !st.awaiting && <Notice kind="error">{`Sent back by the Games Master. ${st.sentBack.reason || 'Finish this checkpoint, then solve it again.'}`}</Notice>}
      {next()}
      {phase ? <PhaseClosed block={phase} now={now} /> : blocked && !st.awaiting && <Notice kind="error">{blocked}</Notice>}
    </Card>
  );
}

/** Found by a word or code rather than a card to scan: type it here. */
function CodeBox({ play, staff, blocked, open }: { play: Play; staff: boolean; blocked: boolean; open: (s: Screen) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const go = () => {
    if (!code.trim()) return;
    const r = play.scan(code);
    const d = describe(r);
    if (!d.ok) return setError(r.kind !== 'unknown' ? d.text : staff ? 'That isn’t the password. Ask the staff member for it, or message the Games Master.' : 'That isn’t it. Check the code inside the cache.');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const next = screenAfter(r);
    if (next !== 'clue') open(next);
  };
  return (
    <>
      <Field label={staff ? 'Password from the staff member' : 'Code from inside'} value={code} onChangeText={(t) => { setCode(t.toUpperCase()); setError(''); }} autoCapitalize="characters" returnKeyType="go" onSubmitEditing={go} />
      <Button title="Go" disabled={!code.trim() || blocked} onPress={go} />
      {!staff && <Button kind="plain" small title="Or scan its QR code" onPress={() => open('scan')} />}
      {!!error && <Notice kind="error">{error}</Notice>}
    </>
  );
}

/** Digits or letters found so far, with a ? for each still to find. */
function Pieces({ title, have }: { title: string; have: (string | number | undefined)[] }) {
  const c = useColours();
  return (
    <View accessible accessibilityLabel={`${title}: ${have.map((h) => h ?? 'not found').join(', ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <Small>{title}</Small>
      {have.map((h, i) => (
        <View key={i} style={{ minWidth: 30, height: 34, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: h === undefined ? 'transparent' : c.warn, alignItems: 'center', justifyContent: 'center' }}>
          <P style={{ fontWeight: '700' }}>{h ?? '?'}</P>
        </View>
      ))}
    </View>
  );
}

function Help({ play, started, type, asked }: { play: Play; started: boolean; type?: Parameters<typeof playerHelpChoices>[1]; asked: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open) return <Button kind="plain" small title={asked ? 'Help requested · send another message' : started ? 'Stuck or something missing? Message the Games Master' : 'Question before you start? Message the Games Master'} onPress={() => setOpen(true)} />;
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {playerHelpChoices(started, type).map((c) => <Button key={c} small kind="outline" title={c} onPress={() => setText(c)} />)}
      </View>
      <Field label="Message the Games Master" value={text} onChangeText={setText} multiline maxLength={500} placeholder="Pick a reason above or describe what happened" />
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button small kind="plain" title="Cancel" onPress={() => setOpen(false)} />
        <Button small title="Send" disabled={!text.trim()} onPress={() => { play.help(text.trim()); setText(''); setOpen(false); }} />
      </Row>
    </Card>
  );
}

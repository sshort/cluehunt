import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { teamMark } from '../../../../../src/core/standings';
import { SITE } from '../../../../../src/game';
import { setLook, useLook, type Look } from '../../../../../src/look';
import { RejoinCode } from '../../../../../src/parts';
import { playing, type PlayingProps } from '../../../../../src/playing';
import { E } from '../../../../../src/shared';
import { setSoundOn, useSoundOn } from '../../../../../src/sound';
import { TeamBadge } from '../../../../../src/Standings';
import { Button, Card, Choice, H1, H2, Notice, P, Row, Small } from '../../../../../src/ui';
import { VenuePlan } from '../../../../../src/VenuePlan';

export default playing(About, { tabs: true });

function About({ play, state: { hunt, team, player } }: PlayingProps) {
  const look = useLook();
  const sound = useSoundOn();
  const theirs = E.PLAYER_THEMES.find(([v]) => v === E.playerThemeOf(hunt))![1];
  const looks: [Look, string][] = [['hunt', `The hunt’s (${theirs})`], ...E.PLAYER_THEMES.map(([v, label]): [Look, string] => [v, label])];
  return (
    <>
      <H1>{hunt.title}</H1>
      <Small>{E.dayLine(E.eventDay(hunt, play.view.live.events), hunt.venue)}</Small>
      <Card>
        <Row>
          <TeamBadge mark={teamMark(hunt, team)} />
          <P style={{ flex: 1 }}>You’re playing as {player.name}{team.name !== player.name ? ` on ${team.name}` : ''}.</P>
        </Row>
        <RejoinCode code={team.code} />
      </Card>
      <VenuePlan hunt={hunt} />
      <Card>
        <H2>Screen</H2>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {looks.map(([v, label]) => <Button key={v} small kind={look === v ? 'main' : 'outline'} title={label} onPress={() => setLook(v)} />)}
        </View>
        <Small>Outdoor is easiest to read in sunshine; Indoor is dark, for dim rooms. Only this phone changes.</Small>
      </Card>
      <Card>
        <H2>Sounds</H2>
        <Choice<'on' | 'off'> value={sound ? 'on' : 'off'} onChange={(v) => setSoundOn(v === 'on')} options={[['on', 'On'], ['off', 'Off']]} />
        <Small>Your phone’s own silent switch and vibration setting work too.</Small>
      </Card>
      <Leave play={play} code={team.code} />
      <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        {([['Help', 'help'], ['About Cluehunt', 'about'], ['Privacy', 'privacy']] as const).map(([title, page]) => <Button key={page} kind="plain" small title={title} onPress={() => void Linking.openURL(`${SITE}/${page}`)} />)}
      </Row>
      <Small style={{ textAlign: 'center' }}>App version {Constants.expoConfig?.version}</Small>
    </>
  );
}

function Leave({ play, code }: { play: PlayingProps['play']; code?: string }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const leave = async () => {
    setBusy(true);
    const stuck = await play.leave();
    setBusy(false);
    if (stuck) setError(stuck); // otherwise every playing screen sends them back to joining by itself
  };
  return (
    <Card>
      <H2>Leave this hunt</H2>
      {!sure ? (
        <>
          <Small>Stop playing on this phone, for example to hand it to someone else. Your team keeps its progress.</Small>
          <Button kind="outline" small title="Leave…" onPress={() => setSure(true)} />
        </>
      ) : (
        <>
          <P>{code && !code.startsWith('SOLO') ? `To carry on later, you’ll need your team code ${code}.` : 'To carry on later, join again with the same name and the starter key.'} Leave the hunt on this phone?</P>
          <Row>
            <View style={{ flex: 1 }}><Button small kind="outline" title="Stay" disabled={busy} onPress={() => { setSure(false); setError(''); }} /></View>
            <View style={{ flex: 1 }}><Button small title={busy ? 'Leaving…' : 'Leave'} disabled={busy} onPress={() => void leave()} /></View>
          </Row>
        </>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
    </Card>
  );
}

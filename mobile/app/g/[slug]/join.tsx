import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { JoinBody } from '../../../src/core/api';
import { isSoloCode } from '../../../src/core/play';
import { pendingTag, rememberLast, useGame } from '../../../src/game';
import { openPage } from '../../../src/InfoLinks';
import { PermissionsCard, useCamera, useLocation } from '../../../src/permissions';
import { Scanner } from '../../../src/Scanner';
import { E, featuresOf, readJoinScan } from '../../../src/shared';
import { Button, Card, Choice, Field, H1, H2, Notice, P, Page, Small } from '../../../src/ui';

type Mode = JoinBody['mode'];

export default function Join() {
  const play = useGame();
  const hunt = play.hunt!;
  const f = featuresOf(hunt);
  const params = useLocalSearchParams<{ key?: string; team?: string }>();
  const out = play.view.live.signedOut;
  const [key, setKey] = useState((params.key ?? '').toUpperCase());
  const [name, setName] = useState(out?.name ?? '');
  const [teamCode, setTeamCode] = useState((params.team ?? (out && !isSoloCode(out.code) ? out.code : '')).toUpperCase());
  const [mode, setMode] = useState<Mode>(() => isSoloCode(params.team ?? '') ? 'rejoin' : params.team ? (f.teams ? 'team' : 'solo') : out ? (isSoloCode(out.code) ? 'solo' : 'rejoin') : f.teams ? 'team' : 'solo');
  const [switching, setSwitching] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sameName, setSameName] = useState('');
  const [busy, setBusy] = useState(false);
  const camera = useCamera();
  const location = useLocation();
  const needs = E.deviceNeeds(hunt);
  const me = play.me;

  const begin = async (extra: Partial<JoinBody> = {}) => {
    setError('');
    setSameName('');
    if (f.starterKey && mode !== 'rejoin' && E.normalizeCode(key).length < 4) return setError('Enter the 4-letter starter key, or scan the starter card. No key? Ask the Games Master.');
    if (mode !== 'solo' && !teamCode.trim()) return setError('Type your team code from your table card.');
    setBusy(true);
    const r = await play.join({ name, mode, teamCode, starterKey: key, ...extra });
    setBusy(false);
    if (!r.ok) return r.sameName ? setSameName(name.trim()) : setError(r.error);
    rememberLast(play.slug);
    const tag = pendingTag.take(play.slug);
    router.replace(tag ? `/g/${play.slug}/t/${encodeURIComponent(tag)}` : `/g/${play.slug}/play/clue`);
  };

  const onScan = (text: string) => {
    const r = readJoinScan(text, play.slug);
    if (r.kind === 'key') {
      setKey(r.key);
      setNote('Starter key filled in.');
      setScanning(false);
    } else if (r.kind === 'team') {
      setTeamCode(r.code);
      setMode(isSoloCode(r.code) ? 'rejoin' : f.teams ? 'team' : mode);
      setNote('Your code is filled in.');
      setScanning(false);
    } else if (r.kind === 'tag') {
      pendingTag.keep(play.slug, r.code);
      setNote(`That’s the card for a checkpoint (${r.code}). Join first and it opens straight after.`);
    } else {
      setNote(r.kind === 'join' ? 'That’s the join QR, and you’re already here. Now scan the starter card, or type the 4-letter key.'
        : r.kind === 'other-hunt' ? 'That QR is for a different hunt.' : 'That QR isn’t a starter card. Scan the one with the starter key, or type the 4 letters.');
    }
  };

  if (me && !switching) {
    const leave = async () => {
      setBusy(true);
      setError((await play.leave()) ?? '');
      setBusy(false);
    };
    return (
      <Page>
        <H1>{hunt.title}</H1>
        <Card>
          <P>You’re playing as {me.player.name}{me.team.name !== me.player.name ? ` on ${me.team.name}` : ''}. Your progress is saved.</P>
          <Button title="Continue the hunt" onPress={() => router.replace(`/g/${play.slug}/play/clue`)} />
        </Card>
        {!!error && <Notice kind="error">{error}</Notice>}
        <Button kind="plain" title="Join as someone else" disabled={busy} onPress={() => setSwitching(true)} />
        <Button kind="plain" title="Leave this hunt" disabled={busy} onPress={() => void leave()} />
      </Page>
    );
  }

  const canChoose = f.teams && mode !== 'rejoin' && (!hunt.young || hunt.assignsTeams);
  return (
    <Page>
      <H1>{hunt.title}</H1>
      <Small>{E.dayLine(E.eventDay(hunt, play.view.live.events), hunt.venue)}</Small>
      {me && <Notice>{`This phone is playing as ${me.player.name}. Joining makes a new player here.`}</Notice>}
      {out && !me && (
        <Notice>{`This phone was signed out of the hunt as ${out.name}, maybe because you carried on somewhere else. ${isSoloCode(out.code) ? 'Enter the starter key with the same name to carry on here.' : 'Your team code is filled in below.'}`}</Notice>
      )}
      <Card>
        <Field label={hunt.young ? 'Your nickname' : 'Your name'} value={name} onChangeText={setName} placeholder={hunt.young ? 'e.g. Captain Fox' : 'e.g. Auntie Pat'} maxLength={60} autoComplete="off" />
        {hunt.young && <Small>Make one up. Don’t use your full name: other teams can see it.</Small>}
        {canChoose && <Choice<Mode> value={mode} onChange={setMode} options={[['team', 'Join a team'], ['solo', hunt.assignsTeams ? 'No team code' : 'Play solo']]} />}
        {mode === 'solo' && hunt.assignsTeams && <Small>The Games Master will put you in a team before you start.</Small>}
        {mode !== 'solo' && <Field label={mode === 'rejoin' ? 'Your code' : 'Team code'} value={teamCode} onChangeText={(t) => setTeamCode(t.toUpperCase())} autoCapitalize="characters" placeholder="On your table card" />}
        {f.starterKey && mode !== 'rejoin' && <Field label="Starter key (4 letters)" value={key} onChangeText={(t) => setKey(t.toUpperCase())} autoCapitalize="characters" maxLength={4} placeholder="Ask the Games Master" />}
        {scanning && <Scanner onCode={onScan} />}
        <Button kind="outline" title={scanning ? 'Close the camera' : 'Scan your starter card'} onPress={() => setScanning(!scanning)} />
        {!!note && <Small>{note}</Small>}
      </Card>
      <PermissionsCard camera={needs.camera ? camera : undefined} location={needs.location || hunt.trackTeams ? location : undefined} shared={hunt.trackTeams} />
      {hunt.trackTeams && <Notice>For safety, this hunt shares where each team is with the Games Master while you play: about once a minute, only while the app is open, and never with other teams.</Notice>}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!sameName && (
        <Card>
          <H2>Are you the {sameName} already playing?</H2>
          <P>If it’s you, carry on here with your progress. Your other phone or browser stops playing.</P>
          <Button title="Yes, that’s me: carry on" disabled={busy} onPress={() => void begin({ carryOn: true })} />
          <Button kind="outline" title={`No, I’m a different ${sameName}`} disabled={busy} onPress={() => void begin({ newPlayer: true })} />
        </Card>
      )}
      <Small style={{ textAlign: 'center' }}>By joining you agree to the terms of use: be kind, and keep names and messages clean.</Small>
      <Button title={busy ? 'Joining…' : mode === 'rejoin' ? 'Carry on' : 'Begin the hunt'} disabled={busy} onPress={() => void begin()} />
      {(mode === 'rejoin' || f.teams) && (
        <Button kind="plain" title={mode === 'rejoin' ? 'New here? Join the hunt' : 'Changed phone? Carry on with your team code'} onPress={() => { setMode(mode === 'rejoin' ? (f.teams ? 'team' : 'solo') : 'rejoin'); setError(''); }} />
      )}
      <Small>Join while you have signal or Wi-Fi. The hunt is then saved on this phone, so it works in spots with no signal.</Small>
      <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' }}>
        <Button kind="plain" small title="Terms of use" onPress={() => openPage('terms')} />
        <Button kind="plain" small title="How we use your details" onPress={() => openPage('privacy')} />
      </View>
    </Page>
  );
}

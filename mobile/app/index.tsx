// Which hunt? Carry on with the last one, type a code, or scan the invitation.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ApiFailure, playApi } from '../src/core/api';
import type { Play } from '../src/core/play';
import { lastPlay, SITE } from '../src/game';
import { InfoLinks } from '../src/InfoLinks';
import { Scanner } from '../src/Scanner';
import { parseGameLink, readJoinScan } from '../src/shared';
import { Button, Card, Field, H1, H2, Notice, P, Page, Small } from '../src/ui';

export default function Home() {
  const [last, setLast] = useState<Play | null>(null);
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => setLast(lastPlay()), []));

  const find = async (text: string) => {
    if (busy || !text.trim()) return;
    setError('');
    const link = parseGameLink(text);
    if (link) {
      const r = readJoinScan(text, link.slug);
      setScanning(false);
      if (r.kind === 'tag') return router.push({ pathname: '/g/[slug]/t/[code]', params: { slug: link.slug, code: r.code } });
      return router.push({ pathname: '/g/[slug]/join', params: { slug: link.slug, ...(r.kind === 'key' ? { key: r.key } : r.kind === 'team' ? { team: r.code } : {}) } });
    }
    setBusy(true);
    try {
      const r = await playApi(SITE).lookup(text.trim().replace(/^STARTER[-:/ ]?/i, ''));
      setScanning(false);
      router.push({ pathname: '/g/[slug]/join', params: { slug: r.slug, ...(r.teamCode ? { team: r.teamCode } : {}), ...(r.starterKey ? { key: r.starterKey } : {}) } });
    } catch (err) {
      setError(err instanceof ApiFailure && err.status ? err.message : 'No signal right now. Find signal or Wi-Fi to join a hunt.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <H1>Cluehunt</H1>
      {last && (
        <Card>
          <H2>{last.hunt?.title ?? 'Your hunt'}</H2>
          <P>You’re playing as {last.me?.player.name}.</P>
          <Button title="Continue the hunt" onPress={() => router.push(`/g/${last.slug}/play/clue`)} />
        </Card>
      )}
      <Card>
        <H2>{last ? 'Join another hunt' : 'Join a hunt'}</H2>
        <Field label="Starter key or team code" value={code} onChangeText={(t) => { setCode(t); setError(''); }} autoCapitalize="characters" placeholder="On your invitation or table card" returnKeyType="go" onSubmitEditing={() => void find(code)} />
        <Button title={busy ? 'Looking…' : 'Find the hunt'} disabled={busy || !code.trim()} onPress={() => void find(code)} />
        {scanning ? <Scanner onCode={(t) => void find(t)} paused={busy} /> : null}
        <Button kind="outline" title={scanning ? 'Close the camera' : 'Scan the QR code instead'} onPress={() => setScanning(!scanning)} />
        {!!error && <Notice kind="error">{error}</Notice>}
      </Card>
      <Small>No code? Ask whoever is running your hunt: they’re the Games Master.</Small>
      <Card>
        <H2>Just looking?</H2>
        <P>The demo is a short hunt you can play from your chair.</P>
        <Button kind="outline" title="Try the demo hunt" disabled={busy} onPress={() => void find('DEMO')} />
      </Card>
      <InfoLinks />
    </Page>
  );
}

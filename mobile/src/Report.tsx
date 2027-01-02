// On the About tab: report a problem, and delete your own details.
import { useState } from 'react';
import { View } from 'react-native';
import { REPORT_MAX } from '../../src/shared/reports';
import type { Play } from './core/play';
import { hideName } from './hidden';
import { Button, Card, Field, H2, Notice, P, Row, Small } from './ui';

export function ReportCard({ play }: { play: Play }) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const { players } = play.view.live;
  const me = play.me?.player.id;
  const others = players.filter((p) => p.id !== me).sort((a, b) => a.name.localeCompare(b.name));
  const send = async () => {
    setBusy(true);
    setError('');
    const wrong = await play.report(text.trim(), who?.id);
    setBusy(false);
    if (wrong) return setError(wrong);
    if (who) hideName(play.slug, who.id);
    setSent(`Thank you. The Games Master and whoever runs Cluehunt have been told.${who ? ' Their name is hidden on this phone.' : ''}`);
    setOpen(false);
    setWho(null);
    setText('');
  };
  return (
    <Card>
      <H2>Something wrong?</H2>
      {!open ? (
        <>
          <Small>Report an offensive name, a message, or someone spoiling the hunt.</Small>
          <Button kind="outline" small title="Report a problem" onPress={() => { setOpen(true); setSent(''); }} />
        </>
      ) : (
        <>
          {others.length > 0 && (choosing ? (
            <>
              <P>Who is it about?</P>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button small kind="outline" title="Nobody in particular" onPress={() => { setWho(null); setChoosing(false); }} />
                {others.map((p) => <Button key={p.id} small kind="outline" title={p.name} onPress={() => { setWho(p); setChoosing(false); }} />)}
              </View>
            </>
          ) : <Row><P style={{ flex: 1 }}>{who ? `About ${who.name}` : 'Is it about another player?'}</P><Button small kind="outline" title={who ? 'Change' : 'Choose who'} onPress={() => setChoosing(true)} /></Row>)}
          <Field label="What’s wrong?" value={text} onChangeText={setText} maxLength={REPORT_MAX} multiline />
          <Small>The Games Master and whoever runs Cluehunt see this, with your name. Nobody else does.</Small>
          <Row>
            <View style={{ flex: 1 }}><Button small kind="outline" title="Cancel" disabled={busy} onPress={() => { setOpen(false); setError(''); }} /></View>
            <View style={{ flex: 1 }}><Button small title={busy ? 'Sending…' : 'Send report'} disabled={busy || (!who && text.trim().length < 3)} onPress={() => void send()} /></View>
          </Row>
        </>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!sent && <Notice kind="ok">{sent}</Notice>}
    </Card>
  );
}

export function DeleteMe({ play }: { play: Play }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const erase = async () => {
    setBusy(true);
    setError('');
    const wrong = await play.erase();
    setBusy(false);
    if (wrong) setError(wrong); // otherwise every playing screen sends them back to joining by itself
  };
  return (
    <Card>
      <H2>Your details</H2>
      {!sure ? (
        <>
          <Small>Delete your name, messages and locations from this hunt.</Small>
          <Button kind="outline" small title="Delete my details" onPress={() => setSure(true)} />
        </>
      ) : (
        <>
          <P>Delete your name, messages and locations from this hunt now? Your team keeps its score, but you stop playing, and this can’t be undone.</P>
          <Row>
            <View style={{ flex: 1 }}><Button small kind="outline" title="Keep them" disabled={busy} onPress={() => { setSure(false); setError(''); }} /></View>
            <View style={{ flex: 1 }}><Button small title={busy ? 'Deleting…' : 'Delete'} disabled={busy} onPress={() => void erase()} /></View>
          </Row>
        </>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
    </Card>
  );
}

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { describe, screenAfter } from '../../../../../src/parts';
import { goTo, pathTo, playing, type PlayingProps, type Screen } from '../../../../../src/playing';
import { Scanner } from '../../../../../src/Scanner';
import { E, featuresOf } from '../../../../../src/shared';
import { Button, Field, H1, H2, Notice, P, Small } from '../../../../../src/ui';

export default playing(Scan, { tabs: true });

function Scan({ play, state: { hunt, st } }: PlayingProps) {
  const f = featuresOf(hunt);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<ReturnType<typeof describe> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const submit = (text: string) => {
    if (!text.trim() || result?.ok) return;
    let d: ReturnType<typeof describe>;
    let next: Screen;
    const was = st.stop?.name;
    if (play.scanAnswer(text)) {
      d = { ok: true, title: `Solved: ${was}`, text: 'That code is the answer. Checkpoint solved!' };
      next = 'done';
    } else {
      const r = play.scan(text);
      d = describe(r);
      next = screenAfter(r);
    }
    setResult(d);
    void Haptics.notificationAsync(d.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    if (!d.ok) return;
    setCode('');
    // A moment to read it. This tab stays alive behind the next screen, so it's cleared for next time.
    timer.current = setTimeout(() => {
      setResult(null);
      if (next === 'clue') goTo(play.slug, next);
      else router.push(pathTo(play.slug, next));
    }, 1200);
  };

  return (
    <>
      <H1>{f.qr ? 'Scan' : 'Enter a code'}</H1>
      {f.qr && <Scanner onCode={submit} paused={!!result?.ok} />}
      {result && <Notice kind={result.ok ? 'ok' : 'error'}><H2>{result.title}</H2><P>{result.text}</P></Notice>}
      <Field label={f.qr ? 'Code won’t scan? Type the one printed beside it' : 'Type the code printed at the spot'} value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="e.g. KIT-01" returnKeyType="go" onSubmitEditing={() => submit(code)} />
      <Button title="Go" disabled={!code.trim()} onPress={() => submit(code)} />
      {st.lastFound && <Small>Last found: {st.lastFound.stop.name} · {E.fmtClock(st.lastFound.t)}</Small>}
    </>
  );
}

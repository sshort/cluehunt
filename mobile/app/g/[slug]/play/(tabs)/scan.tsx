import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { PhotoScanner } from '../../../../../src/camera/PhotoScanner';
import { SightScanner } from '../../../../../src/camera/SightScanner';
import { describe, screenAfter } from '../../../../../src/parts';
import { goTo, pathTo, playing, type PlayingProps, type Screen } from '../../../../../src/playing';
import { Scanner } from '../../../../../src/Scanner';
import { E, featuresOf } from '../../../../../src/shared';
import { fx } from '../../../../../src/sound';
import { Button, Choice, Field, H1, H2, Notice, P, Small } from '../../../../../src/ui';

export default playing(Scan, { tabs: true });

function Scan({ play, state: { hunt, st } }: PlayingProps) {
  const f = featuresOf(hunt);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<ReturnType<typeof describe> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = st.found ? null : st.stop;
  const photo = f.photo && stop?.type === 'Photo' && stop.photo?.target ? stop.photo : null;
  const sight = f.sight && stop?.type === 'Sight' && !!stop.sight?.refs.length;
  const [qr, setQr] = useState(false); // at a Photo checkpoint: scan a code instead
  const [asked, setAsked] = useState(false);
  const decoys = useRef(new Set<string>()); // each wrong photo counts once
  // This tab stays alive from one checkpoint to the next.
  useEffect(() => { setQr(false); setAsked(false); setResult(null); decoys.current.clear(); }, [stop?.id]);

  const onPhoto = (id: string) => {
    if (!stop || result?.ok) return;
    if (id === 't') return submit(stop.code);
    // Another team's photo: not a wrong guess, just not theirs.
    if (id.startsWith('r')) return setResult({ ok: false, title: 'That’s another team’s', text: 'That picture belongs to another team. Find your own team’s.' });
    if (decoys.current.has(id)) return;
    decoys.current.add(id);
    if (play.photoDecoy(Number(id.slice(1))).kind !== 'wrong') return;
    const cost = hunt.scoring.wrongPenalty;
    fx('fail');
    setResult({ ok: false, title: 'Not that one', text: `That isn’t the photo the clue means${cost ? ` (−${cost} pts)` : ''}. Keep looking.` });
  };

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
    fx(d.ok ? (next === 'done' ? 'fanfare' : 'step') : 'fail');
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
      <H1>{sight ? 'Point your camera at it' : photo ? 'Scan the photo' : f.qr ? 'Scan' : 'Enter a code'}</H1>
      {photo && f.qr && <Choice<'photo' | 'qr'> value={qr ? 'qr' : 'photo'} onChange={(v) => setQr(v === 'qr')} options={[['photo', 'Photo'], ['qr', 'QR code']]} />}
      {sight ? <SightScanner key={stop!.id} hunt={hunt} stop={stop!} paused={!!result?.ok} onMatch={() => submit(stop!.code)} onHelp={asked ? undefined : () => { play.help(`Can’t get the camera to recognise ${stop!.name}`); setAsked(true); }} />
        : photo && !(qr && f.qr) ? <PhotoScanner key={stop!.id} photo={photo} paused={!!result?.ok} onMatch={onPhoto} />
        : f.qr && <Scanner onCode={submit} paused={!!result?.ok} />}
      {asked && <Small>Help is on its way: the Games Master has your message.</Small>}
      {result && <Notice kind={result.ok ? 'ok' : 'error'}><H2>{result.title}</H2><P>{result.text}</P></Notice>}
      <Field label={sight ? 'Camera won’t recognise it? Type the backup code, if the Games Master gives you one' : photo ? 'Photo won’t scan? Type the code on the back of the frame' : f.qr ? 'Code won’t scan? Type the one printed beside it' : 'Type the code printed at the spot'} value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="e.g. KIT-01" returnKeyType="go" onSubmitEditing={() => submit(code)} />
      <Button title="Go" disabled={!code.trim()} onPress={() => submit(code)} />
      {st.lastFound && <Small>Last found: {st.lastFound.stop.name} · {E.fmtClock(st.lastFound.t)}</Small>}
    </>
  );
}

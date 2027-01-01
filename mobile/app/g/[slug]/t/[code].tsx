// A printed code or tag opened as a link: https://<site>/g/<slug>/t/<CODE>.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { pendingTag, useGame, useNow } from '../../../../src/game';
import { describe, PhaseClosed, screenAfter } from '../../../../src/parts';
import { E } from '../../../../src/shared';
import { goTo } from '../../../../src/playing';
import { Button, H1, P, Page } from '../../../../src/ui';

export default function Tag() {
  const play = useGame();
  const { code } = useLocalSearchParams<{ code: string }>();
  const now = useNow(5000);
  const [result, setResult] = useState<ReturnType<typeof describe> | null>(null);
  const done = useRef(false);
  const state = play.state;
  const ready = !!state?.hunt.stops.length;
  const stop = state?.hunt.stops.find((s) => E.normalizeCode(s.code) === E.normalizeCode(code));
  // Before its phase opens the page waits, then carries on by itself.
  const block = state ? E.phaseBlock(state.hunt, stop, play.clock === null ? null : now) : null;

  useEffect(() => {
    if (done.current) return;
    if (!play.view.live.me) {
      done.current = true;
      pendingTag.keep(play.slug, code);
      router.replace(`/g/${play.slug}/join`);
      return;
    }
    if (!ready || block) return;
    done.current = true;
    const r = play.scan(code);
    const next = screenAfter(r);
    if (next === 'challenge' || next === 'done') goTo(play.slug, next);
    else setResult(describe(r));
  }, [play, code, ready, block]);

  return (
    <Page>
      {block ? <PhaseClosed block={block} now={now} /> : result && <><H1>{result.title}</H1><P>{result.text}</P></>}
      <Button title="Go to my clue" onPress={() => goTo(play.slug, 'clue')} />
    </Page>
  );
}

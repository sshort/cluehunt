// A Sight checkpoint: find a real thing by pointing the camera at it. The rules are the website's (src/shared/sight.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { watchFix } from '../gps';
import { PermissionRow, useLocation } from '../permissions';
import { E, S, type Hunt, type Stop } from '../shared';
import { Button, Card, H2, Notice, P, Small } from '../ui';
import { Look } from './Look';
import { Outline } from './Outline';
import { getRecogniser, type Recogniser } from './recogniser';

const TROUBLE_AFTER_MS = 30_000;

export function SightScanner({ hunt, stop, paused, onMatch, onHelp }: { hunt: Hunt; stop: Stop; paused?: boolean; onMatch: () => void; onHelp?: () => void }) {
  const sight = stop.sight!;
  const at = E.plannedGps(stop);
  const threshold = sight.threshold || S.SIGHT_DEFAULTS.threshold;
  const location = useLocation();
  const [fence, setFence] = useState<S.Fence>(at ? { open: false, distanceM: -1 } : { open: true, reason: 'no-gps' });
  const [frame, setFrame] = useState<S.SightFrame | null>(null);
  const [outline, setOutline] = useState(sight.showGhost);
  const [trouble, setTrouble] = useState(false);
  const [recognise, setRecognise] = useState<Recogniser | null>(null);
  const [error, setError] = useState('');
  const matched = useRef(false);
  const matcher = useMemo(() => {
    const { target, others } = S.sightCandidates(hunt, stop);
    return new S.SightMatcher(target, others, threshold);
  }, [hunt, stop, threshold]);

  // Wait until the player is near. Once open it stays open, and a phone that can't say where it is never locks anyone out.
  const lat = at?.lat, lng = at?.lng;
  useEffect(() => {
    if (fence.open || lat === undefined || lng === undefined) return;
    if (location.state === 'blocked') return setFence({ open: true, reason: 'vague' });
    if (location.state !== 'ready') return;
    return watchFix((fix) => setFence(S.sightFence(fix, { lat, lng }, sight.radiusM)), () => setFence({ open: true, reason: 'vague' }));
  }, [fence.open, lat, lng, location.state, sight.radiusM]);

  const load = () => { setError(''); getRecogniser().then((r) => setRecognise(() => r), (e: Error) => setError(e.message)); };
  useEffect(load, []);
  const open = fence.open && !!recognise;
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setTrouble(true), TROUBLE_AFTER_MS);
    return () => clearTimeout(t);
  }, [open]);

  if (!fence.open) {
    const d = fence.distanceM;
    return (
      <Card>
        {location.state === 'ask' ? (
          <>
            <H2>The camera opens when you’re near</H2>
            <PermissionRow kind="location" permission={location} shared={hunt.trackTeams} />
            <Button small kind="plain" title="Open the camera without it" onPress={() => setFence({ open: true, reason: 'vague' })} />
          </>
        ) : (
          <>
            <H2>{d < 0 ? 'Finding where you are…' : `About ${d} m away`}</H2>
            <P>The camera opens when you’re within {sight.radiusM} m. Follow the clue, and look out for it on the way.</P>
          </>
        )}
      </Card>
    );
  }
  if (error) return <Notice kind="error"><P>{error}</P><Button small kind="outline" title="Try again" onPress={load} /></Notice>;

  // A full bar means recognised: held back by a look-alike, it stops short.
  const meter = frame ? S.meterPercent(frame.score, threshold) : 0;
  const pct = frame?.blocked ? Math.min(85, meter) : meter;
  const words = !frame ? 'Getting ready…' : frame.near ? 'That’s it! Hold still…'
    : frame.blocked === 'version' ? 'That looks like another team’s picture. Check it’s yours, and fill the view with it'
    : frame.blocked === 'other' ? 'That looks like another checkpoint. Get closer, and line it up'
    : sight.ghost && outline ? 'Line the outline up with what you see' : 'Point at it, from where you’re standing';
  return (
    <>
      <Look height={360} restMs={250} paused={paused || !recognise} onFrame={async (f) => {
        const prints = await recognise!(f);
        if (matched.current) return;
        const r = matcher.feed(prints);
        setFrame(r);
        if (!r.matched) return;
        matched.current = true;
        onMatch();
      }}>
        {() => (
          <>
            {outline && !!sight.ghost && <Outline src={sight.ghost} />}
            <View style={s.foot}>
              <View accessible accessibilityRole="progressbar" accessibilityLabel="How close the view is" accessibilityValue={{ min: 0, max: 100, now: pct }} style={s.meter}>
                <View style={{ width: `${pct}%`, height: 8, backgroundColor: frame?.near ? '#7BD88F' : '#E3B861' }} />
              </View>
              <Text style={s.words}>{words}</Text>
            </View>
          </>
        )}
      </Look>
      {!!sight.ghost && <Button small kind="plain" title={outline ? 'Hide the outline' : 'Show the outline'} onPress={() => setOutline(!outline)} />}
      {trouble && !paused && (
        <Card>
          <H2>Having trouble?</H2>
          <Small>{`Stand where ${sight.ghost ? 'the outline lines up' : 'you can see it well'}, step back so all of it is in view, and hold still. A hint can help too.${onHelp ? ' Still stuck? Ask the Games Master: they can open the checkpoint for you.' : ''}`}</Small>
          {onHelp && <Button small kind="outline" title="Ask the Games Master for help" onPress={onHelp} />}
        </Card>
      )}
    </>
  );
}

const s = StyleSheet.create({
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, gap: 6, backgroundColor: 'rgba(0,0,0,0.45)' },
  meter: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.3)' },
  words: { color: '#fff', fontSize: 15, fontWeight: '600' },
});

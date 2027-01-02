// The radar: the other way to hunt an outdoor checkpoint, chosen for the whole hunt in the Builder. While it's on screen it
// follows the phone like a sat nav, and logs a reading now and then for the Games Master and the team's other phones.
import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { loggedReading, radarWords, spreadOf, type Reading } from './core/radar';
import { useNow } from './game';
import { useHeading, watchFix } from './gps';
import { PermissionRow, useLocation } from './permissions';
import type { PlayingProps } from './playing';
import { RadarScope } from './RadarScope';
import { BANDS, bandFor, bearingDeg, compassPoint, E, GpsFilter, haversineM, type Fix } from './shared';
import { Card, H1, Notice, P, Small } from './ui';

/** Where this phone is, smoothed, while `on`. */
function useLiveFix(on: boolean) {
  const [live, setLive] = useState<{ fix: Fix; at: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    const filter = new GpsFilter();
    setFailed(false);
    const stop = watchFix((f) => {
      const at = Date.now();
      setLive({ fix: filter.update(f, at), at });
    }, () => setFailed(true));
    return () => { stop(); setLive(null); };
  }, [on]);
  return { live, failed };
}

export function Radar({ play, state: { hunt, st, team } }: PlayingProps) {
  const now = useNow(1000);
  const focused = useIsFocused();
  const location = useLocation();
  const stop = st.stop;
  const status = E.hotColdStatus(st, now);
  const target = stop ? E.stopGps(stop) : undefined;
  const on = focused && status.available && location.state === 'ready';
  const { live, failed } = useLiveFix(on && !!target);
  const { heading, none } = useHeading(on);

  const mine: Reading | null = on && live && target ? { dist: haversineM(live.fix, target), bearing: bearingDeg(live.fix, target), acc: Math.round(live.fix.acc), t: live.at } : null;
  const last = play.view.live.events.filter((e) => e.kind === 'ping' && e.teamId === team.id && e.stopId === stop?.id).at(-1);
  const reading = status.available ? mine ?? loggedReading(last) : null;
  const radiusM = stop?.hotCold.radiusM ?? 30;
  const spread = spreadOf(reading, heading, target?.acc);
  const band = mine && bandFor(mine.dist, radiusM);

  const loggedAt = useRef(0);
  useEffect(() => {
    if (!mine || !band || !stop) return;
    if (Date.now() - Math.max(loggedAt.current, last?.t ?? 0) < hunt.scoring.pingCooldownSec * 1000) return;
    loggedAt.current = Date.now();
    play.ping(stop.id, band, mine.acc, mine);
  }); // whenever it draws: the time check keeps it to one now and then

  // A buzz on getting warmer.
  const was = useRef<typeof band>(null);
  useEffect(() => { was.current = null; }, [stop?.id]);
  useEffect(() => {
    if (!band) return;
    if (was.current && BANDS.indexOf(band) > BANDS.indexOf(was.current)) void Haptics.notificationAsync(Haptics.NotificationFeedbackType[band === 'In the area' ? 'Success' : 'Warning']).catch(() => undefined);
    was.current = band;
  }, [band]);

  const [headline, sub] = radarWords({ status, reading, hasTarget: !!target, live: !!mine, heading, spread, radiusM, checkpoint: stop ? `Checkpoint ${E.stopLabel(hunt, st.index)}` : '' });
  const wave = !!heading && heading.level <= 1;
  return (
    <>
      <H1>Radar</H1>
      <RadarScope reading={reading} heading={heading?.deg ?? null} radiusM={radiusM} spread={spread} looking={on && !!target && !mine && !failed} />
      <View style={{ alignItems: 'center', gap: 4 }}>
        <H1 style={{ fontSize: 40, lineHeight: 46 }}>{headline}</H1>
        <P style={{ textAlign: 'center' }}>{sub}</P>
        {reading && <Small>{mine ? `Your GPS ±${mine.acc} m · updated ${Math.max(0, Math.round((now - mine.t) / 1000))}s ago` : `From your team’s radar, ${E.fmtDuration(now - reading.t)} ago`}</Small>}
      </View>
      {status.available && location.state !== 'ready' && <Card><PermissionRow kind="location" permission={location} shared={hunt.trackTeams} /></Card>}
      {failed && on && <Notice kind="error">Can’t get a GPS reading here. Check that location is switched on, and try in the open.</Notice>}
      {mine?.acc != null && mine.acc > Math.max(15, mine.dist / 2) && <Notice>{`GPS is fuzzy here (±${mine.acc} m), so the distance and direction may be off. Lean on the clue.`}</Notice>}
      {wave && <Notice>The compass needs calibrating: wave the phone in a figure of eight a few times, away from cars and metal.</Notice>}
      {on && none && reading?.bearing != null && <Small style={{ textAlign: 'center' }}>No compass on this phone, so the radar points north up. Turn until you face {compassPoint(reading.bearing)}.</Small>}
      {on && <Small style={{ textAlign: 'center' }}>The radar follows you while this screen is open. Hold the phone flat in front of you and walk.{heading && !wave ? ' Arrow looks wrong? Wave the phone in a figure of eight.' : ''}</Small>}
      <Small style={{ textAlign: 'center' }}>Free: no points lost. The wedge shows how sure the direction is: it widens as you get close, where GPS can’t tell. Stay on paths.</Small>
    </>
  );
}

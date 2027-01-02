import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useNow } from '../../../../../src/game';
import { sampleGps } from '../../../../../src/gps';
import { PermissionRow, useLocation } from '../../../../../src/permissions';
import { playing, type PlayingProps } from '../../../../../src/playing';
import { Radar } from '../../../../../src/Radar';
import { BAND_INFO, bandFor, bandSub, compare, E, haversineM, type Band } from '../../../../../src/shared';
import { Button, Card, H1, Notice, P, Small } from '../../../../../src/ui';

export default playing((props: PlayingProps) => (props.state.hunt.hotColdView === 'radar' ? <Radar {...props} /> : <HotCold {...props} />), { tabs: true });

function HotCold({ play, state: { hunt, st, team } }: PlayingProps) {
  const now = useNow(500);
  const focused = useIsFocused();
  const location = useLocation();
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState('');
  const [fuzzy, setFuzzy] = useState('');
  const stop = st.stop;
  const status = E.hotColdStatus(st, now);
  const pings = play.view.live.events.filter((e) => e.kind === 'ping' && e.teamId === team.id && e.stopId === stop?.id);
  const last = pings.at(-1);
  const since = last ? now - last.t : Infinity;
  const showMs = hunt.scoring.pingShowSec * 1000;
  const coolMs = hunt.scoring.pingCooldownSec * 1000;
  const band = last && since < showMs && !measuring ? (last.data?.band as Band) : null;
  const info = band ? BAND_INFO[band] : null;
  const wait = showMs + coolMs - since;

  // A beat you can feel while the reading shows: faster means closer.
  const beat = info && focused ? Math.max(200, 60_000 / info.clicksPerMin) : 0;
  useEffect(() => {
    if (!beat) return;
    const t = setInterval(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), beat);
    return () => clearInterval(t);
  }, [beat]);

  const ping = async () => {
    if (!stop) return;
    setError('');
    setFuzzy('');
    const target = E.stopGps(stop);
    if (!target) return setError('This checkpoint’s location hasn’t been set up yet, so there’s no reading. Use the clue, or message the Games Master.');
    setMeasuring(true);
    try {
      const fix = await sampleGps();
      // A teammate may have solved it while this phone was measuring.
      if (play.state?.st.stop?.id !== stop.id) return;
      play.ping(stop.id, bandFor(haversineM(fix, target), stop.hotCold.radiusM), Math.round(fix.acc));
      if (fix.acc > stop.hotCold.radiusM) setFuzzy(`GPS is fuzzy here (±${Math.round(fix.acc)} m), so this reading may be off. Lean on the clue.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t get a reading.');
    } finally {
      setMeasuring(false);
    }
  };

  const name = stop ? `Checkpoint ${E.stopLabel(hunt, st.index)}` : '';
  const [word, sub] = !status.available
    ? status.reason === 'locked' ? ['Not yet', `Unlocks in ${E.fmtDuration(status.unlocksInMs ?? 0)}. Try the clue first.`]
      : status.reason === 'not-started' ? ['Off', 'Your hunt hasn’t started yet.']
      : status.reason === 'finished' ? ['Off', 'Nothing left to find!'] : ['Off', 'This checkpoint is indoors, so there’s no meter. Use the clue and hints.']
    : measuring ? ['Listening…', 'Hold still for a few seconds']
    : band ? [band, bandSub(band, stop!.hotCold.radiusM, name)]
    : wait > 0 ? ['Resting', `Last ping: ${String(last!.data?.band).toLowerCase()}`] : ['Ready', `Ping to check how close ${name} is`];
  const trend = band && compare(pings.at(-2)?.data?.band as Band | undefined, band);

  return (
    <>
      <H1>Hot or cold</H1>
      <Meter angle={info?.angle ?? -80} />
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 4 }}>
        <H1 style={{ fontSize: 38, lineHeight: 44 }}>{word}</H1>
        <P style={{ textAlign: 'center' }}>{sub}</P>
        {!!trend && <Small style={{ fontWeight: '600' }}>{trend}</Small>}
      </View>
      {status.available && (location.state === 'ready'
        ? <Button title={measuring ? 'Measuring…' : wait > 0 ? `Ping again in ${E.fmtDuration(wait)}` : 'Ping'} disabled={measuring || wait > 0} onPress={() => void ping()} />
        : <Card><PermissionRow kind="location" permission={location} shared={hunt.trackTeams} /></Card>)}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!fuzzy && band && <Notice>{fuzzy}</Notice>}
      {pings.length > 0 && <Small style={{ textAlign: 'center' }}>Your pings: {pings.slice(-6).map((p) => String(p.data?.band)).join(' → ')}</Small>}
      <Small style={{ textAlign: 'center' }}>Free: no points lost. Distance only, not direction. Stay on paths.</Small>
    </>
  );
}

function Meter({ angle }: { angle: number }) {
  const a = (angle * Math.PI) / 180;
  return (
    <View accessible={false} style={{ backgroundColor: '#F3EBD8', borderRadius: 18, padding: 14 }}>
      <Svg width="100%" height={170} viewBox="0 0 300 170">
        <Path d="M30 150 A120 120 0 0 1 66 65" fill="none" stroke="#8FB0C2" strokeWidth={18} />
        <Path d="M70 61 A120 120 0 0 1 148 30" fill="none" stroke="#E9C46A" strokeWidth={18} />
        <Path d="M152 30 A120 120 0 0 1 230 61" fill="none" stroke="#E9883E" strokeWidth={18} />
        <Path d="M234 65 A120 120 0 0 1 270 150" fill="none" stroke="#D2452E" strokeWidth={18} />
        <Line x1={150} y1={150} x2={150 + 98 * Math.sin(a)} y2={150 - 98 * Math.cos(a)} stroke="#1F2A24" strokeWidth={4} strokeLinecap="round" />
        <Circle cx={150} cy={150} r={12} fill="#26302A" />
      </Svg>
    </View>
  );
}

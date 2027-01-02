import { goTo, playing, ToClue, type PlayingProps } from '../../../../src/playing';
import { standings } from '../../../../src/core/standings';
import { useNow } from '../../../../src/game';
import { hiddenNames } from '../../../../src/hidden';
import { E, featuresOf } from '../../../../src/shared';
import { StandingsList } from '../../../../src/Standings';
import { Button, Card, H1, H2, Notice, P, Row, Small } from '../../../../src/ui';

export default playing(Done, {
  celebrate: ({ st, team }) => {
    const last = st.solved.at(-1);
    return last && !st.awaiting ? { id: `${team.id}:${team.session}:${last.stopId}`, big: st.finished } : null;
  },
});

/** Between a solved checkpoint and the next clue: what it was worth, and what it gave. */
function Done({ play, state: { hunt, st, team } }: PlayingProps) {
  const last = st.solved.at(-1);
  const stop = last && hunt.stops.find((s) => s.id === last.stopId);
  if (!last || !stop || st.awaiting) return <ToClue slug={play.slug} />;
  const lines = st.breakdown.filter((b) => b.stopId === stop.id);
  const digit = st.digits.find((d) => d.stop.id === stop.id);
  const letter = st.letters.find((l) => l.stop.id === stop.id);
  return (
    <>
      <Small>Checkpoint {E.stopLabel(hunt, last.index)} of {hunt.stops.length} done</Small>
      <H1>{stop.name}</H1>
      <Card>
        <P>Solved{last.viaGm ? ' with the Games Master’s help' : ''} in {E.fmtDuration(last.timeTakenMs)}.</P>
        {lines.map((b, i) => <Line key={i} label={b.label} value={`${b.pts > 0 ? '+' : ''}${b.pts}`} />)}
        <Line strong label={`${team.name} total`} value={`${st.score} pts`} />
      </Card>
      {letter && <Notice kind="ok"><Line strong label={`${E.mysteryTitle(hunt)}: a new letter`} value={letter.letter} /></Notice>}
      {digit && <Notice kind="ok"><Line strong label={`Digit ${E.digitSlots(hunt).findIndex((s) => s.s.id === stop.id) + 1} for the ${E.lockName(hunt)}`} value={String(digit.digit)} /></Notice>}
      {!!stop.instruction && <Notice>{stop.instruction}</Notice>}
      <Button title={st.finished ? 'See how you did' : st.index === E.finaleIndex(hunt) ? 'On to the final clue' : 'Next clue'} onPress={() => goTo(play.slug, 'clue')} />
      {featuresOf(hunt).leaderboard && <TopThree play={play} />}
    </>
  );
}

/** How the teams stand so far, once there's more than one. */
function TopThree({ play }: Pick<PlayingProps, 'play'>) {
  const rows = standings(play, 'teams', useNow(5000), hiddenNames(play.slug))?.rows ?? [];
  if (rows.length < 2) return null;
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}><H2>Leaderboard</H2><Button kind="plain" small title="See it all" onPress={() => goTo(play.slug, 'ranks')} /></Row>
      <StandingsList rows={rows} limit={3} />
    </>
  );
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <Row style={{ justifyContent: 'space-between' }}>
    <P style={{ flex: 1, fontWeight: strong ? '600' : '400' }}>{label}</P>
    <P style={{ fontWeight: '700' }}>{value}</P>
  </Row>
);

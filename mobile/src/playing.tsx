// What every playing screen shares: a joined player, the Games Master's messages, and the hunt's state.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, type ComponentType } from 'react';
import { Celebration } from './Celebration';
import type { Play } from './core/play';
import { store, useGame, useNow } from './game';
import { E, type HuntEvent } from './shared';
import { timeLeft } from './TimeCheck';
import { Button, H2, Notice, P, Page, Small } from './ui';

export type PlayState = NonNullable<Play['state']>;
export interface PlayingProps {
  play: Play;
  state: PlayState;
}

const TABS = ['clue', 'scan', 'hot-cold', 'ranks', 'about'] as const;
export type Screen = (typeof TABS)[number] | 'challenge' | 'finale' | 'done';
export const pathTo = (slug: string, screen: Screen) => `/g/${slug}/play/${screen}`;

/** Move on to another playing screen. The tabs are gone back to, so finished screens never pile up. */
export function goTo(slug: string, screen: Screen) {
  if ((TABS as readonly Screen[]).includes(screen)) router.dismissTo(pathTo(slug, screen));
  else router.replace(pathTo(slug, screen));
}

/** Nothing to do on this screen: back to the clue already underneath, rather than another copy of it. */
export function ToClue({ slug }: { slug: string }) {
  useFocusEffect(useCallback(() => goTo(slug, 'clue'), [slug]));
  return null;
}

/** What to celebrate on a screen, if anything: each `id` is only ever celebrated once. */
type Celebrate = (state: PlayState) => { id: string; big?: boolean } | null;

/** A screen for someone playing. Anyone else is sent to join. */
export function playing(Body: ComponentType<PlayingProps>, { tabs = false, celebrate }: { tabs?: boolean; celebrate?: Celebrate } = {}) {
  return function PlayingScreen() {
    const play = useGame();
    const { view } = play;
    const state = useMemo(() => play.state, [play, view]);
    if (!state) return <Redirect href={`/g/${play.slug}/join`} />;
    // Joined, but signal went before the hunt arrived.
    if (!state.hunt.stops.length) {
      return <Page tabs={tabs}><H2>You’ve joined</H2><P>Fetching the hunt. This needs signal or Wi-Fi once; after that it works without.</P></Page>;
    }
    const party = celebrate?.(state);
    return (
      <>
        <Page tabs={tabs}>
          <Banners play={play} state={state} />
          <Body play={play} state={state} />
        </Page>
        {party && <Celebration key={party.id} {...party} />}
      </>
    );
  };
}

function Banners({ play, state }: PlayingProps) {
  const { hunt, session, st, team } = state;
  const now = useNow(1000);
  const { events, outbox } = play.view.live;
  const left = timeLeft(state, play, now);
  const stage = E.countdownStage(left);
  const sharing = !!hunt.trackTeams && st.started && !st.finished && !session.ended && !session.paused;
  // Everything waits for a moment while it's sent: only say so when it's taking a while.
  const waiting = new Set(outbox);
  const held = events.filter((e) => waiting.has(e.id));
  const refused = play.refusedSolves;
  return (
    <>
      {session.ended ? <Notice>The hunt has ended.</Notice>
        : session.paused ? <Notice>Paused by the Games Master.</Notice>
        : stage === 'up' ? <Notice kind="error">Time’s up! Head back to the Games Master.</Notice>
        : stage && left !== null ? <Notice>{`${Math.ceil(left / 60_000)} min left`}</Notice>
        : team.session === 'test' ? <Notice>Test run</Notice> : null}
      <Messages play={play} session={session} st={st} />
      {held.length > 0 && now - held[0].t > 6000 && (
        <Notice>{`No signal. Keep playing: ${held.length} ${held.length === 1 ? 'update is' : 'updates are'} saved on this phone and will send when you’re back in signal.`}</Notice>
      )}
      {refused.length > 0 && (
        <Notice kind="error">
          <H2>Not added to your score</H2>
          <P>
            The hunt server didn’t accept {refused.map((e) => `Checkpoint ${E.stopLabel(hunt, hunt.stops.findIndex((s) => s.id === e.stopId))}`).join(', ')}. Show this to the Games Master, who can unlock {refused.length === 1 ? 'it' : 'them'} for you.
          </P>
          <Button small kind="outline" title="OK" onPress={() => play.dismissRefused()} />
        </Notice>
      )}
      {sharing && <Small>📍 Sharing your team’s location with the Games Master while the app is open</Small>}
    </>
  );
}

/** Messages, announcements, points and sent-back checkpoints from the Games Master, one at a time until read. */
function Messages({ play, session, st }: Pick<PlayState, 'session' | 'st'> & { play: Play }) {
  const key = `cluehunt.seen.${play.slug}`;
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(store.get(key) ?? '[]') as string[]);
  const own = play.view.live.events.filter((e) => e.teamId === st.team.id && e.session === st.team.session && (e.kind === 'gm_points' || e.kind === 'gm_reject'));
  const next = [...session.announcements.filter((a) => a.t >= (st.startedAt ?? 0) - 3_600_000), ...st.messages, ...own].sort((a, b) => a.t - b.t).find((e) => !seen.includes(e.id));
  if (!next) return null;
  const read = () => {
    const all = [...seen, next.id];
    store.set(key, JSON.stringify(all));
    setSeen(all);
  };
  const [title, text] = words(next);
  return (
    <Notice kind="ok">
      <H2>{title}</H2>
      <P>{text}</P>
      <Button small kind="outline" title="OK" onPress={read} />
    </Notice>
  );
}

function words(e: HuntEvent): [title: string, text: string] {
  if (e.kind === 'gm_points') {
    const pts = Number(e.data?.pts ?? 0);
    return [`${pts > 0 ? '+' : ''}${pts} pts from the Games Master`, String(e.data?.reason ?? '') || (pts > 0 ? 'Well done!' : 'Points taken away.')];
  }
  if (e.kind === 'gm_reject') return ['Not quite done yet', String(e.data?.reason ?? '') || 'The Games Master has sent you back to finish this checkpoint.'];
  return [e.kind === 'gm_message' ? 'Message from the Games Master' : 'Announcement', String(e.data?.text ?? '')];
}

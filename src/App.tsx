import { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Builder } from './build/Builder';
import { Playtest } from './build/Playtest';
import { RouteWalk } from './build/RouteWalk';
import { SetupPlan } from './build/SetupPlan';
import { DryRun } from './gm/DryRun';
import { GamesMaster } from './gm/GamesMaster';
import { ChallengePage } from './play/Challenge';
import { Clue } from './play/Clue';
import { Finale } from './play/Finale';
import { HotCold } from './play/HotCold';
import { DeviceScope, GameScope, LegacyPlay, LegacyTag, PickGame } from './play/GameRoutes';
import { Join } from './play/Join';
import { Ranks } from './play/Ranks';
import { Scan, TagLanding } from './play/Scan';
import { InstallButton } from './components/InstallButton';
import { appFor, setApp } from './shared/install';
import { joinPath, playPath, tagPath } from './shared/slug';
import { liveHunt, resetDemo, useDB, useOpenGame } from './shared/store';
import { Rehearsal } from './tools/Rehearsal';
import { SetupWalk } from './tools/SetupWalk';
import { AccountSecurity, ForgotPassword, ResetPassword } from './auth/Account';

export function App() {
  return (
    <BrowserRouter>
      <AppManifest />
      <Routes>
        {/* Player pages name their game, so any phone knows which hunt a link belongs to. */}
        <Route path="/g/:slug" element={<GameScope />}>
          <Route index element={<Navigate to="join" replace />} />
          <Route path="join" element={<Join />} />
          <Route path="play" element={<Navigate to="clue" replace />} />
          <Route path="play/clue" element={<Clue />} />
          <Route path="play/scan" element={<Scan />} />
          <Route path="play/challenge" element={<ChallengePage />} />
          <Route path="play/hot-cold" element={<HotCold />} />
          <Route path="play/ranks" element={<Ranks />} />
          <Route path="play/finale" element={<Finale />} />
          <Route path="t/:code" element={<TagLanding />} />
          <Route path="*" element={<Navigate to="join" replace />} />
        </Route>
        {/* Links without a game: the game this phone joined, or ask which one. */}
        <Route path="/play" element={<LegacyPlay />} />
        <Route path="/play/join" element={<PickGame />} />
        <Route path="/play/:screen" element={<LegacyPlay />} />
        <Route path="/t/:code" element={<LegacyTag />} />
        <Route path="/account/forgot" element={<ForgotPassword />} />
        <Route path="/account/reset" element={<ResetPassword />} />
        <Route path="/account/security" element={<AccountSecurity />} />
        {/* Organiser pages: the game open on this device (Builder → Games). */}
        <Route element={<DeviceScope />}>
          <Route path="/" element={<Home />} />
          <Route path="/build" element={<Builder />} />
          <Route path="/build/playtest" element={<Playtest />} />
          <Route path="/build/setup" element={<SetupPlan />} />
          <Route path="/build/walk" element={<RouteWalk />} />
          <Route path="/build/:section" element={<Builder />} />
          <Route path="/gm" element={<GamesMaster />} />
          <Route path="/gm/dry-run" element={<DryRun />} />
          <Route path="/test/rehearsal" element={<Rehearsal />} />
          <Route path="/setup/walk" element={<SetupWalk />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

/** Keep the page's manifest in step with the app the route belongs to, so Install installs that app. */
function AppManifest() {
  const { pathname } = useLocation();
  useEffect(() => setApp(appFor(pathname)), [pathname]);
  return null;
}

const screens = (slug: string): [string, [string, string, string][]][] => [
  ['Player (phone)', [
    [joinPath(slug), 'Join', 'Starter key LOVE · team code ROSE-42'],
    [playPath(slug, 'clue'), 'Clue', 'Current stop, answer, tiered hints'],
    [playPath(slug, 'scan'), 'Scan / tap', 'Camera QR + manual code, e.g. KIT-01'],
    [playPath(slug, 'hot-cold'), 'Hot or cold', 'Outdoor stops 8–11'],
    [playPath(slug, 'ranks'), 'Leaderboard', 'Teams / players'],
    [playPath(slug, 'finale'), 'Cryptex finale', 'Combination from the digit stops'],
    [tagPath(slug, 'KIT-01'), 'NFC tag link', 'What a tag or printed QR opens'],
    [tagPath(slug, 'LNK-05'), 'Link with a challenge', 'Hold button, switches (SNK-02), jigsaw (CON-04), sequence (WWH-07)'],
    ['/play/join', 'Which hunt?', 'A link with no game: asks for the game link or a team code'],
  ]],
  ['Builder (desktop)', [
    ['/build', 'Stops editor', 'Clue & answer, QR & NFC, hints, placement'],
    ['/build/minigames', 'Mini-games', 'Try every link puzzle and save settings to a stop'],
    ['/build/phases', 'Phases', 'Open and close stops by date and daily windows'],
    ['/build/scoring', 'Hints & scoring', 'Points, hint costs, ping timing'],
    ['/build/teams', 'Teams', 'Team codes and waves'],
    ['/build/map', 'Venue map', 'Click to place pins'],
    ['/build/walk', 'Route walk (phone)', 'Walk the stops and set each GPS location'],
    ['/build/playtest', 'Tabletop playtest', 'Run the draft in memory'],
    ['/build/setup', 'Setup plan', 'Items, kit list, crew routes'],
    ['/build/settings', 'Settings', 'Starter key, window, versions, reset'],
  ]],
  ['Games Master & testing', [
    ['/gm', 'Live console', 'Teams, overrides, map, announcements, audit'],
    ['/gm/dry-run', 'Test mode + dry-run report', 'Test teams never touch live data'],
    ['/test/rehearsal', 'Tech rehearsal (phone)', 'Scan items, tick checks, GPS check'],
    ['/setup/walk', 'Setup walkthrough (phone)', 'Place → register → GPS → photo'],
  ]],
];

function Home() {
  const db = useDB();
  const hunt = liveHunt(db);
  const game = useOpenGame();
  return (
    <div className="desk-main" style={{ maxWidth: 1100, paddingTop: 40 }}>
      <div className="col" style={{ gap: 6 }}>
        <div className="eyebrow">CLUEHUNT · WORKING MODEL</div>
        <h1 className="display" style={{ fontSize: 36 }}>{hunt.title}</h1>
        <p className="muted" style={{ fontSize: 15, lineHeight: 1.5, maxWidth: 720 }}>
          {hunt.stops.length} stops at {hunt.venue}, from the Sedgeford clue sheet. Its player links start with <b>/g/{game.slug}</b>, so a phone knows which game it’s joining. Data is kept in this browser and syncs live between tabs:
          open the Games Master in one tab and the player app in another (or on a phone on your network) to watch overrides and progress flow both ways.
        </p>
      </div>
      <div className="home-grid">
        {screens(game.slug).map(([group, items]) => (
          <section key={group} className="card r16" style={{ gap: 4 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>{group}</h2>
            {items.map(([to, name, note]) => (
              <Link key={to} to={to} className="screen"><b style={{ fontWeight: 600 }}>{name}</b><span className="muted small" style={{ textAlign: 'right' }}>{note}</span></Link>
            ))}
          </section>
        ))}
      </div>
      <section className="card r16">
        <div className="spread wrap">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Install as apps</h2>
          <InstallButton label="Install the player app" />
        </div>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
          Each part installs as its own app with its own icon. Open it and use its <b>Install app</b> button: <Link to={joinPath(game.slug)}>Player</Link> (guests’ phones; tag and QR links open in it),{' '}
          <Link to="/build">Builder</Link> (organiser’s computer) and <Link to="/gm">Games Master</Link> (laptop or tablet on the day). iPhone and iPad players aren’t offered the player app (tags open in Safari, which has separate storage), so they play in Safari; Builder and Games Master install there via Share → Add to Home Screen.
        </p>
      </section>
      <section className="card r16">
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Try it</h2>
        <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 14 }}>
          <li>Join as a player with key <b>LOVE</b> and team code <b>ROSE-42</b> (wave 2, already started).</li>
          <li>Read clue 1, then type <b>KIT-01</b> on Scan (or scan the QR from Builder → Main Hall Kitchen → QR &amp; NFC).</li>
          <li>Some links open a challenge that must be solved before the stop counts: stop 2’s switch puzzle, 4’s jigsaw, 5’s hold button and 7’s sequence game. Set them in Builder → QR &amp; NFC.</li>
          <li>Phases switch stops on and off by time (Builder → Phases). In the sample, the Grounds close for the speeches between two daily windows and the Finale opens later: open <Link to={tagPath(game.slug, 'CRY-12')}>{tagPath(game.slug, 'CRY-12')}</Link> to see the message a closed link shows.</li>
          <li>Digit stops (3, 6, 9, 11) ask for the number on the card: 7, 3, 1, 9. The cryptex opens with <b>7319</b>.</li>
          <li>In the Games Master, grant a hint, unlock a stop or send a message and watch the player tab.</li>
          <li>Hot or cold needs GPS at the venue; use “Demo controls” on that screen to simulate distance.</li>
        </ol>
        <div className="spread wrap"><span className="small muted">Codes: {hunt.stops.map((s) => s.code).join(' · ')}</span><button className="ghost" onClick={() => confirm('Reset all demo data?') && resetDemo()}>Reset demo data</button></div>
      </section>
    </div>
  );
}

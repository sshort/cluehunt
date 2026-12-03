import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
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
import { appFor, setApp } from './shared/install';
import { Rehearsal } from './tools/Rehearsal';
import { SetupWalk } from './tools/SetupWalk';
import { Home } from './Home';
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
        <Route path="/" element={<Home />} />
        <Route element={<DeviceScope />}>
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

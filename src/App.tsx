import { EventDayPage } from './gm/EventDay';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, Route, RouterProvider, Routes, useLocation, useParams, useRouteError } from 'react-router-dom';
import { Builder } from './build/Builder';
import { Playtest } from './build/Playtest';
import { RouteWalk } from './build/RouteWalk';
import { CrewDay, GmPrint } from './gm/CrewDay';
import { DryRun } from './gm/DryRun';
import { GamesMaster } from './gm/GamesMaster';
import { Teams } from './gm/Teams';
import { ChallengePage } from './play/Challenge';
import { Clue } from './play/Clue';
import { Done } from './play/Done';
import { Finale } from './play/Finale';
import { HotCold } from './play/HotCold';
import { GameScope, LegacyPlay, LegacyTag, OrgGameScope, PickGame, ToGm, ToLastGm } from './play/GameRoutes';
import { GamesHome } from './build/Games';
import { GamePage } from './build/GamePage';
import { Join } from './play/Join';
import { About } from './play/About';
import { Ranks } from './play/Ranks';
import { Scan, TagLanding } from './play/Scan';
import { UnsavedGuard } from './components/Unsaved';
import { appFor, setApp } from './shared/install';
import { pageTitle } from './shared/pageTitle';
import { useGames } from './shared/store';
import { Home } from './Home';
import { AboutPage, HelpPage, PrivacyPage, SupportPage, TermsPage } from './Info';
import { Workshop } from './workshop/Workshop';
import { AccountSecurity, ForgotPassword, ResetPassword } from './auth/Account';
import { SiteSettings } from './auth/SiteSettings';
import { InvitePage, OrganisationPage } from './auth/Organisation';
import { SupportVisitPage } from './auth/SupportVisit';
import { RemoteSignInPhone } from './auth/RemoteSignIn';


/** Redirect to a path relative to this page's URL, keeping the query (old /setup/walk links). */
function KeepQuery({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={{ pathname: to, search }} relative="path" replace />;
}

// A data router, for its blocker (UnsavedGuard); the routes themselves are the plain <Routes> below.
const router = createBrowserRouter([{ path: '*', element: <Pages />, errorElement: <Broken /> }]);

export function App() {
  return <RouterProvider router={router} />;
}

/** A page that crashed: say so, rather than the router's own developer screen. */
function Broken() {
  const error = useRouteError();
  return (
    <div className="desk-main" style={{ maxWidth: 560, paddingTop: 48 }}>
      <section className="card r16" role="alert" style={{ gap: 12 }}>
        <h1 className="display" style={{ fontSize: 26 }}>Something went wrong</h1>
        <span className="muted" style={{ lineHeight: 1.45 }}>This page stopped working. Reloading usually puts it right.</span>
        <button className="btn" onClick={() => window.location.reload()}>Reload</button>
        <span className="small muted">{error instanceof Error ? error.message : String(error)}</span>
      </section>
    </div>
  );
}

function Pages() {
  return (
    <>
      <AppManifest />
      <PageTitle />
      <UnsavedGuard />
      <Routes>
        {/* Player pages name their game, so any phone knows which hunt a link belongs to. */}
        <Route path="/g/:slug" element={<GameScope />}>
          <Route index element={<Navigate to="join" replace />} />
          <Route path="join" element={<Join />} />
          <Route path="play" element={<Navigate to="clue" replace />} />
          <Route path="play/clue" element={<Clue />} />
          <Route path="play/done" element={<Done />} />
          <Route path="play/scan" element={<Scan />} />
          <Route path="play/challenge" element={<ChallengePage />} />
          <Route path="play/hot-cold" element={<HotCold />} />
          <Route path="play/ranks" element={<Ranks />} />
          <Route path="play/about" element={<About />} />
          <Route path="play/finale" element={<Finale />} />
          <Route path="t/:code" element={<TagLanding />} />
          {/* Any other address in a game (a mistyped link): its join page. Relative "join" here would keep adding /join. */}
          <Route path="*" element={<ToGameJoin />} />
        </Route>
        {/* Links without a game: the game this phone joined, or ask which one. */}
        <Route path="/play" element={<LegacyPlay />} />
        <Route path="/play/join" element={<PickGame />} />
        <Route path="/play/:screen" element={<LegacyPlay />} />
        <Route path="/t/:code" element={<LegacyTag />} />
        <Route path="/account/forgot" element={<ForgotPassword />} />
        <Route path="/account/reset" element={<ResetPassword />} />
        <Route path="/account/remote/:id" element={<RemoteSignInPhone />} />
        <Route path="/account/security" element={<AccountSecurity />} />
        <Route path="/account/organisation/:tab?" element={<OrganisationPage />} />
        <Route path="/account/invite" element={<InvitePage />} />
        <Route path="/account/support/:id" element={<SupportVisitPage />} />
        <Route path="/account/admin" element={<SiteSettings />} />
        <Route path="/account/admin/:tab" element={<SiteSettings />} />
        <Route path="/" element={<Home />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/support" element={<SupportPage />} />
        {/* Organiser pages name their game, like player pages: /build/<slug>/…, /gm/<slug>/…. */}
        <Route path="/build/:slug" element={<OrgGameScope app="build" />}>
          <Route index element={<Builder />} />
          <Route path="playtest" element={<Playtest />} />
          <Route path="setup" element={<ToGm sub="setup" />} />
          <Route path="walk" element={<RouteWalk />} />
          <Route path=":section" element={<Builder />} />
        </Route>
        <Route path="/gm/:slug" element={<OrgGameScope app="gm" />}>
          <Route index element={<GamesMaster />} />
          <Route path="teams" element={<Teams />} />
          <Route path="day" element={<EventDayPage />} />
          <Route path="setup" element={<CrewDay mode="setup" />} />
          <Route path="setup/walk" element={<KeepQuery to=".." />} />
          <Route path="rehearsal" element={<ToGm sub="setup" />} />
          <Route path="test" element={<DryRun />} />
          <Route path="dry-run" element={<ToGm sub="test" />} />
          <Route path="pack-up" element={<CrewDay mode="packup" />} />
          <Route path="print" element={<GmPrint />} />
          <Route path="pack-up/walk" element={<KeepQuery to=".." />} />
          <Route path="*" element={<ToGm />} />
        </Route>
        {/* Both apps start from your games on the hunt server. */}
        <Route path="/build" element={<GamesHome app="build" />} />
        <Route path="/build/games" element={<GamesHome app="build" />} />
        <Route path="/gm" element={<GamesHome app="gm" />} />
        {/* One game's page, from either list: its status and every way in. */}
        <Route path="/games/:slug" element={<GamePage />} />
        <Route path="/games" element={<Navigate to="/gm" replace />} />
        <Route path="/workshop" element={<Workshop />} />
        {/* Older links that didn't name a game: the same page in this device's last server game. */}
        <Route path="/test/rehearsal" element={<ToLastGm sub="setup" />} />
        <Route path="/setup/walk" element={<ToLastGm sub="setup/walk" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

/** Keep the page's manifest in step with the app the route belongs to, so Install installs that app. */
function AppManifest() {
  const { pathname } = useLocation();
  useEffect(() => setApp(appFor(pathname)), [pathname]);
  return null;
}

/** The browser tab's title follows the page and its game. */
function PageTitle() {
  const { pathname } = useLocation();
  const { games } = useGames();
  const title = pageTitle(pathname, (slug) => games.find((g) => g.slug === slug && (g.cloud || g.server))?.title);
  useEffect(() => { document.title = title; }, [title]);
  return null;
}

function ToGameJoin() {
  const { slug = '' } = useParams();
  return <Navigate to={`/g/${encodeURIComponent(slug)}/join`} replace />;
}

// What the browser tab says: the page, its game, then the app, so several open tabs can be told apart.
const BUILD: Record<string, string> = {
  '': 'Checkpoints', goal: 'Goal', teams: 'Teams', puzzles: 'Puzzles', phases: 'Phases', messages: 'Messages', map: 'Venue map', print: 'Print', issues: 'Issues',
  minigames: 'Mini-games', settings: 'Settings', features: 'How it plays', scoring: 'Scoring', sharing: 'Sharing', files: 'Files & versions', playtest: 'Preview', walk: 'Route walk',
};
const GM: Record<string, string> = { '': 'Console', teams: 'Teams', day: 'Event day', setup: 'Setup', test: 'Test run', print: 'Print', 'pack-up': 'Pack up' };
const ACCOUNT: Record<string, string> = { security: 'Your account', organisation: 'Organisation', admin: 'Site settings', support: 'Support visit', invite: 'Invite', forgot: 'Forgot your password?', reset: 'New password', remote: 'Sign in' };
const INFO: Record<string, string> = { help: 'Help', support: 'Support', privacy: 'Privacy', terms: 'Terms of use' };

/** `gameTitle`: the name of the game with this link, if this device knows it. */
export function pageTitle(pathname: string, gameTitle: (slug: string) => string | undefined): string {
  const [app = '', slug = '', sub = ''] = pathname.split('/').filter(Boolean);
  const game = slug && (gameTitle(slug) || slug);
  const say = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
  if (app === 'build') return !slug || slug === 'games' ? say('Builder', 'Cluehunt') : say(BUILD[sub], game, 'Builder');
  if (app === 'gm') return !slug ? say('Games Master', 'Cluehunt') : say(GM[sub], game, 'Games Master');
  if (app === 'games' || app === 'g') return say(game, 'Cluehunt');
  if (INFO[app]) return say(INFO[app], 'Cluehunt');
  if (app === 'about') return 'About Cluehunt';
  if (app === 'workshop') return say('Workshop', 'Cluehunt');
  if (app === 'account') return say(ACCOUNT[slug], 'Cluehunt');
  return 'Cluehunt';
}

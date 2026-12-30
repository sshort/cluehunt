/**
 * The version players and organisers see: the first two numbers from package.json, then the deploy's
 * own number, so it goes up by itself. No number (a developer's machine): "1.0-dev".
 */
export function appVersion(packageVersion: string, deploy: string | undefined): string {
  const [major, minor] = packageVersion.split('.');
  return /^[0-9]+$/.test(deploy ?? '') ? `${major}.${minor}.${deploy}` : `${major}.${minor}-dev`;
}

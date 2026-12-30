// Which build this is, put in by vite.config.ts: "1.0.312" from a deploy, "1.0-dev" on a developer's machine.
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
declare const __APP_BUILT__: string;

export const VERSION = __APP_VERSION__;
/** The commit it was built from (short); '' on a developer's machine. */
export const COMMIT = __APP_COMMIT__;
/** The day it was built, "2026-12-30". */
export const BUILT = __APP_BUILT__;

/** The version in pyproject.toml, filled in by vite.config.ts. */
declare const __APP_VERSION__: string;

export const VERSION = __APP_VERSION__;

/** Where users get the source of this version. A changed version must link to its own source here. */
export const SOURCE = "https://github.com/UptimeHMI/UptimeHMI";
export const WEBSITE = "https://uptimehmi.com/";
/** A new issue about a problem, with the version filled in. */
export const NEW_ISSUE = `${SOURCE}/issues/new?template=problem.yml&version=${VERSION}`;

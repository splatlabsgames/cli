/**
 * The worker as text, which the package carries so that a page needs no
 * second file. scripts/build.mjs puts it in when the package is built. Read
 * from its source, as in this repository, the package has none, and a game
 * is started with `workerUrl`.
 */
declare const __SPLAT_WORKER__: string | undefined;

export const WORKER_TEXT: string | undefined =
  typeof __SPLAT_WORKER__ === "string" ? __SPLAT_WORKER__ : undefined;

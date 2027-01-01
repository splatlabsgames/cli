/**
 * Builds the worker into one file's text, with the core and the language
 * inside. The package carries that text, and so does the example page.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
/** The package's own folder. */
export const HERE = path.join(ROOT, "packages/web-player");

/** What every bundle of the package is built with. */
export const BUNDLED = {
  // From the repository's root, so that the licenses are found by what was
  // read (scripts/licenses.mjs).
  absWorkingDir: ROOT,
  bundle: true,
  minify: true,
  target: "es2022",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
  metafile: true,
};

/** The worker's text, and what esbuild says went into it. */
export async function workerBuilt() {
  const {
    outputFiles: [{ text }],
    metafile,
  } = await build({
    ...BUNDLED,
    entryPoints: [path.join(HERE, "src/worker.ts")],
    format: "iife",
    write: false,
  });
  return { text, metafile };
}

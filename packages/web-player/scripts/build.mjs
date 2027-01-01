/**
 * Builds what npm gets, into dist/:
 *
 *   index.js, draw.js     the modules, with their types
 *   standalone.js         the player for a page with no build: React inside
 *   worker.js             the worker, for a site that starts it from a file
 *   styles.css
 *   THIRD_PARTY_LICENSES.txt   of what is inside standalone.js and the worker
 *
 *   pnpm build
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { build as bundle } from "esbuild";
import { build } from "tsdown";

import {
  asText,
  licensesOfPage,
  THIRD_PARTY,
} from "../../../scripts/licenses.mjs";
import { BUNDLED, HERE, workerBuilt } from "./worker.mjs";

const dist = path.join(HERE, "dist");
const worker = await workerBuilt();
const carried = { __SPLAT_WORKER__: JSON.stringify(worker.text) };

// The modules. What they need is installed beside them, but for the worker,
// which is in them as text.
await build({
  cwd: HERE,
  config: false,
  entry: ["src/index.ts", "src/draw.ts", "src/standalone.tsx"],
  format: "esm",
  platform: "neutral",
  target: "es2022",
  dts: true,
  sourcemap: true,
  clean: true,
  define: carried,
  copy: [{ from: "src/styles.css", to: "dist" }],
});
fs.writeFileSync(path.join(dist, "worker.js"), worker.text);

// The one file takes the place of the module that tsdown made of it, whose
// types are right for it. It has the styles in it too: the player's, and
// those of the parts it is built from.
const styles = [
  createRequire(path.join(HERE, "package.json")).resolve(
    "@splatlabsgames/ui/styles.css",
  ),
  path.join(HERE, "src/styles.css"),
]
  .map((file) => fs.readFileSync(file, "utf8"))
  .join("\n");
fs.rmSync(path.join(dist, "standalone.js.map"), { force: true });
const standalone = await bundle({
  ...BUNDLED,
  entryPoints: [path.join(HERE, "src/standalone.tsx")],
  outfile: path.join(dist, "standalone.js"),
  format: "esm",
  allowOverwrite: true,
  define: {
    ...BUNDLED.define,
    ...carried,
    __SPLAT_STYLES__: JSON.stringify(styles),
  },
});

const licenses = new Map(
  [worker.metafile, standalone.metafile]
    .flatMap(licensesOfPage)
    .map((license) => [license.name, license]),
);
fs.writeFileSync(
  path.join(dist, THIRD_PARTY),
  asText(
    "@splatscript/web-player",
    [...licenses.values()].sort((one, other) =>
      one.name.localeCompare(other.name, "en"),
    ),
  ),
);
console.log(`Built in ${dist}.`);

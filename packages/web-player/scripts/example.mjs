/**
 * The example page: the games in examples/, and one with a window, played
 * by the web player.
 *
 *   pnpm example                                  shows it, and again after each change
 *   node --import tsx scripts/example.mjs         only builds it, into example/dist
 */
import fs from "node:fs";
import path from "node:path";

import { context } from "esbuild";

import { writeGameFile } from "@splatscript/game-core";

import { BUNDLED, HERE, ROOT, workerBuilt } from "./worker.mjs";

const EXAMPLE = path.join(HERE, "example");
const outdir = path.join(EXAMPLE, "dist");
/** The games to play, by their folders. The last has a window. */
const GAMES = [
  "examples/cheese-cellar",
  "examples/stolen-colors",
  "tests/game/level-two",
];

/** A game's folder as its file, as `splat export` will make it. */
function gameFile(folder) {
  const files = new Map();
  for (const name of fs.readdirSync(folder, { recursive: true })) {
    const file = path.join(folder, name);
    // What starts with a dot is the tools' own.
    const isGames = !name.split(path.sep).some((part) => part.startsWith("."));
    // (A game in tests/ has a test.json, which says what it should do.)
    if (isGames && name !== "test.json" && fs.statSync(file).isFile())
      files.set(
        name.split(path.sep).join("/"),
        new Uint8Array(fs.readFileSync(file)),
      );
  }
  return writeGameFile(files, { name: path.basename(folder), splat: "0" });
}

fs.rmSync(outdir, { recursive: true, force: true });
fs.mkdirSync(path.join(outdir, "games"), { recursive: true });
for (const game of GAMES)
  fs.writeFileSync(
    path.join(outdir, "games", `${path.basename(game)}.game`),
    gameFile(path.join(ROOT, game)),
  );

const page = await context({
  ...BUNDLED,
  metafile: false,
  entryPoints: [path.join(EXAMPLE, "main.tsx")],
  outdir,
  format: "esm",
  define: {
    ...BUNDLED.define,
    __SPLAT_WORKER__: JSON.stringify((await workerBuilt()).text),
  },
});
await page.rebuild();
fs.copyFileSync(
  path.join(EXAMPLE, "index.html"),
  path.join(outdir, "index.html"),
);
if (process.argv.includes("--open")) {
  await page.watch();
  const { port } = await page.serve({ servedir: outdir, host: "127.0.0.1" });
  console.log(`The example is at http://localhost:${port} (Ctrl+C stops it).`);
} else {
  await page.dispose();
  console.log(`Built in ${outdir}.`);
}

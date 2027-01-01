// Makes the pages of Splat Studio from studio/, for the Go program to carry
// (internal/studio/page.go).
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";

import { licensesOfGo, licensesOfPage } from "./licenses.mjs";

const out = "internal/studio/web";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const { metafile } = await build({
  entryPoints: ["studio/src/main.tsx", "studio/src/play.tsx"],
  outdir: out,
  bundle: true,
  format: "iife",
  jsx: "automatic",
  minify: true,
  target: ["safari16", "chrome110"],
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".woff2": "file" },
  assetNames: "[name]",
  legalComments: "none",
  logLevel: "warning",
  metafile: true,
});
for (const page of ["index.html", "play.html"])
  await copyFile(`studio/${page}`, `${out}/${page}`);

// What the About box lists (internal/studio/about.go).
const others = [
  ...licensesOfPage(metafile),
  {
    name: "Nunito",
    text: (await readFile("studio/nunito-latin.license.txt", "utf8")).trim(),
  },
  // (Go wants the pages to be there.)
  ...licensesOfGo("./cmd/splat-studio"),
].sort((one, other) => one.name.localeCompare(other.name, "en"));
await writeFile(
  `${out}/licenses.json`,
  JSON.stringify({
    own: (await readFile("LICENSE", "utf8")).trim(),
    others,
  }),
);

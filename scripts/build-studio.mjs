// Makes the pages of Splat Studio from apps/studio/page/, for the Go program to carry
// (apps/studio/backend/page.go).
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";

import { licensesOfGo, licensesOfPage } from "./licenses.mjs";

const out = "apps/studio/backend/web";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const { metafile } = await build({
  entryPoints: [
    "apps/studio/page/src/main.tsx",
    "apps/studio/page/src/play.tsx",
  ],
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
  await copyFile(`apps/studio/page/${page}`, `${out}/${page}`);

// What the About box lists (apps/studio/backend/about.go).
const others = [
  ...licensesOfPage(metafile),
  {
    name: "Nunito",
    text: (
      await readFile("apps/studio/page/nunito-latin.license.txt", "utf8")
    ).trim(),
  },
  // (Go wants the pages to be there.)
  ...licensesOfGo("./apps/studio/cmd/splat-studio"),
].sort((one, other) => one.name.localeCompare(other.name, "en"));
await writeFile(
  `${out}/licenses.json`,
  JSON.stringify({
    own: (await readFile("LICENSE", "utf8")).trim(),
    others,
  }),
);

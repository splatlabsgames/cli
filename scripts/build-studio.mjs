// Makes the pages of Splat Studio from studio/, for the Go program to carry
// (internal/studio/page.go).
import { copyFile, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const out = "internal/studio/web";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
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
});
for (const page of ["index.html", "play.html"])
  await copyFile(`studio/${page}`, `${out}/${page}`);

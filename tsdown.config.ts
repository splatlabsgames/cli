import { defineConfig } from "tsdown";

/**
 * One file with the language inside, which the Go program carries
 * (internal/engine). It is a plain script, not a module: it leaves one
 * function behind, `splatscript`.
 */
export default defineConfig({
  entry: { host: "packages/game-core/src/main.ts" },
  outDir: "internal/engine/js",
  tsconfig: "packages/game-core/tsconfig.json",
  format: "iife",
  platform: "neutral",
  target: "es2022",
  deps: { alwaysBundle: [/^@splatlabsgames\//] },
  outputOptions: { entryFileNames: "host.js" },
  dts: false,
  sourcemap: false,
  minify: true,
  clean: true,
});

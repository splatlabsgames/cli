import { defineConfig } from "tsdown";

/**
 * Builds what npm gets: the core as modules, with their types. The one file
 * that the Go program carries is built at the repository's root, from
 * src/main.ts, which isn't in what this builds: nothing that index.ts exports reaches it,
 * and it reaches nothing that reads a zip.
 */
export default defineConfig({
  entry: ["src/index.ts"],
  format: "esm",
  platform: "neutral",
  target: "es2022",
  dts: true,
  sourcemap: true,
  clean: true,
});

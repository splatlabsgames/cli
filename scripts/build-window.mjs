// Makes the page of a game's window from shared/window/page/, for the Go program to carry
// (shared/window/window.go). The script is in the page itself: the page is
// given to the web view whole, and has no address to load anything from.
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const PLACE = "/* The script goes here. */";
const {
  outputFiles: [script],
} = await build({
  entryPoints: ["shared/window/page/src/main.ts"],
  bundle: true,
  format: "iife",
  minify: true,
  target: ["safari16", "chrome110"],
  legalComments: "none",
  logLevel: "warning",
  write: false,
});
const page = await readFile("shared/window/page/page.html", "utf8");
if (!page.includes(PLACE) || script.text.includes("</script"))
  throw new Error("The window's page can't be made.");
await writeFile(
  "shared/window/page.html",
  page.replace(PLACE, () => script.text.trim()),
);

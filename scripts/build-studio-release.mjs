/**
 * Makes Splat Studio for each system, in dist/studio/, and says how big each
 * is. They are plain programs: there is no installer, and nothing is signed.
 *
 *   pnpm studio:release
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";

import { asText, THIRD_PARTY } from "./licenses.mjs";
import { SYSTEMS } from "./systems.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist", "studio");
const run = promisify(execFile);
const { version } = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const { own, others } = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, "apps", "studio", "backend", "web", "licenses.json"),
    "utf8",
  ),
);
const inMB = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

fs.rmSync(OUT, { recursive: true, force: true });
// One after another: Go already uses the whole computer for one.
for (const {
  name,
  go: [os, arch],
} of SYSTEMS) {
  const isWindows = os === "windows";
  const file = path.join(OUT, name, `splat-studio${isWindows ? ".exe" : ""}`);
  await run(
    "go",
    [
      "build",
      "-trimpath",
      // Without the last, Windows opens a console beside the window.
      `-ldflags=-s -w -X github.com/splatlabsgames/splatscript/shared/cli.Version=${version}${isWindows ? " -H windowsgui" : ""}`,
      "-o",
      file,
      "./apps/studio/cmd/splat-studio",
    ],
    {
      cwd: ROOT,
      env: { ...process.env, CGO_ENABLED: "0", GOOS: os, GOARCH: arch },
    },
  );
  const beside = (name, text) =>
    fs.writeFileSync(path.join(path.dirname(file), name), text);
  beside("LICENSE.txt", `${own}\n`);
  beside(THIRD_PARTY, asText("Splat Studio", others));
  const program = fs.readFileSync(file);
  console.log(
    `${name.padEnd(14)} ${inMB(program.length)}, ${inMB(gzipSync(program).length)} zipped`,
  );
}
console.log("Splat Studio is in dist/studio/.");

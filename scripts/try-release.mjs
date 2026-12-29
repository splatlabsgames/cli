/**
 * Installs the npm packages in dist/ for the system this runs on, as someone
 * would, and plays with them. Then the same with the download.
 *
 *   pnpm release:build && pnpm release:try
 */
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { programOf, SYSTEMS } from "./systems.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const windows = process.platform === "win32";
const system = SYSTEMS.find(
  ({ npm: [platform, cpu] }) =>
    platform === process.platform && cpu === process.arch,
);
assert.ok(system, `No release is made for ${process.platform} ${process.arch}`);

const place = fs.mkdtempSync(path.join(os.tmpdir(), "splatscript-"));
const npm = (args, cwd) =>
  execFileSync("npm", args, { cwd, encoding: "utf8", shell: windows });
const { version } = JSON.parse(
  fs.readFileSync(path.join(ROOT, "dist/npm/splatscript/package.json"), "utf8"),
);

const script = (name, text) => {
  const file = path.join(place, name);
  fs.writeFileSync(file, text);
  return file;
};
const hello = script(
  "hello.splatscript",
  'when I start\n  say "Hello!"\n  exit "Bye", 3\nend\n',
);
const long = script(
  "long.splatscript",
  'when I start\n  say "Here"\n  wait 60 seconds\nend\n',
);
const game = path.join(place, "cheese-cellar");
fs.cpSync(path.join(ROOT, "examples/cheese-cellar"), game, { recursive: true });

async function tryOut(what, program, before = []) {
  const play = (args, input = "") => {
    const { status, stdout, stderr, error } = spawnSync(
      program,
      [...before, ...args],
      { encoding: "utf8", input },
    );
    if (error) throw error;
    return { status, stdout: stdout.replaceAll("\r\n", "\n"), stderr };
  };
  assert.equal(play(["version"]).stdout, `splat ${version}\n`);
  const said = play(["run", hello]);
  assert.match(said.stdout, /^Hello!\n/);
  assert.equal(said.status, 3, "a script's own exit code comes out");
  assert.equal(play(["dance"]).status, 2);
  const lost = play(["run", game], "2\nlook at the lamp\nyes\n");
  assert.match(lost.stdout, /In the dark, the rats find you\.\n$/);
  assert.equal(lost.status, 0);

  // Ctrl+C reaches everything the terminal runs, so the whole group gets it.
  if (!windows) {
    const child = spawn(program, [...before, "run", long], { detached: true });
    const code = new Promise((done) => child.on("exit", done));
    await new Promise((done) => child.stdout.once("data", done));
    process.kill(-child.pid, "SIGINT");
    assert.equal(await code, 130, "Ctrl+C stops it with its own code");
  }
  console.log(`${what} works`);
}

try {
  const packages = [system.name, "splatscript"].map((name) => {
    const [{ filename }] = JSON.parse(
      npm(
        ["pack", "--json", "--pack-destination", `"${place}"`].map((arg) =>
          windows ? arg : arg.replaceAll('"', ""),
        ),
        path.join(ROOT, "dist/npm", name),
      ),
    );
    return `./${filename.replace("@", "").replace("/", "-")}`;
  });
  script("package.json", '{ "private": true }\n');
  npm(["install", "--no-audit", "--no-fund", ...packages], place);
  await tryOut("The npm package", process.execPath, [
    path.join(place, "node_modules/splatscript/bin/splat.js"),
  ]);
  if (!windows)
    for (const name of ["splat", "splatscript"])
      await tryOut(
        `The npm command ${name}`,
        path.join(place, "node_modules/.bin", name),
      );

  const title = `splat-${version}-${system.name}`;
  execFileSync(
    // Windows has a tar of its own that reads zip files. Git's doesn't.
    windows ? `${process.env.SystemRoot}\\System32\\tar.exe` : "tar",
    [
      "-xf",
      path.join(
        ROOT,
        "dist/downloads",
        `${title}${windows ? ".zip" : ".tar.gz"}`,
      ),
      "-C",
      place,
    ],
  );
  await tryOut("The download", path.join(place, title, programOf(system)));
} finally {
  fs.rmSync(place, { recursive: true, force: true, maxRetries: 5 });
}

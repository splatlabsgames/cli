/**
 * Installs the npm packages in dist/ for the system this runs on, as someone
 * would, and plays with them. Then the same with the download.
 * (Installing the core and the web player gets what they need from npm.)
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
  const packages = [system.name, "splatscript", "game-core", "web-player"].map(
    (name) => {
      const [{ filename }] = JSON.parse(
        npm(
          ["pack", "--json", "--pack-destination", `"${place}"`].map((arg) =>
            windows ? arg : arg.replaceAll('"', ""),
          ),
          path.join(ROOT, "dist/npm", name),
        ),
      );
      return `./${filename.replace("@", "").replace("/", "-")}`;
    },
  );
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

  // The core plays the same game with no program, from a game's file.
  const core = script(
    "core.mjs",
    `import fs from "node:fs";
import path from "node:path";
import { createSession, readGameFile, writeGameFile } from "@splatscript/game-core";

const folder = process.argv[2];
const files = new Map();
for (const name of fs.readdirSync(folder, { recursive: true })) {
  const file = path.join(folder, name);
  if (fs.statSync(file).isFile())
    files.set(name.replaceAll("\\\\", "/"), new Uint8Array(fs.readFileSync(file)));
}
const read = readGameFile(writeGameFile(files, { name: "cheese-cellar", splat: "try" }));
if (read.problems) throw new Error(read.problems.join(" "));
const session = createSession(read.game);
const answers = ["2", "look at the lamp", "yes"];
const show = (events) => {
  for (const event of events) {
    if (event.is === "line") console.log(event.text);
    // What a game is won or lost with comes with its end.
    if (event.is === "end" && event.words) console.log(event.words);
  }
};
show(session.start());
for (let clock = 0; session.waits() !== "over" && clock < 600_000; clock += 10)
  show(
    session.waits() === "answer"
      ? session.answer(answers.shift() ?? "q", clock)
      : session.goOn(clock),
  );
`,
  );
  const played = execFileSync(process.execPath, [core, game], {
    cwd: place,
    encoding: "utf8",
  });
  assert.match(
    played.replaceAll("\r\n", "\n"),
    /In the dark, the rats find you\.\n$/,
  );
  console.log("The core works");

  // The web player's worker plays it too, as it is built: in a thread here,
  // which is told and heard as a page's worker is. Its view draws a line.
  const player = script(
    "player.mjs",
    `import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openGame } from "@splatscript/game-core";
import { after, GameView, NOTHING } from "@splatscript/web-player";
import { drawWindow } from "@splatscript/web-player/draw";

const folder = process.argv[2];
const files = new Map();
for (const name of fs.readdirSync(folder, { recursive: true })) {
  const file = path.join(folder, name);
  if (fs.statSync(file).isFile())
    files.set(name.replaceAll("\\\\", "/"), new Uint8Array(fs.readFileSync(file)));
}
const read = openGame(files, { name: "cheese-cellar", splat: "try" });
if (read.problems) throw new Error(read.problems.join(" "));
if (typeof drawWindow !== "function") throw new Error("No drawing.");

// What a page's worker has, made of what a thread has.
const worker = new Worker(
  \`const { parentPort, workerData } = require("node:worker_threads");
globalThis.postMessage = (message) => parentPort.postMessage(message);
globalThis.addEventListener = (_type, take) =>
  parentPort.on("message", (data) => take({ data }));
require("node:vm").runInThisContext(require("node:fs").readFileSync(workerData, "utf8"));\`,
  {
    eval: true,
    workerData: fileURLToPath(import.meta.resolve("@splatscript/web-player/worker.js")),
  },
);
const answers = ["2", "look at the lamp", "yes"];
let playing = NOTHING;
worker.on("message", (message) => {
  if (message.is !== "events") return;
  playing = after(playing, message.events);
  for (const event of message.events) {
    if (event.is === "ask") worker.postMessage({ do: "answer", text: answers.shift() ?? "q" });
    if (event.is !== "end") continue;
    const page = renderToStaticMarkup(
      createElement(GameView, { playing, onAnswer() {}, onAgain() {} }),
    );
    if (!page.includes("Play again")) throw new Error("The view has no button.");
    console.log(playing.lastWords);
    void worker.terminate();
  }
});
worker.postMessage({ do: "start", game: read.game, saved: {} });
`,
  );
  const shown = execFileSync(process.execPath, [player, game], {
    cwd: place,
    encoding: "utf8",
    timeout: 120_000,
  });
  assert.equal(
    shown.replaceAll("\r\n", "\n"),
    "In the dark, the rats find you.\n",
  );
  for (const file of ["standalone.js", "styles.css"])
    assert.ok(
      fs.statSync(
        path.join(place, "node_modules/@splatscript/web-player/dist", file),
      ).size > 0,
      `the web player has its ${file}`,
    );
  console.log("The web player works");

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

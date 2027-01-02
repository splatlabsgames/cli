/**
 * A game's file as the splat command writes it (`splat export`, which is Go),
 * read as a page reads it. This builds the command, so it isn't among the
 * other tests: `pnpm test:export` runs it, after the Go tests.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

import { openGame, readGameFile, type OpenGame } from "../../src/file";
import { gameFilesIn } from "../support/game";
import { readShared, SHARED, sharedTests } from "../support/shared";

const ROOT = path.join(SHARED, "..");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "splat-export-"));
const splat = path.join(
  scratch,
  process.platform === "win32" ? "splat.exe" : "splat",
);

before(() => {
  execFileSync("go", ["build", "-o", splat, "./apps/cli/cmd/splat"], {
    cwd: ROOT,
    stdio: "inherit",
  });
});
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

/** Runs `splat export` on a folder, and gives what it said and wrote. */
function exported(folder: string, to: string) {
  const file = path.join(scratch, to);
  const done = spawnSync(splat, ["export", folder, "-o", file, "--replace"], {
    encoding: "utf8",
  });
  return {
    code: done.status,
    out: done.stdout,
    err: done.stderr,
    bytes: fs.existsSync(file)
      ? new Uint8Array(fs.readFileSync(file))
      : undefined,
  };
}

function game(read: ReturnType<typeof readGameFile>): OpenGame {
  if ("problems" in read) throw new Error(read.problems.join("\n"));
  return read.game;
}

/** A game's folder, made of these files. A name that ends with "/" is a folder. */
function folderOf(name: string, files: Record<string, string | Uint8Array>) {
  const folder = path.join(scratch, name);
  for (const [own, data] of Object.entries(files)) {
    const at = path.join(folder, own);
    fs.mkdirSync(own.endsWith("/") ? at : path.dirname(at), {
      recursive: true,
    });
    if (!own.endsWith("/")) fs.writeFileSync(at, data);
  }
  return folder;
}

const GAME = 'when the game starts\n  say "Hi"\nend\n';
// The start of a PNG: what a picture is told by.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

const games = sharedTests().filter((name) => {
  const { scripts } = readShared(name);
  return name.startsWith("game/") && !scripts.has("main");
});

test("there are games to export", () => assert.ok(games.length > 30));

games.forEach((name, at) => {
  test(`${name}: what the command exports is the game on the disk`, () => {
    const { wanted } = readShared(name);
    const folder = path.join(SHARED, name, wanted.folder ?? "");
    const got = exported(folder, `${at}.game`);
    // A game with an error makes no file. (One that is only wrong with a part
    // of the language turned off, or begun at a level, is fine by itself.)
    const isWrong = (wanted.problems ?? []).some((problem) =>
      problem.includes(" error "),
    );
    if (isWrong && !wanted.disable && wanted.level === undefined) {
      assert.equal(got.code, 1, got.out + got.err);
      assert.equal(got.bytes, undefined);
      return;
    }
    assert.equal(got.code, 0, got.out + got.err);
    const read = game(readGameFile(got.bytes!));
    const about = { name: path.basename(path.resolve(folder)), splat: "dev" };
    assert.deepEqual(read.about, about);
    const onDisk = gameFilesIn(folder);
    // To the command, a test's own file is a data file like any other.
    const own = path.join(folder, "test.json");
    if (fs.existsSync(own))
      onDisk.files.set("test.json", new Uint8Array(fs.readFileSync(own)));
    assert.deepEqual(
      [...read.files.keys()].sort(),
      [...onDisk.files.keys()].sort(),
    );
    for (const [each, data] of onDisk.files)
      assert.deepEqual(read.files.get(each), data, each);
    // And it is the game that those files are, in memory.
    const open = game(openGame(onDisk.files, about, onDisk.folders));
    assert.deepEqual(read.folder, open.folder);
    assert.deepEqual(read.texts, open.texts);
    assert.deepEqual([...read.pictures.keys()], [...open.pictures.keys()]);
    assert.deepEqual([...read.sounds.keys()], [...open.sounds.keys()]);
  });
});

test("what a game can't use, and what it wrote, stays behind", () => {
  const folder = folderOf("yard", {
    "game.splatscript": GAME,
    "levels/yard/level.splatscript": "",
    "levels/empty/": "",
    "deep/er/": "",
    "images/tree.png": PNG,
    "notes.docx": "x",
    "sounds/song.mp3": "x",
    ".save/count.json": "3",
    ".DS_Store": "x",
  });
  const got = exported(folder, "yard.game");
  assert.equal(got.code, 0, got.err);
  assert.match(got.out, /^Left out: notes\.docx, sounds\/song\.mp3\.\nSaved /);
  const read = game(readGameFile(got.bytes!));
  assert.deepEqual(read.about, { name: "yard", splat: "dev" });
  assert.deepEqual(
    [...read.files.keys()],
    ["game.splatscript", "images/tree.png", "levels/yard/level.splatscript"],
  );
  // Its folders are all there, also those with nothing in them.
  assert.deepEqual(read.folder.folders, [
    "deep",
    "deep/er",
    "images",
    "levels",
    "levels/empty",
    "levels/yard",
    "sounds",
  ]);
  // The same game makes the same file.
  assert.deepEqual(exported(folder, "yard-again.game").bytes, got.bytes);
});

test("what the command won't export, a page wouldn't read", () => {
  const cases: [string, string | Uint8Array, string, string][] = [
    [
      "images/tree.png",
      "<svg onload=alert(1)>",
      "It isn't a PNG, a JPEG or a WebP picture.",
      "images/tree.png can't be used: it isn't a PNG, a JPEG or a WebP picture.",
    ],
    [
      "dialog.json",
      new Uint8Array([0xc3, 0x28]),
      "It isn't plain text. Save it as UTF-8.",
      "dialog.json can't be used: it isn't plain text. Save it as UTF-8.",
    ],
    [
      "addons/elf.addon",
      "not a zip",
      "That addon file can't be opened. It may be broken: export it again.",
      "addons/elf.addon can't be used. That addon file can't be opened. It may be broken: export it again.",
    ],
  ];
  cases.forEach(([name, data, says, reads], at) => {
    const folder = folderOf(`wrong-${at}`, {
      "game.splatscript": GAME,
      [name]: data,
    });
    const got = exported(folder, `wrong-${at}.game`);
    assert.equal(got.code, 1, name);
    assert.equal(got.bytes, undefined, name);
    assert.ok(got.err.includes(`: error: ${says}`), got.err);
    const onDisk = gameFilesIn(folder);
    assert.deepEqual(
      openGame(onDisk.files, { name: "x", splat: "dev" }, onDisk.folders),
      { problems: [reads] },
    );
  });
});

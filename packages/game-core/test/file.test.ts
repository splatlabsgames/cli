/** A game as one file: written, read back, and not believed. */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { zipSync, type Zippable } from "fflate";

import {
  GAME_ABOUT,
  GAME_BYTES,
  openGame,
  readGameFile,
  writeGameFile,
  type OpenGame,
} from "../src/file";
import type { Folder } from "../src/messages";
import { gameFilesIn } from "./support/game";
import { readShared, requestFor, SHARED, sharedTests } from "./support/shared";

const bytes = (text: string) => new TextEncoder().encode(text);
const ABOUT = { name: "My Game", splat: "0.11.0" };
const GAME = 'when the game starts\n  say "Hi"\nend\n';
// The start of a PNG: what a picture is told by.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

const about = (said: unknown = { game: 1, ...ABOUT }) =>
  bytes(JSON.stringify(said));

/** A zip of these files, with the game's own file unless it is given. */
const zipOf = (files: Record<string, Uint8Array | string>) => {
  const zip: Zippable = {};
  for (const [name, data] of Object.entries({
    [GAME_ABOUT]: about(),
    ...files,
  }))
    zip[name] = typeof data === "string" ? bytes(data) : data;
  return zipSync(zip);
};

function game(read: ReturnType<typeof readGameFile>): OpenGame {
  if ("problems" in read) throw new Error(read.problems.join("\n"));
  return read.game;
}
const problems = (read: ReturnType<typeof readGameFile>) =>
  "problems" in read ? read.problems : [];

/** A game's folder with each list in one order, whoever made it. */
const inOrder = (folder: Folder) => ({
  ...folder,
  scripts: [...folder.scripts].sort((one, other) =>
    one.name < other.name ? -1 : 1,
  ),
  folders: [...folder.folders].sort(),
  ...(folder.images ? { images: [...folder.images].sort() } : {}),
});

const games = sharedTests().filter((name) => {
  const { scripts } = readShared(name);
  return name.startsWith("game/") && !scripts.has("main");
});

test("there are games to read", () => assert.ok(games.length > 30));

for (const name of games) {
  test(`${name}: written as a file and read back, it is the same game`, () => {
    const { wanted, scripts, files } = readShared(name);
    const folder = path.join(SHARED, name, wanted.folder ?? "");
    const onDisk = gameFilesIn(folder);
    const file = writeGameFile(onDisk.files, ABOUT, onDisk.folders);
    const read = game(readGameFile(file));
    assert.deepEqual(read.about, ABOUT);
    assert.deepEqual(
      [...read.files.keys()].sort(),
      [...onDisk.files.keys()].sort(),
    );
    for (const [own, data] of onDisk.files)
      assert.deepEqual(read.files.get(own), data, own);
    // What the other tests give the engine for this folder. They list only
    // the folders that scripts and levels are in: a game's file has them all.
    const asked = inOrder(requestFor(scripts, wanted, files).folder!);
    const found = inOrder(read.folder);
    assert.deepEqual({ ...found, folders: [] }, { ...asked, folders: [] });
    for (const each of asked.folders)
      assert.ok(found.folders.includes(each), each);
    // The same game always makes the same file.
    assert.deepEqual(writeGameFile(onDisk.files, ABOUT, onDisk.folders), file);
    // And one that is read is the one that was in memory.
    const open = game(openGame(onDisk.files, ABOUT, onDisk.folders));
    assert.deepEqual(open.folder, read.folder);
    assert.deepEqual(open.texts, read.texts);
    assert.deepEqual([...open.pictures.keys()], [...read.pictures.keys()]);
  });
}

test("a game's scripts and folders are in the order a disk is walked in", () => {
  const read = game(
    readGameFile(
      zipOf({
        "levels/yard/level.splatscript": "",
        "levels/yard.splatscript": "",
        "zebra.splatscript": "",
        "game.splatscript": GAME,
        "Levels2/a.splatscript": "",
        "levels/den/rock.splatscript": "",
      }),
    ),
  );
  assert.deepEqual(
    read.folder.scripts.map(({ name }) => name),
    [
      "Levels2/a",
      "game",
      "levels/den/rock",
      "levels/yard/level",
      "levels/yard",
      "zebra",
    ],
  );
  assert.deepEqual(read.folder.folders, [
    "Levels2",
    "levels",
    "levels/den",
    "levels/yard",
  ]);
});

test("a game's words, pictures and levels are all found", () => {
  const read = game(
    readGameFile(
      zipOf({
        "game.splatscript": GAME,
        "dialog.json": '{"a":1}',
        "notes.txt": "Hello",
        "images/tree.png": PNG,
        "levels/yard/level.json": '{"ground":[]}',
        "levels/empty/": new Uint8Array(),
      }),
    ),
  );
  assert.deepEqual(read.folder.images, ["images/tree.png"]);
  assert.deepEqual(read.folder.maps, { "levels/yard": '{"ground":[]}' });
  assert.ok(read.folder.folders.includes("levels/empty"));
  assert.deepEqual([...read.pictures.keys()], ["images/tree.png"]);
  assert.deepEqual(
    read.texts.map(({ path, kind }) => `${kind} ${path}`),
    [
      "data dialog.json",
      "script game.splatscript",
      "data levels/yard/level.json",
      "data notes.txt",
    ],
  );
});

test("the folders around one with nothing in it are found too", () => {
  const read = game(
    readGameFile(
      zipOf({
        "game.splatscript": GAME,
        "rooms/old/attic/": new Uint8Array(),
      }),
    ),
  );
  assert.deepEqual(read.folder.folders, [
    "rooms",
    "rooms/old",
    "rooms/old/attic",
  ]);
});

test("what the tools keep, and what a Mac adds, is left out", () => {
  const read = game(
    readGameFile(
      zipOf({
        "game.splatscript": GAME,
        ".saved/scores.json": "[1]",
        ".DS_Store": new Uint8Array([0, 1, 2]),
        "levels/.hidden/thing.exe": new Uint8Array([0x4d, 0x5a]),
        "__MACOSX/._game.splatscript": new Uint8Array([0, 5]),
      }),
    ),
  );
  assert.deepEqual([...read.files.keys()], ["game.splatscript"]);
});

test("a game zipped by hand, with its folder around it, is read", () => {
  const read = game(
    readGameFile(
      zipSync({
        "my-game/.splat.json": about(),
        "my-game/game.splatscript": bytes(GAME),
        "my-game/levels/yard/level.splatscript": bytes(""),
      }),
    ),
  );
  assert.deepEqual(
    [...read.files.keys()],
    ["game.splatscript", "levels/yard/level.splatscript"],
  );
});

test("its name is cleaned, and short", () => {
  const read = game(
    readGameFile(
      zipOf({
        [GAME_ABOUT]: about({
          game: 1,
          name: `  The\u001b[31m Cellar\n${"x".repeat(300)}`,
          splat: 7,
        }),
        "game.splatscript": GAME,
      }),
    ),
  );
  assert.ok(read.about.name.startsWith("The[31m Cellar x"));
  assert.equal(read.about.name.length, 100);
  assert.equal(read.about.splat, "");
});

const NOT_A_GAME =
  "This isn't a game file. Make one with Export in Splat Studio.";
const NOT_OPEN =
  "This game file can't be opened. It may be broken: export it again.";
const TOO_BIG = "This game is too big. A game's file can hold 64 MB.";

test("a file that isn't a zip, or has no .splat.json, isn't a game", () => {
  assert.deepEqual(problems(readGameFile(bytes("hello"))), [NOT_OPEN]);
  assert.deepEqual(problems(readGameFile(new Uint8Array())), [NOT_OPEN]);
  assert.deepEqual(
    problems(readGameFile(zipSync({ "game.splatscript": bytes(GAME) }))),
    [NOT_A_GAME],
  );
  for (const said of [[], "game", { game: "1", name: "x" }, { game: 1 }])
    assert.deepEqual(
      problems(
        readGameFile(
          zipOf({ [GAME_ABOUT]: about(said), "game.splatscript": GAME }),
        ),
      ),
      [NOT_A_GAME],
      JSON.stringify(said),
    );
});

test("a game from a newer Splat Studio says so", () => {
  assert.deepEqual(
    problems(
      readGameFile(
        zipOf({
          [GAME_ABOUT]: about({ game: 2, name: "x" }),
          "game.splatscript": GAME,
        }),
      ),
    ),
    [
      "This game file is from a newer Splat Studio. Update the program that opens it.",
    ],
  );
});

test("a zip with no game in it says so", () => {
  assert.deepEqual(problems(readGameFile(zipOf({ "notes.txt": "Hi" }))), [
    "There is no game in this file. A game has a game.splatscript in it, or a folder called levels.",
  ]);
});

test("every file a game can't use is named", () => {
  assert.deepEqual(
    problems(
      readGameFile(
        zipOf({
          "game.splatscript": GAME,
          "run.exe": new Uint8Array([0x4d, 0x5a]),
          "page.html": "<script>alert(1)</script>",
          "levels/yard/song.mp3": new Uint8Array([1, 2, 3]),
        }),
      ),
    ),
    [
      "A game can't use the file levels/yard/song.mp3.",
      "A game can't use the file page.html.",
      "A game can't use the file run.exe.",
    ],
  );
});

test("a file is what its name says, or the game isn't read", () => {
  const cases: [string, Uint8Array | string, string][] = [
    [
      "images/tree.png",
      "<svg onload=alert(1)>",
      "images/tree.png can't be used: it isn't a PNG, a JPEG or a WebP picture.",
    ],
    [
      "hero.splatscript",
      new Uint8Array([0x73, 0xff, 0xfe]),
      "hero.splatscript can't be used: it isn't plain text. Save it as UTF-8.",
    ],
    [
      "dialog.json",
      new Uint8Array([0xc3, 0x28]),
      "dialog.json can't be used: it isn't plain text. Save it as UTF-8.",
    ],
    [
      "addons/elf.addon",
      "not a zip",
      "addons/elf.addon can't be used. That addon file can't be opened. It may be broken: export it again.",
    ],
  ];
  for (const [name, data, wanted] of cases)
    assert.deepEqual(
      problems(readGameFile(zipOf({ "game.splatscript": GAME, [name]: data }))),
      [wanted],
      name,
    );
});

test("a name that some systems can't have, or that leaves the game, isn't read", () => {
  for (const name of [
    "../outside.json",
    "levels/../../outside.json",
    "con.json",
    "a:b.json",
    "levels/yard /level.json",
    "back\\slash.json",
  ])
    assert.match(
      problems(
        readGameFile(zipOf({ "game.splatscript": GAME, [name]: "{}" })),
      ).join("\n"),
      /can't be used: some systems can't have a file with that name\.|can't be opened/,
      name,
    );
});

test("two names that differ only in their capitals aren't read", () => {
  assert.deepEqual(
    problems(
      readGameFile(
        zipOf({
          "game.splatscript": GAME,
          "hero.splatscript": "",
          "Hero.splatscript": "",
        }),
      ),
    ),
    [
      "hero.splatscript can't be used: only its capitals differ from Hero.splatscript.",
    ],
  );
});

/** Where the zip's list has each file, by name. */
function listed(zip: Uint8Array): Map<string, number> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const found = new Map<string, number>();
  let at = view.getUint32(zip.length - 6, true);
  while (at + 46 <= zip.length && view.getUint32(at, true) === 0x02014b50) {
    const named = view.getUint16(at + 28, true);
    found.set(
      new TextDecoder().decode(zip.subarray(at + 46, at + 46 + named)),
      at,
    );
    at +=
      46 +
      named +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return found;
}

/** The zip, with the size its list gives a file changed. */
function lying(zip: Uint8Array, name: string, size: number): Uint8Array {
  const lie = zip.slice();
  new DataView(lie.buffer).setUint32(listed(lie).get(name)! + 24, size, true);
  return lie;
}

test("a file is never bigger than the zip says it is", () => {
  // Ten million letters in a few thousand bytes.
  const big = "x".repeat(10_000_000);
  const zip = zipOf({ "game.splatscript": GAME, "notes.txt": big });
  assert.ok(zip.length < 100_000);
  // (As it is, it is only too big for a text file.)
  assert.deepEqual(problems(readGameFile(zip)), [
    "notes.txt can't be used: it is too big: it can be 4 MB.",
  ]);
  for (const size of [0, 10, 9_999_999, 10_000_001])
    assert.deepEqual(
      problems(readGameFile(lying(zip, "notes.txt", size))),
      [NOT_OPEN],
      String(size),
    );
});

test("a game that says it is too big is not unpacked", () => {
  const zip = zipOf({ "game.splatscript": GAME, "notes.txt": "Hi" });
  const began = Date.now();
  assert.deepEqual(
    problems(readGameFile(lying(zip, "notes.txt", GAME_BYTES + 1))),
    [TOO_BIG],
  );
  assert.deepEqual(
    problems(readGameFile(lying(zip, "notes.txt", 0xfffffffe))),
    [TOO_BIG],
  );
  assert.ok(Date.now() - began < 1000);
});

test("a zip that is locked, or cut short, can't be opened", () => {
  const zip = zipOf({ "game.splatscript": GAME });
  const locked = zip.slice();
  const at = listed(locked).get("game.splatscript")! + 8;
  new DataView(locked.buffer).setUint16(at, 1, true);
  assert.deepEqual(problems(readGameFile(locked)), [NOT_OPEN]);
  assert.deepEqual(problems(readGameFile(zip.slice(0, zip.length - 30))), [
    NOT_OPEN,
  ]);
  assert.deepEqual(problems(readGameFile(zip.slice(40))), [NOT_OPEN]);
});

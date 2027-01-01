/** The files a game's scripts read and write, when the game is in memory. */
import assert from "node:assert/strict";
import test from "node:test";

import { LIMITS } from "../src/files";
import { answerFiles, readFile, writeFile, type Saved } from "../src/saved";

const bytes = (text: string) => new TextEncoder().encode(text);

const own = new Map([
  ["dialog.json", bytes('{"hello":"Hi!"}')],
  ["notes.txt", bytes("Feed the cat.")],
  ["town/prices.json", bytes('{"bread":2}')],
  ["hero.splatscript", bytes('say "Hi"')],
  ["broken.json", new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])],
  ["marked.txt", new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69])],
]);

test("a game's own JSON and text files are read", () => {
  assert.deepEqual(readFile("dialog.json", own, {}), {
    text: '{"hello":"Hi!"}',
  });
  assert.deepEqual(readFile("notes.txt", own, {}), { text: "Feed the cat." });
  assert.deepEqual(readFile("town/prices.json", own, {}), {
    text: '{"bread":2}',
  });
  // The mark some programs put before the words is no part of them.
  assert.deepEqual(readFile("marked.txt", own, {}), { text: "Hi" });
});

test("a file that isn't there has no text, and is no problem", () => {
  assert.deepEqual(readFile("none.json", own, {}), { text: null });
  assert.deepEqual(readFile("cellar/none.json", own, {}), { text: null });
});

test("what the game wrote is read before what it came with", () => {
  const saved: Saved = { "dialog.json": '{"hello":"Bye!"}' };
  assert.deepEqual(readFile("dialog.json", own, saved), {
    text: '{"hello":"Bye!"}',
  });
  // The game's own file wasn't changed.
  assert.deepEqual(readFile("dialog.json", own, {}), {
    text: '{"hello":"Hi!"}',
  });
});

test("a script can't read what isn't a JSON or text file, or is outside the game", () => {
  for (const name of [
    "hero.splatscript",
    "../secrets.json",
    "/etc/passwd",
    ".saved/dialog.json",
    "town\\prices.json",
  ])
    assert.deepEqual(
      readFile(name, own, {}),
      { text: null, problem: "a script can't have it" },
      name,
    );
});

test("a name with other capitals is a problem, not another file", () => {
  assert.deepEqual(readFile("Dialog.json", own, {}), {
    text: null,
    problem: '"dialog.json" is there, with other capitals',
  });
  assert.deepEqual(readFile("Town/prices.json", own, {}), {
    text: null,
    problem: '"town" is there, with other capitals',
  });
  const saved: Saved = { "scores.json": "[]" };
  assert.equal(
    writeFile("Scores.json", "[1]", saved),
    '"scores.json" is there, with other capitals',
  );
  assert.deepEqual(saved, { "scores.json": "[]" });
});

test("a file that isn't plain text, or is too big, is a problem", () => {
  assert.deepEqual(readFile("broken.json", own, {}), {
    text: null,
    problem: "it isn't plain text. Save it as UTF-8",
  });
  const big = new Map([["big.json", new Uint8Array(LIMITS.data + 1).fill(32)]]);
  assert.deepEqual(readFile("big.json", big, {}), {
    text: null,
    problem: "it is too big for a script",
  });
});

test("a game writes JSON files only, and they are kept apart", () => {
  const saved: Saved = {};
  assert.equal(writeFile("scores.json", "[1]", saved), undefined);
  assert.equal(writeFile("town/doors.json", "{}", saved), undefined);
  assert.deepEqual(saved, { "scores.json": "[1]", "town/doors.json": "{}" });
  for (const name of ["notes.txt", "hero.splatscript", "../scores.json"])
    assert.equal(writeFile(name, "x", saved), "a script can't write it", name);
  assert.deepEqual(Object.keys(saved), ["scores.json", "town/doors.json"]);
});

test("what a game keeps has a limit, and a file at it can still be written again", () => {
  const saved: Saved = {};
  const half = "x".repeat(LIMITS.saved / 2);
  assert.equal(writeFile("one.json", half, saved), undefined);
  assert.equal(writeFile("two.json", half, saved), undefined);
  assert.equal(
    writeFile("three.json", "x", saved),
    "what a game keeps can be 10 MB in all, and this is past it",
  );
  assert.equal(saved["three.json"], undefined);
  // Writing a file again takes the place of what it had.
  assert.equal(writeFile("two.json", half, saved), undefined);
  assert.equal(writeFile("two.json", "[]", saved), undefined);
  assert.equal(writeFile("three.json", "x", saved), undefined);
});

test("files with nothing in them count too", () => {
  const saved: Saved = {};
  const most = LIMITS.saved / LIMITS.block;
  let problem: string | undefined;
  let written = 0;
  while (written <= most && !problem) {
    problem = writeFile(`f${written}.json`, "1", saved);
    if (!problem) written += 1;
  }
  assert.equal(written, most);
});

test("what a game asks for is answered in its order, by its tokens", () => {
  const saved: Saved = {};
  const answers = answerFiles(
    [
      { token: "t4", name: "scores.json", text: "[7]" },
      { token: "t5", name: "scores.json" },
      { token: "t6", name: "notes.txt" },
      { token: "t7", name: "notes.txt", text: "no" },
    ],
    own,
    saved,
  );
  assert.deepEqual(answers, [
    { token: "t4", text: null },
    { token: "t5", text: "[7]" },
    { token: "t6", text: "Feed the cat." },
    { token: "t7", text: null, problem: "a script can't write it" },
  ]);
  assert.deepEqual(saved, { "scores.json": "[7]" });
});

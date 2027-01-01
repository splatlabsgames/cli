import assert from "node:assert/strict";
import { test } from "node:test";

import type { StudioEvent } from "../src/backend";
import { BLOCK, MOST } from "../../packages/web-player/src/long";
import {
  after,
  notExported,
  placeOf,
  QUIET,
  summary,
  type Terminal,
} from "../src/terminal";

const run = (
  what: "run" | "test" | "format",
  more: Partial<Extract<StudioEvent, { is: "run" }>> = {},
): StudioEvent => ({
  is: "run",
  what,
  state: "going",
  windowed: false,
  ...more,
});
const note = (text: string): StudioEvent => ({
  is: "line",
  kind: "note",
  text,
});
const tested = (file: string): StudioEvent => ({
  is: "tested",
  file,
  tests: [],
  skipped: [],
});

const shown = ({ entries }: Terminal) =>
  entries.map((entry) => {
    switch (entry.is) {
      case "problem":
        return entry.problem.message;
      case "error":
        return entry.message;
      case "tested":
        return entry.tested.file;
      default:
        return entry.text;
    }
  });

test("a run says how it began and ended", () => {
  let at = after(QUIET, [run("run", { title: "Cellar" }), note("hm")], "x");
  assert.deepEqual(shown(at), ["Playing Cellar…", "hm"]);
  at = after(at, [run("run", { state: "asking" })], null);
  assert.equal(at.run!.state, "asking");
  at = after(
    at,
    [
      { is: "end", code: 0, words: "You win.", ended: true },
      run("run", { state: "over", code: 0 }),
    ],
    null,
  );
  assert.deepEqual(shown(at).slice(2), ["The game is over. You win."]);
  // The next one begins with nothing of the last.
  at = after(at, [run("run", { title: "Cellar" })], null);
  at = after(at, [{ is: "end", code: 0, stopped: true }], null);
  assert.deepEqual(shown(at), ["Playing Cellar…", "Stopped."]);
});

test("a game that isn't exported for its errors shows them", () => {
  let at = after(QUIET, [run("run", { title: "Cellar" }), note("hm")], "x");
  at = after(at, [run("run", { state: "over", code: 0 })], null);
  const problem = {
    file: "game.splatscript",
    line: 2,
    column: 3,
    severity: "error",
    message: "There is no step called dance.",
  };
  const told = notExported(at, "Cellar", [problem]);
  assert.deepEqual(shown(told), [
    "Exporting Cellar…",
    "There is no step called dance.",
    "Cellar has an error, so no file was made of it.",
  ]);
  // Nothing of the last run is left, and each row has a number of its own.
  assert.equal(new Set(told.entries.map(({ id }) => id)).size, 3);
  assert.ok(told.entries.every(({ id }) => id >= at.nextId));
  assert.equal(told.run!.state, "over");
});

test("the open script's results are first, with what it logged", () => {
  const at = after(
    QUIET,
    [
      run("test", { title: "Cellar" }),
      note("from a"),
      tested("a"),
      tested("b"),
      note("from c"),
      tested("levels\\c"),
      tested("d"),
      { is: "end", code: 0, passed: 2, failed: 1, around: 0, notTested: ["e"] },
    ],
    "levels/c",
  );
  assert.deepEqual(shown(at), [
    "Testing Cellar…",
    "from a",
    "from c",
    "levels\\c",
    "a",
    "b",
    "d",
    "3 tests: 2 passed, 1 failed",
    "Not tested, for its errors: e",
  ]);
});

test("a test of one script, and one with nothing to test", () => {
  const path = "levels/a/rat-king.splatscript";
  const start = run("test", { title: "Cellar", path });
  const none: StudioEvent = { is: "end", code: 0, passed: 0, failed: 0 };
  assert.deepEqual(shown(after(QUIET, [start, none], null)), [
    "Testing rat king…",
    "rat king has no tests. A test is a rule that begins with: when testing",
  ]);
  const stopped = run("test", { state: "over", stopped: true });
  assert.deepEqual(shown(after(QUIET, [start, stopped], null)).slice(1), [
    "Stopped.",
  ]);
});

test("only the newest stay, and it is said how many went", () => {
  const many = Array.from({ length: MOST }, (_, at) => note(String(at)));
  const at = after(QUIET, [...many, note("a"), note("b")], null);
  assert.equal(at.entries.length, MOST - BLOCK + 2);
  assert.equal(at.left, BLOCK);
  assert.equal(shown(at)[0], String(BLOCK));
  const more = after(at, [{ is: "left-out", count: 40 }], null);
  assert.equal(more.left, BLOCK + 40);
  // What was never here isn't counted among what went from here.
  assert.equal(more.gone, BLOCK);
  assert.equal(new Set(at.entries.map(({ id }) => id)).size, at.entries.length);
});

test("the words of splat test", () => {
  assert.equal(summary(1, 0, 0), "1 test: 1 passed");
  assert.equal(
    summary(0, 1, 1),
    "1 test: 1 failed, and 1 rule around it failed",
  );
  assert.equal(
    summary(2, 1, 2),
    "3 tests: 2 passed, 1 failed, and 2 rules around them failed",
  );
  const check = { text: "", went: "failed" as const };
  assert.equal(placeOf({ ...check, line: 3, file: "a" }, "a"), " (line 3)");
  assert.equal(
    placeOf({ ...check, line: 3, file: "b" }, "a"),
    " (line 3 of b)",
  );
  assert.equal(placeOf(check, "a"), "");
});

test("Format says what it did", () => {
  const over = (stopped: boolean) =>
    run("format", { state: "over", code: 0, stopped });
  const start = after(
    QUIET,
    [
      run("format", { title: "Cellar" }),
      { is: "line", kind: "out", text: "Formatted 1 of 2 scripts." },
    ],
    null,
  );
  assert.deepEqual(shown(after(start, [over(false)], null)), [
    "Formatting Cellar…",
    "Formatted 1 of 2 scripts.",
  ]);
  assert.equal(shown(after(start, [over(true)], null)).at(-1), "Stopped.");
});

import assert from "node:assert/strict";
import { test } from "node:test";

import { after, NOTHING, type PlayEvent } from "../src/playing";

const line = (text: string): PlayEvent => ({ is: "line", kind: "out", text });
const ask: PlayEvent = {
  is: "ask",
  prompt: "> ",
  lines: [{ text: "1. Go" }],
};

test("a text game is as it is in a terminal", () => {
  let at = after(NOTHING, [line("Hi"), ask]);
  assert.equal(at.ask?.lines[0]?.text, "1. Go");
  at = after(at, [{ is: "answer", text: "1" }, line("You go.")]);
  assert.equal(at.ask, null);
  assert.deepEqual(
    at.lines.map(({ text }) => text),
    ["Hi", "> 1", "You go."],
  );
  at = after(at, [{ is: "end", code: 0, words: "You win.", ended: true }]);
  assert.equal(at.isOver, true);
  assert.deepEqual(
    at.lines.slice(-2).map(({ text }) => text),
    ["You win.", "The game is over."],
  );
  // The next game is in the same window.
  at = after(at, [{ is: "start", game: true, window: false }, line("Hi")]);
  assert.deepEqual([at.lines.length, at.isOver], [1, false]);
  at = after(at, [{ is: "clear" }, line("New")]);
  assert.equal(at.lines.length, 1);
});

test("what a game ended with is kept, for a view with no list of lines", () => {
  let at = after(NOTHING, [{ is: "end", code: 0, words: "You win." }]);
  assert.equal(at.lastWords, "You win.");
  at = after(at, [{ is: "start", game: true, window: true }]);
  assert.equal(at.lastWords, "");
  at = after(at, [{ is: "end", code: 0, stopped: true }]);
  assert.deepEqual([at.lastWords, at.lines.at(-1)?.text], ["", "Stopped."]);
});

test("a game that can't be played says why, as a terminal does", () => {
  const at = after(NOTHING, [
    {
      is: "problem",
      file: "levels/hall/cat.splatscript",
      line: 3,
      column: 7,
      endColumn: 9,
      severity: "error",
      message: "This text has no end.",
    },
    { is: "problem", file: "cellar", severity: "error", message: "No levels." },
    { is: "error", message: "The game took too long." },
    { is: "end", code: 1 },
  ]);
  assert.deepEqual(
    at.lines.map(({ text, from }) => [text, from]),
    [
      [
        "levels/hall/cat.splatscript:3:7: error: This text has no end.",
        "studio",
      ],
      ["cellar: error: No levels.", "studio"],
      ["The game took too long.", "studio"],
      ["The game is over.", "studio"],
    ],
  );
  assert.equal(at.isOver, true);
});

test("a frame changes nothing here: the window is drawn from it", () => {
  const at = after(NOTHING, [
    { is: "frame", frame: { background: "black", title: "", icon: "" } },
  ]);
  assert.deepEqual(at, NOTHING);
});

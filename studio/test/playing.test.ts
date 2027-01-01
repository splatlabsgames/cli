import assert from "node:assert/strict";
import { test } from "node:test";

import type { StudioEvent } from "../src/backend";
import { after, NOTHING } from "../src/playing";

const line = (text: string): StudioEvent => ({ is: "line", kind: "out", text });
const ask: StudioEvent = {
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

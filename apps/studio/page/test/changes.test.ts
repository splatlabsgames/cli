import assert from "node:assert/strict";
import { test } from "node:test";

import { changesTo } from "../src/changes";

const changed = (before: string, after: string) => {
  const changes = changesTo(before, after);
  // From the end, so the places before it stay right.
  return changes.reduceRight(
    (text, { from, to, insert }) =>
      text.slice(0, from) + insert + text.slice(to),
    before,
  );
};

test("formatting only changes the spaces between words", () => {
  const before = '\n\nwhen I move\nsay "hi"   \n\n\n\n  say "x"\nend';
  const after = 'when I move\n  say "hi"\n  say "x"\nend\n';
  assert.equal(changed(before, after), after);
  for (const { from, to, insert } of changesTo(before, after))
    assert.equal(before.slice(from, to).trim() + insert.trim(), "");
});

test("anything else is the part that isn't the same", () => {
  assert.deepEqual(changesTo("a big cat", "a small cat"), [
    { from: 2, to: 5, insert: "small" },
  ]);
  for (const [before, after] of [
    ["", "a"],
    ["a", ""],
    ["aa", "aaa"],
    ["aaa", "aa"],
    ["a\nb", "a\nc\nb"],
    ["x y", "y x"],
    ["same", "same"],
  ] as const)
    assert.equal(changed(before, after), after);
});

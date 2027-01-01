import assert from "node:assert/strict";
import { test } from "node:test";

import { BLOCK, blocksOf, isSame, MOST, trimmed } from "../src/long";

const upTo = (count: number) => Array.from({ length: count }, (_, at) => at);

test("a list keeps its newest lines, and loses whole blocks", () => {
  const all = upTo(MOST);
  assert.deepEqual(trimmed(all, 0), { lines: all, gone: 0 });
  const { lines, gone } = trimmed(upTo(MOST + BLOCK + 1), BLOCK);
  assert.equal(gone, 3 * BLOCK);
  assert.equal(lines[0], 2 * BLOCK);
  assert.equal(lines.at(-1), MOST + BLOCK);
});

test("a block stays the same when older ones go and newer lines come", () => {
  const before = blocksOf(upTo(MOST), 0);
  const { lines, gone } = trimmed(upTo(MOST + 1), 0);
  const after = blocksOf(lines, gone);
  const same = after.filter(({ key, lines }) =>
    before.some((old) => old.key === key && isSame(old.lines, lines)),
  );
  assert.equal(before.length, MOST / BLOCK);
  // All but the one with the new line.
  assert.equal(same.length, after.length - 1);
});

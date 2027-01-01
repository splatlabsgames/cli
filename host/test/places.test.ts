import assert from "node:assert/strict";
import test from "node:test";

import { emptyLevel, type LevelMap } from "../src/level";
import { cellsOf, saidOf, type Said } from "../src/places";

const nobody: Said = {};
/** The cells as "column,row", and "-" for one that only the game knows. */
const cells = (map: LevelMap, ...things: readonly Said[]): string =>
  cellsOf(map, things)
    .map((cell) => (cell ? `${cell.column},${cell.row}` : "-"))
    .join(" ");

test("a thing that doesn't say where it is is in the first empty cell", () => {
  const map = emptyLevel(3, 2);
  assert.equal(cells(map, nobody), "1,1");
  // A row at a time, in the order they are given.
  assert.equal(cells(map, nobody, nobody, nobody, nobody), "1,1 2,1 3,1 1,2");
  // One that says where it is comes first, wherever it is in the list.
  assert.equal(
    cells(map, nobody, { column: 1, row: 1 }, nobody),
    "2,1 1,1 3,1",
  );
  assert.equal(cells({ ...map, hero: { column: 1, row: 1 } }, nobody), "2,1");
  // What is on top of the ground is in the way, and the ground isn't.
  assert.equal(
    cells({ ...map, ground: ["ggg", "ggg"], top: ["tt.", "..."] }, nobody),
    "3,1",
  );
});

test("a thing with half a place is in the first empty cell of that", () => {
  const map = emptyLevel(3, 2);
  assert.equal(
    cells(map, { column: 2 }, { row: 2 }, { column: 2 }, { row: 2 }),
    "2,1 1,2 2,2 3,2",
  );
  // Past the edge it is where its script says, which isn't on the level.
  assert.equal(cells(map, { column: 9 }, { row: 9 }), "9,1 1,9");
  assert.equal(cells(map, { column: 9, row: 9 }, nobody), "9,9 1,1");
});

test("a thing whose place is worked out has no cell, and takes none", () => {
  const map = emptyLevel(3, 2);
  assert.equal(
    cells(map, { isFixed: true }, { row: 1, isFixed: true }, nobody),
    "- - 1,1",
  );
});

test("a level that is full still has a cell for everyone", () => {
  const map = { ...emptyLevel(2, 1), top: ["tt"] };
  assert.equal(cells(map, nobody, nobody, nobody, nobody), "1,1 2,1 1,1 1,1");
  assert.equal(
    cells({ ...map, hero: { column: 1, row: 1 } }, nobody, { column: 1 }),
    "2,1 1,1",
  );
});

test("a family says what a script of its own leaves out", () => {
  const family = { column: 4, row: 5 };
  assert.deepEqual(saidOf({ isFixed: false }, family), {
    ...family,
    isFixed: false,
  });
  assert.deepEqual(saidOf({ column: 1 }, family), {
    column: 1,
    row: 5,
    isFixed: false,
  });
  const worked = { isFixed: true };
  assert.equal(saidOf({ column: 1 }, worked).isFixed, true);
  // All of it is said before the family is asked.
  assert.equal(saidOf({ column: 1, row: 1 }, worked).isFixed, false);
});

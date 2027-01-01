import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyLevel, levelText, readLevel } from "../../host/src/level";
import { languageFor } from "../../host/src/reading";
import { ownerOf } from "../../host/src/vocabulary";
import {
  cellAt,
  inCell,
  kindsIn,
  MOST_KINDS,
  painted,
  resized,
  withHero,
} from "../src/level-edit";
import { placedText } from "../src/names";
import { HERO_PLACED, movedTo, placeOf } from "../src/placed";

const yard = readLevel(
  JSON.stringify({
    level: 1,
    key: { g: "grass", t: "tree" },
    ground: ["gggg", "gggg", "gggg"],
    "on top": ["..t.", "....", "t..."],
    hero: { column: 2, row: 3 },
  }),
).level!;

test("painting a cell gives an addon a character of its own", () => {
  let map = painted(
    emptyLevel(3, 2),
    "ground",
    { column: 2, row: 1 },
    "grass",
  )!;
  assert.deepEqual(map.key, { g: "grass" });
  assert.deepEqual(map.ground, [".g.", "..."]);
  // Another with the same first letter gets the capital, and then the next
  // that is free.
  map = painted(map, "top", { column: 1, row: 2 }, "gate")!;
  map = painted(map, "top", { column: 3, row: 2 }, "gold-cup")!;
  assert.deepEqual(map.key, { g: "grass", G: "gate", a: "gold-cup" });
  assert.deepEqual(map.top, ["...", "G.a"]);
  // The name it has already, however it is written.
  map = painted(map, "ground", { column: 1, row: 1 }, "Gold Cup")!;
  assert.deepEqual(map.ground, ["ag.", "..."]);
  assert.equal(inCell(map, "ground", { column: 1, row: 1 }), "gold-cup");
  assert.equal(inCell(map, "top", { column: 1, row: 1 }), undefined);
  assert.equal(inCell(map, "top", { column: 9, row: 9 }), undefined);
  // What is written is read back the same.
  assert.deepEqual(readLevel(levelText(map)).level, map);
});

test("nothing changes when a cell has that in it, or isn't in the level", () => {
  assert.equal(painted(yard, "ground", { column: 1, row: 1 }, "grass"), yard);
  assert.equal(painted(yard, "top", { column: 1, row: 1 }, null), yard);
  assert.equal(painted(yard, "ground", { column: 5, row: 1 }, "tree"), yard);
  assert.equal(painted(yard, "ground", { column: 1, row: 0 }, "tree"), yard);
});

test("a kind that is rubbed out everywhere is out of the key", () => {
  let map = painted(yard, "top", { column: 3, row: 1 }, null)!;
  assert.deepEqual(map.key, { g: "grass", t: "tree" });
  map = painted(map, "top", { column: 1, row: 3 }, null)!;
  assert.deepEqual(map.key, { g: "grass" });
  assert.deepEqual(map.top, ["....", "....", "...."]);
  assert.deepEqual(kindsIn(map), [
    { character: "g", name: "grass", count: 12 },
  ]);
  assert.deepEqual(kindsIn(yard), [
    { character: "g", name: "grass", count: 12 },
    { character: "t", name: "tree", count: 2 },
  ]);
});

test("a level has only so many kinds", () => {
  let map = emptyLevel(MOST_KINDS + 1, 1);
  for (let at = 1; at <= MOST_KINDS; at += 1)
    map = painted(map, "ground", { column: at, row: 1 }, `kind ${at}`)!;
  assert.equal(Object.keys(map.key).length, MOST_KINDS);
  assert.equal(
    painted(map, "ground", { column: MOST_KINDS + 1, row: 1 }, "one more"),
    null,
  );
  assert.deepEqual(readLevel(levelText(map)).level, map);
});

test("a level gets bigger and smaller", () => {
  const bigger = resized(yard, 5, 4);
  assert.deepEqual(bigger.ground, ["gggg.", "gggg.", "gggg.", "....."]);
  assert.deepEqual(bigger.top, ["..t..", ".....", "t....", "....."]);
  assert.deepEqual(bigger.hero, { column: 2, row: 3 });
  const smaller = resized(yard, 1, 2);
  assert.deepEqual(smaller, {
    columns: 1,
    rows: 2,
    key: { g: "grass" },
    ground: ["g", "g"],
    top: [".", "."],
    hero: { column: 1, row: 2 },
  });
  assert.equal(resized(yard, 4, 3), yard);
  // No smaller or bigger than a level can be.
  assert.deepEqual(
    [resized(yard, 0, 999).columns, resized(yard, 0, 999).rows],
    [1, 200],
  );
});

test("the hero starts in a cell, or in none of its own", () => {
  assert.equal(withHero(yard, { column: 2, row: 3 }), yard);
  assert.deepEqual(withHero(yard, { column: 4, row: 1 }).hero, {
    column: 4,
    row: 1,
  });
  const none = withHero(yard, undefined);
  assert.equal("hero" in none, false);
  assert.equal(withHero(none, undefined), none);
  assert.equal("hero" in withHero(yard, { column: 5, row: 1 }), false);
});

test("a dot of the drawing is in a cell, or in none", () => {
  const grid = { left: 20, top: 10, cell: 32 };
  assert.deepEqual(cellAt(grid, yard, 20, 10), { column: 1, row: 1 });
  assert.deepEqual(cellAt(grid, yard, 147.9, 105.9), { column: 4, row: 3 });
  assert.equal(cellAt(grid, yard, 19.9, 10), undefined);
  assert.equal(cellAt(grid, yard, 148, 50), undefined);
  assert.equal(cellAt(grid, yard, 50, 106), undefined);
  assert.equal(cellAt({ ...grid, cell: 0 }, yard, 50, 50), undefined);
});

const goblin = placedText("  a  goblin ", "goblin", 4, 3);

test("a thing that is put on a map has a script that says where", () => {
  assert.equal(
    goblin,
    'my name = "a goblin"\nmy picture = "goblin"\nmy column = 4\nmy row = 3\n\nwhen the {Hero} looks at me\n  say "You see a goblin."\nend\n',
  );
  const splat = languageFor([], true);
  assert.deepEqual(
    splat.parse(goblin, { owner: ownerOf("thing") }).problems,
    [],
  );
  // The formatter has nothing to change in it.
  assert.equal(`${splat.format(goblin, ownerOf("thing"))}\n`, goblin);
  assert.deepEqual(placeOf(goblin), {
    picture: "goblin",
    column: 4,
    row: 3,
    isFixed: false,
  });
});

test("moving a thing rewrites its two lines, and nothing else", () => {
  assert.equal(
    movedTo(goblin, 1, 12),
    goblin.replace("column = 4", "column = 1").replace("row = 3", "row = 12"),
  );
  // One that has no place yet gets the lines, at the top.
  const bare = 'my name = "a rock"\n\nwhen I start\n  say "Hi"\nend\n';
  const placed = movedTo(bare, 2, 5)!;
  assert.deepEqual(placeOf(placed), { column: 2, row: 5, isFixed: false });
  assert.ok(placed.endsWith(bare.slice(bare.indexOf("when"))));
  assert.deepEqual(placeOf(bare), { isFixed: false });
});

test("a place that the script works out isn't the map's to change", () => {
  const worked = 'my picture = "goblin"\nmy column = @x\nmy row = 3\n';
  assert.deepEqual(placeOf(worked), {
    picture: "goblin",
    row: 3,
    isFixed: true,
  });
  assert.equal(movedTo(worked, 1, 1), null);
  // Past the edge of what a level can be.
  assert.equal(movedTo(goblin, 201, 1), null);
  assert.equal(movedTo(goblin, 0, 1), null);
});

test("the hero's script has a picture too", () => {
  assert.deepEqual(placeOf('my picture = "hammer"\n', HERO_PLACED), {
    picture: "hammer",
    isFixed: false,
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  emptyLevel,
  IMAGE_WIDTH,
  LEVEL_IMAGES,
  levelText,
  readLevel,
  type Cell,
  type LevelImage,
} from "../../packages/game-core/src/level";
import { languageFor } from "../../packages/game-core/src/reading";
import { ownerOf } from "../../packages/game-core/src/vocabulary";
import {
  cellAt,
  cornerOf,
  CORNERS,
  gripAt,
  imageAt,
  imageChanged,
  imageOrdered,
  inCell,
  isOver,
  kindsIn,
  MOST_KINDS,
  newImage,
  nextWidth,
  painted,
  resized,
  rubbed,
  sizedFrom,
  spotAt,
  spunTo,
  usualLayer,
  withHero,
  withImage,
  withoutImage,
} from "../src/level-edit";
import { newText } from "../src/names";
import { notOnMap } from "../src/not-on-map";
import { familyOf, HERO_PLACED, movedTo, placeOf } from "../src/placed";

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
  // It keeps the character it has.
  map = painted(map, "ground", { column: 1, row: 1 }, "gold-cup")!;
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

test("erasing takes what is on top in a cell, and then the ground", () => {
  const tree = { column: 3, row: 1 };
  const once = rubbed(yard, tree);
  assert.deepEqual(once.top, ["....", "....", "t..."]);
  assert.deepEqual(once.ground, yard.ground);
  const twice = rubbed(once, tree);
  assert.deepEqual(twice.ground, ["gg.g", "gggg", "gggg"]);
  // A bare cell, and one that isn't in the level, leave the map as it is.
  assert.equal(rubbed(twice, tree), twice);
  assert.equal(rubbed(yard, { column: 9, row: 9 }), yard);
});

test("an addon is painted where the level has it already", () => {
  assert.equal(usualLayer(yard, "grass"), "ground");
  assert.equal(usualLayer(yard, "tree"), "top");
  assert.equal(usualLayer(yard, "rock"), "ground");
  // One that is in both is as any other: on the ground.
  const both = painted(yard, "ground", { column: 1, row: 1 }, "tree")!;
  assert.equal(usualLayer(both, "tree"), "ground");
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

const goblin = newText("thing", "  a  goblin ", "", { column: 4, row: 3 });

test("a thing that is made for a level with a map says where it is", () => {
  assert.equal(
    goblin,
    'my name = "a goblin"\nmy column = 4\nmy row = 3\n\nwhen the {Hero} looks at me\n  say "You see a goblin."\nend\n',
  );
  const splat = languageFor([], true);
  assert.deepEqual(
    splat.parse(goblin, { owner: ownerOf("thing") }).problems,
    [],
  );
  // The formatter has nothing to change in it.
  assert.equal(`${splat.format(goblin, ownerOf("thing"))}\n`, goblin);
  assert.deepEqual(placeOf(goblin), {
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

test("what can't be seen on a map is told of, and why", () => {
  const map = { columns: 4, rows: 3 };
  const thing = (name: string, text: string, cell?: Cell) => ({
    name,
    place: placeOf(text),
    cell,
  });
  const ant = thing("ant", "", { column: 1, row: 1 });
  assert.equal(notOnMap([ant], map), undefined);
  const bee = thing("bee", "my column = @x\n");
  assert.equal(
    notOnMap([ant, bee], map),
    "bee isn't on the map, as its script works out where it is.",
  );
  const cat = { ...bee, name: "cat" };
  assert.equal(
    notOnMap([bee, cat, { ...bee, name: "dog" }], map),
    "bee, cat and dog aren't on the map, as their scripts work out where they are.",
  );
  assert.equal(
    notOnMap([thing("elk", 'my column = "two"\n'), bee], map),
    "elk isn't on the map, as its script has a column or a row that won't do. bee isn't on the map, as its script works out where it is.",
  );
  assert.equal(
    notOnMap([thing("fox", "", { column: 9, row: 1 })], map),
    "fox is at column 9, row 1, which is outside the level.",
  );
});

test("the character of a picture is from its name, and not its folder", () => {
  const at = { column: 1, row: 1 };
  const far = "../../addons/grass.addon";
  let map = painted(emptyLevel(2, 1), "ground", at, far)!;
  assert.deepEqual(map.key, { g: far });
  // One of the same name in another folder is another picture.
  map = painted(map, "top", at, "grass.addon")!;
  assert.deepEqual(map.key, { g: far, G: "grass.addon" });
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

test("a picture that the script works out can't be told", () => {
  assert.deepEqual(placeOf("my picture = @hat\n"), {
    isPictureWorkedOut: true,
    isFixed: false,
  });
});

test("a thing's family is the one at the top of its script", () => {
  assert.equal(familyOf("my family = {rats}\nmy column = 1\n"), "rats");
  assert.equal(familyOf("my column = 1\n"), undefined);
});

test("the hero's script has a picture too", () => {
  assert.deepEqual(placeOf('my picture = "hammer"\n', HERO_PLACED), {
    picture: "hammer",
    isFixed: false,
  });
});

/* ---- Images ---- */

const tree: LevelImage = {
  file: "tree.png",
  column: 3,
  row: 2,
  width: 2,
  turn: 0,
};
/** Twice as wide as it is high. */
const FLAT = 0.5;
const [topLeft, topRight, bottomRight, bottomLeft] = CORNERS as [
  (typeof CORNERS)[number],
  (typeof CORNERS)[number],
  (typeof CORNERS)[number],
  (typeof CORNERS)[number],
];
const near = (one: number, other: number) =>
  assert.ok(Math.abs(one - other) < 0.011, `${one} is not ${other}`);

test("a dot of the drawing is a spot, with a cell's middle a whole number", () => {
  const grid = { left: 10, top: 20, cell: 32 };
  assert.deepEqual(spotAt(grid, 10 + 16, 20 + 16), { column: 1, row: 1 });
  assert.deepEqual(spotAt(grid, 10 + 64, 20), { column: 2.5, row: 0.5 });
  assert.deepEqual(spotAt(grid, 10 - 32, 20 + 48), { column: -0.5, row: 2 });
});

test("an image's corners are about its middle, and turn with it", () => {
  assert.deepEqual(cornerOf(tree, FLAT, topLeft), { column: 2, row: 1.5 });
  assert.deepEqual(cornerOf(tree, FLAT, bottomRight), { column: 4, row: 2.5 });
  // A quarter turn clockwise: the top left corner is at the top right.
  const side = cornerOf({ ...tree, turn: 90 }, FLAT, topLeft);
  near(side.column, 3.5);
  near(side.row, 1);
  // A mark past a corner is as far out either way.
  const mark = cornerOf(tree, FLAT, topRight, Math.SQRT2);
  near(mark.column, 5);
  near(mark.row, 0.5);
});

test("a spot is on an image as it is turned", () => {
  assert.ok(isOver(tree, FLAT, { column: 3.9, row: 2.4 }));
  assert.ok(!isOver(tree, FLAT, { column: 3.9, row: 2.6 }));
  const up = { ...tree, turn: 90 };
  assert.ok(isOver(up, FLAT, { column: 3.4, row: 2.9 }));
  assert.ok(!isOver(up, FLAT, { column: 3.9, row: 2 }));
});

test("the image on top is the one a spot is on", () => {
  const images = [tree, { ...tree, file: "cloud.jpg", column: 4 }];
  const flat = () => FLAT;
  assert.equal(imageAt(images, flat, { column: 3.5, row: 2 }), 1);
  assert.equal(imageAt(images, flat, { column: 2.2, row: 2 }), 0);
  assert.equal(imageAt(images, flat, { column: 1, row: 1 }), undefined);
  assert.equal(imageAt([], flat, { column: 1, row: 1 }), undefined);
});

test("a press by a corner resizes, and one just past it spins", () => {
  const grip = (column: number, row: number) =>
    gripAt(tree, FLAT, { column, row }, 0.2, 0.5);
  assert.deepEqual(grip(4.1, 2.55), { corner: bottomRight, does: "size" });
  assert.deepEqual(grip(2, 1.5), { corner: topLeft, does: "size" });
  assert.deepEqual(grip(4.35, 2.85), { corner: bottomRight, does: "spin" });
  assert.deepEqual(grip(1.65, 2.85), { corner: bottomLeft, does: "spin" });
  assert.equal(grip(3, 2), undefined);
  assert.equal(grip(5, 4), undefined);
});

test("dragging a corner keeps the shape, and the corner across from it", () => {
  // The bottom right corner, dragged twice as far from the top left one.
  const big = sizedFrom(tree, FLAT, bottomRight, { column: 6, row: 3.5 });
  assert.equal(big.width, 4);
  assert.deepEqual(cornerOf(big, FLAT, topLeft), { column: 2, row: 1.5 });
  assert.deepEqual(cornerOf(big, FLAT, bottomRight), { column: 6, row: 3.5 });
  // A drag that isn't along the line is as far as it goes along it.
  const wide = sizedFrom(tree, FLAT, bottomRight, { column: 6, row: 2.5 });
  assert.equal(wide.width, 3.6);
  near(cornerOf(wide, FLAT, topLeft).column, 2);
  near(cornerOf(wide, FLAT, topLeft).row, 1.5);
  // It is no smaller than an image can be, even dragged past the corner.
  const small = sizedFrom(tree, FLAT, topLeft, { column: 9, row: 9 });
  assert.equal(small.width, 0.1);
  near(cornerOf(small, FLAT, bottomRight).column, 4);
  near(cornerOf(small, FLAT, bottomRight).row, 2.5);
  // A turned image does the same, along its own line.
  const turned = { ...tree, turn: 30 };
  const stays = cornerOf(turned, FLAT, topLeft);
  // Where its corner would be if it were 3 wide, from the same top left.
  const wider = { ...turned, width: 3 };
  const from = cornerOf(wider, FLAT, topLeft);
  const far = cornerOf(wider, FLAT, bottomRight);
  const dragged = sizedFrom(turned, FLAT, bottomRight, {
    column: far.column + stays.column - from.column,
    row: far.row + stays.row - from.row,
  });
  assert.equal(dragged.turn, 30);
  near(dragged.width, 3);
  near(cornerOf(dragged, FLAT, topLeft).column, stays.column);
  near(cornerOf(dragged, FLAT, topLeft).row, stays.row);
});

test("dragging past a corner spins an image about its middle", () => {
  // The top right corner of a square image points up and to the right.
  const square = 1;
  const spin = (column: number, row: number) =>
    spunTo(tree, square, topRight, { column, row }).turn;
  assert.equal(spin(5, 0), 0);
  assert.equal(spin(5, 4), 90);
  assert.equal(spin(1, 4), 180);
  assert.equal(spin(1, 0), 270);
  // Straight right is an eighth of a turn on.
  assert.equal(spin(6, 2), 45);
  // Within 5 degrees of straight it is straight, and past that it isn't.
  assert.equal(spin(5, 0.15), 0);
  assert.equal(spin(5, -0.15), 0);
  assert.equal(spin(5, 0.5), 8);
  assert.equal(
    spunTo(tree, square, topRight, { column: 5, row: 0.1 }, 0).turn,
    1,
  );
  // The middle and the size stay.
  const spun = spunTo(tree, FLAT, bottomLeft, { column: 9, row: 9 });
  assert.deepEqual({ ...spun, turn: 0 }, tree);
});

test("a new image is as big as the window draws it, and fits the level", () => {
  const map = emptyLevel(4, 3);
  const spot = { column: 2.5, row: 2 };
  assert.deepEqual(
    newImage(map, "tree.png", spot, { width: 32, height: 16 }, 16),
    { file: "tree.png", column: 2.5, row: 2, width: 2, turn: 0 },
  );
  // One that is wider than the level is as wide as it.
  assert.equal(
    newImage(map, "sky.png", spot, { width: 640, height: 160 }, 16).width,
    4,
  );
  // One that is higher than the level is as high as it.
  assert.equal(
    newImage(map, "pole.png", spot, { width: 160, height: 640 }, 16).width,
    0.75,
  );
  // A picture that isn't there yet is one cell.
  assert.equal(newImage(map, "gone.png", spot, undefined, 16).width, 1);
  // It is put inside the level.
  assert.deepEqual(
    newImage(map, "tree.png", { column: -3, row: 40 }, undefined, 16),
    { file: "tree.png", column: 0.5, row: 3.5, width: 1, turn: 0 },
  );
});

test("images are added, changed, put in another order and taken off", () => {
  let map = withImage(yard, tree)!;
  map = withImage(map, { ...tree, file: "cloud.jpg", column: 1.23456 })!;
  assert.deepEqual(
    map.images!.map(({ file, column }) => [file, column]),
    [
      ["tree.png", 3],
      ["cloud.jpg", 1.23],
    ],
  );
  // The file says the same, and reads back as it was.
  assert.deepEqual(readLevel(levelText(map)).level, map);

  assert.equal(imageChanged(map, 0, tree), map);
  assert.equal(imageChanged(map, 7, tree), map);
  const moved = imageChanged(map, 0, { ...tree, column: 99, turn: 400 });
  assert.deepEqual(moved.images![0], { ...tree, column: 4.5, turn: 40 });
  assert.equal(moved.images![1], map.images![1]);

  const front = imageOrdered(map, 0, "front");
  assert.deepEqual(
    front.images!.map(({ file }) => file),
    ["cloud.jpg", "tree.png"],
  );
  assert.equal(imageOrdered(map, 1, "front"), map);
  assert.equal(imageOrdered(map, 0, "back"), map);
  assert.deepEqual(imageOrdered(front, 1, "back").images, map.images);

  const one = withoutImage(map, 0);
  assert.deepEqual(
    one.images!.map(({ file }) => file),
    ["cloud.jpg"],
  );
  assert.equal(withoutImage(map, 2), map);
  // A level with no image left has no list of them.
  assert.ok(!("images" in withoutImage(one, 0)));
  assert.deepEqual(withoutImage(one, 0), yard);
});

test("a level has only so many images", () => {
  let map = yard;
  for (let count = 0; count < LEVEL_IMAGES; count += 1)
    map = withImage(map, tree)!;
  assert.equal(map.images!.length, LEVEL_IMAGES);
  assert.equal(withImage(map, tree), null);
});

test("a smaller level keeps its images, inside it", () => {
  const map = withImage(withImage(yard, tree)!, { ...tree, column: 4.5 })!;
  const small = resized(map, 2, 1);
  assert.deepEqual(
    small.images!.map(({ column, row }) => [column, row]),
    [
      [2.5, 1.5],
      [2.5, 1.5],
    ],
  );
  assert.equal(readLevel(levelText(small)).problems.length, 0);
});

test("a press for bigger or smaller gives an image the next even width", () => {
  const widths = (from: number, way: 1 | -1, count: number) => {
    const all = [];
    for (let width = from; all.length < count;) {
      width = nextWidth(width, way);
      all.push(width);
    }
    return all;
  };
  assert.deepEqual(widths(0.1, 1, 4), [0.2, 0.3, 0.4, 0.5]);
  assert.deepEqual(widths(0.8, 1, 4), [0.9, 1, 1.25, 1.5]);
  assert.deepEqual(widths(1.5, -1, 4), [1.25, 1, 0.9, 0.8]);
  // One that is between two goes to the next, not past it.
  assert.equal(nextWidth(2.1, 1), 2.25);
  assert.equal(nextWidth(2.1, -1), 2);
  assert.equal(nextWidth(0.33, -1), 0.3);
  // And it is never smaller or bigger than an image can be.
  assert.equal(nextWidth(0.1, -1), 0.1);
  assert.equal(nextWidth(IMAGE_WIDTH.max, 1), IMAGE_WIDTH.max);
});

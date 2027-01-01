import assert from "node:assert/strict";
import { test } from "node:test";

import type { Entry } from "../src/backend";
import {
  addonOf,
  around,
  fileRows,
  gameRows,
  levelOfMap,
  levelsOf,
  openAtFirst,
  planOf,
  rowOf,
  showing,
  tabNames,
  windowPath,
  type Row,
} from "../src/game-tree";

const entries = (...paths: string[]): Entry[] =>
  paths.map((path) => ({
    path,
    kind: path.endsWith(".splatscript")
      ? "script"
      : path.endsWith(".png")
        ? "picture"
        : path.includes(".")
          ? "text"
          : "folder",
  }));

const words = (rows: readonly Row[], depth = 0): string[] =>
  rows.flatMap(({ name, items = [] }) => [
    " ".repeat(depth) + name,
    ...words(items, depth + 1),
  ]);

const all = entries(
  "families",
  "families/goblins.splatscript",
  "game.splatscript",
  "hero.splatscript",
  "levels",
  "levels/empty-one",
  "levels/old_cellar",
  "levels/old_cellar/deep",
  "levels/old_cellar/deep/lost.splatscript",
  "levels/old_cellar/level.splatscript",
  "levels/old_cellar/rat-king.splatscript",
  "maths.splatscript",
  "notes.txt",
  "rat.png",
);

test("game view has the parts of the game", () => {
  const rows = gameRows(planOf(all), all);
  assert.deepEqual(words(rows), [
    "Game",
    "Hero",
    "Levels",
    " empty one",
    " old cellar",
    "  The level",
    "  rat king",
    "Families",
    " goblins",
    "Helpers",
    " maths",
    "In the wrong place",
    " levels/old_cellar/deep/lost.splatscript",
  ]);
  assert.deepEqual(levelsOf(planOf(all), all), [
    { name: "empty one", folder: "levels/empty-one" },
    { name: "old cellar", folder: "levels/old_cellar" },
  ]);
  const small = entries("game.splatscript", "window.splatscript");
  assert.deepEqual(words(gameRows(planOf(small), small)), ["Game", "Window"]);
  assert.equal(windowPath(planOf(small)), "window.splatscript");
  assert.equal(windowPath(planOf(entries("game.splatscript"))), undefined);
});

test("game view has the addons, and none of their scripts", () => {
  const some = entries(
    "addons",
    "addons/baker",
    "addons/baker/addon.json",
    "addons/baker/baker.splatscript",
    "addons/baker/stand.png",
    "addons/empty",
    "addons/loose.splatscript",
    "addons/my-hero",
    "addons/my-hero/addon.json",
    "game.splatscript",
  );
  const rows = gameRows(planOf(some), some);
  assert.deepEqual(words(rows), ["Game", "Addons", " baker", " my-hero"]);
  assert.deepEqual(planOf(some).problems, []);
  assert.deepEqual(around(rows, "addons/my-hero"), ["?addons"]);
  const { kind, items } = rows[1]!.items![1]!;
  assert.deepEqual([kind, items], ["addon", undefined]);
  assert.ok(openAtFirst(planOf(some), some).has("?addons"));
});

test("game view has the game's own pictures", () => {
  const some = entries(
    "game.splatscript",
    "icon.png",
    "images",
    "images/cat.png",
    "images/in",
    "images/in/deep.png",
    "images/notes.txt",
    "images/tree.png",
  );
  const rows = gameRows(planOf(some), some);
  assert.deepEqual(words(rows), ["Game", "Images", " cat.png", " tree.png"]);
  assert.deepEqual(around(rows, "images/tree.png"), ["?images"]);
  assert.equal(rows[1]!.items![0]!.kind, "picture");
  assert.ok(openAtFirst(planOf(some), some).has("?images"));
});

test("an addon is shown from the file that says what it is", () => {
  assert.equal(addonOf("addons/baker/addon.json"), "addons/baker");
  for (const path of [
    null,
    "addons/addon.json",
    "addons/baker/in/addon.json",
    "addons/baker/baker.splatscript",
    "levels/baker/addon.json",
    "addon.json",
  ])
    assert.equal(addonOf(path), undefined, String(path));
  // Its row in game view is its folder's.
  assert.equal(rowOf("addons/baker/addon.json"), "addons/baker");
  assert.equal(rowOf("levels/yard/level.json"), "levels/yard/level.json");
  assert.deepEqual(tabNames(["addons/baker/addon.json", "hero.splatscript"]), [
    "baker/addon.json",
    "hero",
  ]);
});

test("file view has the folders first, in the game's own", () => {
  const rows = fileRows("My game", all);
  assert.deepEqual(words(rows), [
    "My game",
    " families",
    "  goblins.splatscript",
    " levels",
    "  empty-one",
    "  old_cellar",
    "   deep",
    "    lost.splatscript",
    "   level.splatscript",
    "   rat-king.splatscript",
    " game.splatscript",
    " hero.splatscript",
    " maths.splatscript",
    " notes.txt",
    " rat.png",
  ]);
  const inside = "levels/old_cellar/rat-king.splatscript";
  assert.deepEqual(around(rows, inside), ["/", "levels", "levels/old_cellar"]);
  assert.deepEqual(around(rows, "nope"), []);
  assert.deepEqual(around(gameRows(planOf(all), all), inside), [
    "?levels",
    "levels/old_cellar",
  ]);
  assert.deepEqual(
    showing(rows, new Set(["/", "levels"])).map(({ id }) => id),
    [
      "/",
      "families",
      "levels",
      "levels/empty-one",
      "levels/old_cellar",
      "game.splatscript",
      "hero.splatscript",
      "maths.splatscript",
      "notes.txt",
      "rat.png",
    ],
  );
  assert.ok(openAtFirst(planOf(all), all).has("levels/old_cellar"));
});

test("a tab has the folder's name where the file's isn't enough", () => {
  assert.deepEqual(
    tabNames([
      "game.splatscript",
      "levels/a/lamp.splatscript",
      "levels/b/lamp.splatscript",
      "levels/b/level.splatscript",
      "levels/b/rat.splatscript",
      "notes.txt",
    ]),
    ["game", "a/lamp", "b/lamp", "b/level", "rat", "notes.txt"],
  );
});

test("a level has a map, in a game with a window", () => {
  const some = entries(
    "game.splatscript",
    "levels",
    "levels/empty-one",
    "levels/old_cellar",
    "levels/old_cellar/level.json",
    "levels/old_cellar/level.splatscript",
    "levels/old_cellar/rat-king.splatscript",
    "window.splatscript",
  );
  const plan = planOf(some);
  const rows = gameRows(plan, some);
  assert.deepEqual(words(rows), [
    "Game",
    "Window",
    "Levels",
    " empty one",
    "  Map",
    " old cellar",
    "  The level",
    "  Map",
    "  rat king",
  ]);
  // The row is there before the file is.
  const [empty, cellar] = rows[2]!.items!;
  assert.deepEqual(empty!.items, [
    { id: "levels/empty-one/level.json", name: "Map", kind: "map" },
  ]);
  assert.equal(cellar!.items![1]!.id, "levels/old_cellar/level.json");
  assert.deepEqual(around(rows, "levels/empty-one/level.json"), [
    "?levels",
    "levels/empty-one",
  ]);
  assert.deepEqual(levelOfMap(plan, some, "levels/empty-one/level.json"), {
    name: "empty one",
    folder: "levels/empty-one",
    things: [],
  });
  assert.deepEqual(
    levelOfMap(plan, some, "levels/old_cellar/level.json")!.things,
    [{ name: "rat king", path: "levels/old_cellar/rat-king.splatscript" }],
  );
  assert.equal(levelOfMap(plan, some, "levels/level.json"), undefined);
  assert.equal(levelOfMap(plan, some, "window.splatscript"), undefined);
  assert.equal(levelOfMap(plan, some, null), undefined);
  assert.deepEqual(
    tabNames([
      "levels/old_cellar/level.json",
      "levels/old_cellar/level.splatscript",
    ]),
    ["old_cellar/level.json", "old_cellar/level"],
  );
  // Without a window a level's file is only a file.
  const plain = some.filter(({ path }) => path !== "window.splatscript");
  assert.equal(
    levelOfMap(planOf(plain), plain, "levels/old_cellar/level.json"),
    undefined,
  );
  assert.equal(words(gameRows(planOf(plain), plain)).includes("  Map"), false);
});

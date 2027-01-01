import assert from "node:assert/strict";
import { test } from "node:test";

import type { Entry } from "../src/backend";
import {
  around,
  canExport,
  dropFolder,
  fileRows,
  gameRows,
  isAddon,
  levelOfMap,
  levelsOf,
  openAtFirst,
  planOf,
  shortNames,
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
        : path.endsWith(".addon")
          ? "addon"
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
    "Images",
    " rat.png",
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

test("game view has the addons, wherever they are", () => {
  const some = entries(
    "addons",
    "addons/baker.addon",
    "addons/my-hero.addon",
    "addons/maths.splatscript",
    "game.splatscript",
    "levels",
    "levels/den",
    "levels/den/baker.addon",
    "levels/den/crab.addon",
  );
  const rows = gameRows(planOf(some), some);
  assert.deepEqual(words(rows), [
    "Game",
    "Levels",
    " den",
    "Helpers",
    " addons/maths",
    "Addons",
    " addons/baker",
    " my-hero",
    " den/baker",
    " crab",
  ]);
  assert.deepEqual(around(rows, "levels/den/crab.addon"), ["?addons"]);
  const { id, kind, items } = rows[3]!.items![1]!;
  assert.deepEqual(
    [id, kind, items],
    ["addons/my-hero.addon", "addon", undefined],
  );
  assert.ok(openAtFirst(planOf(some), some).has("?addons"));
});

test("game view has the game's own pictures", () => {
  const some = entries(
    "game.splatscript",
    "icon.png",
    "images",
    "images/cat.png",
    "images/in",
    "images/in/cat.png",
    "images/in/deep.png",
    "images/notes.txt",
    "images/tree.png",
  );
  const rows = gameRows(planOf(some), some);
  // Wherever they are, and two of the same name with their folder.
  assert.deepEqual(words(rows), [
    "Game",
    "Images",
    " icon.png",
    " images/cat.png",
    " in/cat.png",
    " deep.png",
    " tree.png",
  ]);
  assert.deepEqual(around(rows, "images/tree.png"), ["?images"]);
  assert.equal(rows[1]!.items![0]!.kind, "picture");
  assert.ok(openAtFirst(planOf(some), some).has("?images"));
});

test("a row stands for the folder that a dropped file goes in", () => {
  const some = entries(
    "addons",
    "addons/hammer.addon",
    "families",
    "families/goblins.splatscript",
    "game.splatscript",
    "levels",
    "levels/den",
    "levels/den/deep",
    "levels/den/deep/note.txt",
    "levels/den/gnome.png",
    "levels/den/gnome.splatscript",
    "levels/den/level.splatscript",
    "levels/empty",
    "maths.splatscript",
    "window.splatscript",
  );
  const files = fileRows("My game", some);
  for (const [row, folder] of [
    ["/", ""],
    ["game.splatscript", ""],
    ["addons", "addons"],
    ["addons/hammer.addon", "addons"],
    ["levels", "levels"],
    ["levels/den", "levels/den"],
    ["levels/den/gnome.splatscript", "levels/den"],
    ["levels/den/gnome.png", "levels/den"],
    ["levels/den/deep", "levels/den/deep"],
    ["levels/den/deep/note.txt", "levels/den/deep"],
    ["levels/empty", "levels/empty"],
  ] as const)
    assert.equal(dropFolder(files, row), folder, row);

  // In game view only a level is a folder.
  const parts = gameRows(planOf(some), some);
  for (const [row, folder] of [
    ["game.splatscript", ""],
    ["?levels", ""],
    ["levels/den", "levels/den"],
    ["levels/den/level.splatscript", "levels/den"],
    // Its map, which has no file yet.
    ["levels/den/level.json", "levels/den"],
    ["levels/den/gnome.splatscript", "levels/den"],
    ["levels/empty", "levels/empty"],
    ["?families", ""],
    ["families/goblins.splatscript", ""],
    ["maths.splatscript", ""],
    ["?addons", ""],
    ["addons/hammer.addon", ""],
    ["?images", ""],
    // It is in a level's folder, and its row isn't.
    ["levels/den/gnome.png", ""],
  ] as const)
    assert.equal(dropFolder(parts, row), folder, row);

  for (const rows of [files, parts])
    for (const none of [undefined, "gone.png"])
      assert.equal(dropFolder(rows, none), undefined);
});

test("addons and pictures have short names that tell them apart", () => {
  const files = [
    "addons/grass.addon",
    "images/grass.png",
    "one/a/Tree.png",
    "two/a/tree.png",
    "two/b/tree.png",
    "tree.addon",
  ];
  assert.deepEqual(
    [...shortNames(files)],
    [
      ["addons/grass.addon", "grass"],
      ["images/grass.png", "grass.png"],
      ["one/a/Tree.png", "one/a/Tree.png"],
      ["two/a/tree.png", "two/a/tree.png"],
      ["two/b/tree.png", "b/tree.png"],
      ["tree.addon", "tree"],
    ],
  );
});

test("an addon is a file of its own", () => {
  assert.ok(isAddon("addons/baker.addon"));
  assert.ok(isAddon("levels/den/Crab.ADDON"));
  for (const path of [null, "addon", "addons/baker.addon/addon.json"])
    assert.equal(isAddon(path), false, String(path));
  assert.deepEqual(tabNames(["addons/baker.addon", "hero.splatscript"]), [
    "baker.addon",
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

test("addons, pictures and the folders of addons can be exported", () => {
  const all = entries(
    "addons",
    "addons/elf",
    "addons/elf/addon.json",
    "addons/elf/walk.png",
    "addons/hero.addon",
    "addons/notes",
    "addons/notes/addon.json.txt",
    "game.splatscript",
    "levels",
    "levels/den",
    "levels/den/level.splatscript",
    "tree.png",
    "window.splatscript",
  );
  const plan = planOf(all);
  const every = (rows: readonly Row[]): Row[] =>
    rows.flatMap((row) => [row, ...every(row.items ?? [])]);
  const exported = (rows: readonly Row[]) =>
    every(rows)
      .filter((row) => canExport(row, all))
      .map(({ id }) => id);
  assert.deepEqual(exported(fileRows("Cellar", all)), [
    "addons/elf",
    "addons/elf/walk.png",
    "addons/hero.addon",
    "tree.png",
  ]);
  assert.deepEqual(exported(gameRows(plan, all)).sort(), [
    "addons/elf/walk.png",
    "addons/hero.addon",
    "tree.png",
  ]);
  // The game's own folder isn't an addon, whatever is in it.
  const top = entries("addon.json", "game.splatscript");
  assert.equal(canExport(fileRows("Cellar", top)[0]!, top), false);
});

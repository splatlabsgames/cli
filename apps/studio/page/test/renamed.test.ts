import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

import { scriptWords } from "@splatlabsgames/splat-script";

import { membersOf, planFolder } from "@splatscript/game-core/src/folder";
import { isError, readFolder } from "@splatscript/game-core/src/reading";
import type { Entry } from "../src/backend";
import { planOf } from "../src/game-tree";
import { picturesIn, placeOf } from "../src/placed";
import { keepLooks, namingPictures, withPictures } from "../src/renamed";
import { renamedPath } from "../src/workspace";

const exampleOf = (name: string) =>
  fs.readFileSync(
    new URL(
      `../../../../node_modules/@splatlabsgames/addon-format/examples/${name}/addon.json`,
      import.meta.url,
    ),
    "utf8",
  );
const hammer = exampleOf("sword");

type Game = Record<string, string>;

/** A game with a picture named in every way there is. */
const GAME: Game = {
  "game.splatscript": "when the game starts\n  play the {cave}\nend\n",
  "window.splatscript": 'my columns = 4\nmy rows = 3\nmy icon = "icon.png"\n',
  "hero.splatscript": "my health = 5\n",
  "hero.png": "",
  "icon.png": "",
  "happy.png": "",
  "addons/hammer.addon": hammer,
  "images/chest.png": "",
  "images/icon@2x.png": "",
  "families/rats.splatscript":
    'my picture = "rat"\n\nwhen the {Hero} talks to me\n  my picture = "mad.png"\n  say "Eek."\nend\n',
  "families/rat.png": "",
  "families/mad.png": "",
  "levels/cave/level.splatscript": "I lead to the {den}\n",
  "levels/cave/level.json": JSON.stringify({
    level: 1,
    key: { t: "tree.png", h: "../../addons/hammer.addon" },
    ground: ["th"],
  }),
  "levels/cave/tree.png": "",
  "levels/cave/gnome.splatscript": "my column = 1\nmy row = 1\n",
  "levels/cave/gnome.png": "",
  "levels/cave/chest.splatscript":
    'my picture = "../../images/chest.png"\nmy column = 2\nmy row = 1\n',
  "levels/den/level.splatscript": "I lead to the {cave}\n",
  "levels/den/level.json": JSON.stringify({
    level: 1,
    key: { t: "../cave/tree.png" },
    ground: ["t.", ".."],
    images: [
      { file: "../../images/icon@2x.png", column: 1, row: 1, width: 1 },
      { file: "happy.png", column: 2, row: 1, width: 1 },
    ],
  }),
  // Its own pictures, one named without its ending, and one it asks for.
  "levels/den/gnome.splatscript":
    'my column = 1\nmy row = 1\n\nwhen the {Hero} talks to me\n  if my picture == "happy"\n    my picture = "../../images/icon\\@2x.png"\n  else\n    my picture = "happy" # my picture = "happy"\n  end\n  say "happy"\nend\n',
  "levels/den/gnome.png": "",
  "levels/den/happy.png": "",
  "levels/den/troll.splatscript": "my column = 2\nmy row = 2\n",
  "levels/den/troll.addon": hammer,
  // One of a family, and one with a picture of its own besides.
  "levels/den/nibbles.splatscript": "my family = {rats}\nmy column = 2\n",
  "levels/den/squeak.splatscript":
    'my family = {rats}\nmy picture = "../cave/tree.png"\n',
};

/** The same game with a file less. */
const without = (gone: string): Game =>
  Object.fromEntries(Object.entries(GAME).filter(([path]) => path !== gone));

const entriesOf = (game: Game): Entry[] => {
  const folders = new Set<string>();
  for (const path of Object.keys(game)) {
    const parts = path.split("/");
    for (let at = 1; at < parts.length; at += 1)
      folders.add(parts.slice(0, at).join("/"));
  }
  return [
    ...[...folders].map((path) => ({ path, kind: "folder" as const })),
    ...Object.keys(game).map((path) => ({
      path,
      kind: path.endsWith(".splatscript")
        ? ("script" as const)
        : path.endsWith(".addon")
          ? ("addon" as const)
          : path.endsWith(".json")
            ? ("text" as const)
            : ("picture" as const),
    })),
  ].sort((one, other) => (one.path < other.path ? -1 : 1));
};

/** The game once something in it is renamed in Studio. */
function renamed(game: Game, from: string, to: string) {
  const entries = entriesOf(game);
  const texts = new Map(
    namingPictures(entries, from).flatMap((path) =>
      path in game ? [[path, game[path]!] as const] : [],
    ),
  );
  const { changes, wrong } = keepLooks(entries, from, to, texts);
  const next = Object.fromEntries(
    Object.entries(game).map(([path, text]) => [
      renamedPath(path, from, to),
      text,
    ]),
  );
  for (const { path, text } of changes) {
    assert.ok(path in next, path);
    next[path] = text;
  }
  return { next, changed: changes.map(({ path }) => path).sort(), wrong };
}

/** What a thing shows at first, and all that it can show. */
type Shown = { first?: string; all: (string | undefined)[] };

/** What a game's window shows of it, as `splat` reads the game to play it. */
function shown(game: Game) {
  const of = (ending: string) =>
    Object.entries(game).filter(([path]) => path.endsWith(ending));
  const folder = {
    scripts: of(".splatscript").map(([path, source]) => ({
      name: path.replace(".splatscript", ""),
      source,
    })),
    folders: entriesOf(game).flatMap(({ path, kind }) =>
      kind === "folder" ? [path] : [],
    ),
    maps: Object.fromEntries(
      of("/level.json").map(([path, text]) => [
        path.replace("/level.json", ""),
        text,
      ]),
    ),
    addons: Object.fromEntries(of(".addon")),
    images: of(".png").map(([path]) => path),
  };
  const { drawn, problems } = readFolder({
    folder,
    disable: [],
  } as unknown as Parameters<typeof readFolder>[0]);
  const plan = planFolder(folder);
  const scripts = new Map(
    membersOf(plan).flatMap(({ ref, file, kind, source }) => {
      const looks = drawn!.looks.get(ref);
      if (file === undefined || !looks) return [];
      const stillOf = (words: string) => looks.named.get(words)?.still;
      const { family } = membersOf(plan).find((each) => each.ref === ref)!;
      const its = plan.families.find(({ id }) => id === family)?.source ?? "";
      const top = placeOf(source).picture ?? placeOf(its).picture;
      const all = [source, its].flatMap((text) =>
        picturesIn(text, kind === "hero" ? "hero" : "thing"),
      );
      return [
        [
          `${file}.splatscript`,
          {
            first: top === undefined ? looks.own?.still : stillOf(top),
            all: all.map(stillOf),
          },
        ] as const,
      ];
    }),
  );
  return {
    scripts,
    levels: [...drawn!.levels.values()].map(({ scene }) =>
      JSON.stringify([
        Object.entries(scene.key).sort(),
        scene.ground,
        scene.images,
      ]),
    ),
    icon: /my icon = "(.*)"/.exec(game["window.splatscript"]!)?.[1],
    wrong: problems.filter(isError).map(({ code, message }) => code + message),
  };
}

/** Everything looks as it did, but for the names of its files. */
function looksTheSame(game: Game, from: string, to: string) {
  const { next, wrong } = renamed(game, from, to);
  const about = `${from} to ${to}`;
  assert.deepEqual(wrong, [], about);
  const now = (path: string | undefined) =>
    path === undefined ? undefined : renamedPath(path, from, to);
  const [before, after] = [shown(game), shown(next)];
  // (A level or a family with another name is the kid's to name in scripts.)
  for (const { wrong } of [before, after])
    assert.deepEqual(
      wrong.filter((each) => /^(picture|level)\//.test(each)),
      [],
      about,
    );
  assert.equal(after.icon, now(before.icon), about);
  const text = JSON.stringify(before.levels);
  const moved = text.replace(/[\w@.-]+(\/[\w@.-]+)+|[\w@-]+\.png/g, (path) =>
    now(path)!,
  );
  assert.deepEqual(
    (JSON.parse(moved) as string[]).sort(),
    after.levels.sort(),
    about,
  );
  const isKept = !/^families(\/rats.*)?$/.test(from);
  const scripts = new Map<string, Shown>(after.scripts);
  for (const [path, { first, all }] of before.scripts) {
    const its = scripts.get(now(path)!);
    assert.ok(its, `${path} is gone: ${about}`);
    if (!isKept && /nibbles|squeak/.test(path)) continue;
    assert.equal(its.first, now(first), `${path}, ${about}`);
    for (const each of all)
      assert.ok(its.all.includes(now(each)), `${path}, ${about}: ${each}`);
  }
  return next;
}

test("whatever is renamed, every thing looks the same", () => {
  const roles =
    /^(game|hero|window)\.splatscript$|\/level\.(splatscript|json)$|^(levels|families)$/;
  let count = 0;
  for (const { path, kind } of entriesOf(GAME)) {
    if (roles.test(path)) continue;
    const folder = path.slice(0, path.lastIndexOf("/") + 1);
    const ending = kind === "folder" ? "" : path.slice(path.lastIndexOf("."));
    const next = looksTheSame(GAME, path, `${folder}zoo${ending}`);
    // And back again, from what it has become. (Not a family: its
    // members have none until the kid writes its new name in their scripts.)
    if (path !== "families/rats.splatscript")
      looksTheSame(next, `${folder}zoo${ending}`, path);
    // And in another folder, or deeper in its own.
    if (kind === "picture" || kind === "addon") {
      looksTheSame(GAME, path, `levels/den/zoo${ending}`);
      looksTheSame(GAME, path, `zoo${ending}`);
    }
    count += 1;
  }
  assert.ok(count > 20, String(count));
});

test("only what has to change is changed", () => {
  const changedBy = (from: string, to: string) =>
    renamed(GAME, from, to).changed;
  assert.deepEqual(changedBy("images/chest.png", "images/box.png"), [
    "levels/cave/chest.splatscript",
  ]);
  assert.deepEqual(changedBy("images", "pictures"), [
    "levels/cave/chest.splatscript",
    "levels/den/gnome.splatscript",
    "levels/den/level.json",
  ]);
  // What is in the folder itself still finds what is beside it.
  assert.deepEqual(changedBy("levels/cave", "levels/hole"), [
    "levels/den/level.json",
    "levels/den/squeak.splatscript",
  ]);
  assert.deepEqual(changedBy("icon.png", "game.png"), ["window.splatscript"]);
  // Only the capitals: the words still lead there.
  assert.deepEqual(changedBy("images/chest.png", "images/Chest.png"), []);
  assert.deepEqual(changedBy("levels/den/happy.png", "levels/den/sad.png"), [
    "levels/den/gnome.splatscript",
    "levels/den/level.json",
  ]);
});

test("a thing that showed the file with its name gets a line for it", () => {
  const textOf = (path: string, from: string, to: string) =>
    renamed(GAME, from, to).next[path];
  const script = "levels/cave/gnome.splatscript";
  assert.equal(
    textOf(
      "levels/cave/elf.splatscript",
      script,
      "levels/cave/elf.splatscript",
    ),
    'my column = 1\nmy row = 1\nmy picture = "gnome.png"\n',
  );
  assert.match(
    textOf(script, "levels/cave/gnome.png", "levels/cave/elf.png")!,
    /^my picture = "elf\.png"$/m,
  );
  // A file that takes its place, as addons come first.
  assert.match(
    textOf(script, "addons/hammer.addon", "levels/cave/gnome.addon")!,
    /^my picture = "gnome\.png"$/m,
  );
  // One that had none gets the picture that is named for it.
  const bare = without("levels/cave/gnome.png");
  const { next } = renamed(
    bare,
    "levels/cave/tree.png",
    "levels/cave/gnome.png",
  );
  assert.equal(next[script], GAME[script]);
  // A sound beside a script was never its picture.
  const sound = { ...bare, "levels/cave/gnome.addon": exampleOf("boing") };
  assert.deepEqual(
    renamed(sound, script, "levels/cave/elf.splatscript").changed,
    [],
  );
});

test("the same words as the family's for another file are made to differ", () => {
  const game = {
    ...GAME,
    "levels/den/big.png": "",
    "levels/den/squeak.splatscript":
      'my family = {rats}\nmy picture = "big.png"\n',
  };
  const next = looksTheSame(game, "families/rat.png", "families/big.png");
  assert.match(next["families/rats.splatscript"]!, /^my picture = "big\.png"/);
  assert.match(
    next["levels/den/squeak.splatscript"]!,
    /^my picture = "\.\/big\.png"$/m,
  );
});

test("only a picture's words change in a script", () => {
  const text = GAME["levels/den/gnome.splatscript"]!;
  const next = withPictures(
    text,
    new Map([
      ["happy", "sad.png"],
      ["../../images/icon@2x.png", "a@b.png"],
    ]),
  );
  assert.equal(
    next,
    text
      .replace('== "happy"', '== "sad.png"')
      .replace('= "happy" #', '= "sad.png" #')
      .replace('"../../images/icon\\@2x.png"', '"a\\@b.png"'),
  );
  assert.deepEqual(picturesIn(next, "thing").map(scriptWords), [
    "a@b.png",
    "sad.png",
  ]);
  const odd = 'MY  Picture="a"\r\nif "a" != my picture\r\n"""a"""\r\n';
  assert.equal(
    withPictures(odd, new Map([["a", "b"]])),
    'MY  Picture="b"\r\nif "b" != my picture\r\n"""a"""\r\n',
  );
});

test("what can't be written is told, and stays", () => {
  const long = `images/${"a".repeat(60)}.png`;
  const { wrong, changed, next } = renamed(GAME, "images/chest.png", long);
  assert.deepEqual(changed, []);
  assert.equal(
    next["levels/cave/chest.splatscript"],
    GAME["levels/cave/chest.splatscript"],
  );
  assert.equal(wrong.length, 1);
  assert.match(
    wrong[0]!,
    /^levels\/cave\/chest\.splatscript still has the picture "\.\.\/\.\.\/images\/chest\.png"\. .*too long/,
  );
  // A kind of picture that a game can't show.
  const gif = renamed(GAME, "levels/cave/gnome.png", "levels/cave/gnome.gif");
  assert.match(gif.wrong.join(), /gnome\.splatscript has no picture any more/);
});

test("nothing is read when no picture's path can change", () => {
  const entries = entriesOf({
    ...GAME,
    "notes.json": "",
    "maths.splatscript": "",
  });
  assert.deepEqual(namingPictures(entries, "notes.json"), []);
  assert.deepEqual(namingPictures(entries, "maths.splatscript"), []);
  assert.ok(
    namingPictures(entries, "images").includes("levels/den/level.json"),
  );
  // Nor in a game without a window, whose scripts have no pictures.
  const plain = without("window.splatscript");
  assert.equal(planOf(entriesOf(plain)).window?.file, undefined);
  assert.deepEqual(namingPictures(entriesOf(plain), "images"), []);
});

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { readDrawn } from "../src/drawn";
import { planFolder } from "../src/folder";
import { emptyLevel, levelText, readLevel } from "../src/level";
import { familyNamed, languageFor } from "../src/reading";
import { ownerOf } from "../src/vocabulary";

const examples = "node_modules/@splatlabsgames/addon-format/examples";

const yard = `{
  "level": 1,
  "key": { "g": "grass", "t": "tree" },
  "ground": [
    "gggg",
    "gggg",
    "gggg"
  ],
  "on top": [
    "..t.",
    "....",
    "t..."
  ],
  "hero": { "column": 2, "row": 3 }
}
`;

/** The codes of what is wrong with a level.json. */
const codes = (level: unknown) =>
  readLevel(typeof level === "string" ? level : JSON.stringify(level))
    .problems.map(({ code }) => code)
    .sort();

test("a level.json is read, and written as it was", () => {
  const { level, problems } = readLevel(yard);
  assert.deepEqual(problems, []);
  assert.deepEqual(level, {
    columns: 4,
    rows: 3,
    key: { g: "grass", t: "tree" },
    ground: ["gggg", "gggg", "gggg"],
    top: ["..t.", "....", "t..."],
    hero: { column: 2, row: 3 },
  });
  assert.equal(levelText(level!), yard);
});

test("a level with one kind of rows has the other with nothing in it", () => {
  const { level } = readLevel('{ "level": 1, "on top": ["..", ".."] }');
  assert.deepEqual(level, emptyLevel(2, 2));
  assert.deepEqual(readLevel(levelText(emptyLevel(2, 2))).level, level);
});

test("a cell can be any one character, like 🌳", () => {
  const { level, problems } = readLevel(
    JSON.stringify({ level: 1, key: { "🌳": "tree" }, ground: ["🌳.🌳"] }),
  );
  assert.deepEqual(problems, []);
  assert.equal(level!.columns, 3);
  assert.deepEqual(readLevel(levelText(level!)).level, level);
});

test("what is wrong with a level.json is told, and then there is no level", () => {
  const good = { level: 1, key: { g: "grass" }, ground: ["gg", "gg"] };
  for (const [wrong, code] of [
    ["not JSON", "level/not-json"],
    ["[]", "level/not-json"],
    [{ ...good, level: 2 }, "level/version"],
    [{ ...good, key: ["grass"] }, "level/key"],
    [{ ...good, key: { g: "grass", gg: "grass" } }, "level/key-character"],
    [{ ...good, key: { g: "grass", ".": "grass" } }, "level/key-character"],
    [{ ...good, key: { g: " " } }, "level/key-name"],
    [{ ...good, ground: "gg" }, "level/rows"],
    [{ ...good, ground: [] }, "level/rows"],
    [{ level: 1 }, "level/rows"],
    [{ ...good, ground: ["gg", "g"] }, "level/uneven"],
    [{ ...good, "on top": [".."] }, "level/uneven"],
    [{ ...good, ground: ["g".repeat(201)] }, "level/size"],
    [{ ...good, ground: ["gx"] }, "level/no-key"],
    [{ ...good, hero: { column: 1 } }, "level/hero"],
    [{ ...good, hero: { column: 3, row: 1 } }, "level/hero-outside"],
  ] as const) {
    assert.deepEqual(codes(wrong), [code], JSON.stringify(wrong));
    const read = readLevel(
      typeof wrong === "string" ? wrong : JSON.stringify(wrong),
    );
    assert.equal(read.level, undefined);
  }
});

test("a word that means nothing in a level is only a warning", () => {
  const read = readLevel('{ "level": 1, "ground": ["."], "music": "loud" }');
  assert.deepEqual(read.problems, [
    {
      severity: "warning",
      code: "level/unknown",
      message:
        '"music" means nothing in a level. It has "level", "key", "ground", "on top", "hero", "images".',
    },
  ]);
  assert.ok(read.level);
});

const pictured = `{
  "level": 1,
  "key": {},
  "ground": [
    "...",
    "..."
  ],
  "on top": [
    "...",
    "..."
  ],
  "hero": { "column": 1, "row": 1 },
  "images": [
    { "file": "tree.png", "column": 2.5, "row": 1, "width": 2, "turn": 30 },
    { "file": "My Cat.JPG", "column": 1, "row": 2.25, "width": 0.5 }
  ]
}
`;

test("a level's images are read, and written as they were", () => {
  const { level, problems } = readLevel(pictured);
  assert.deepEqual(problems, []);
  assert.deepEqual(level!.images, [
    { file: "tree.png", column: 2.5, row: 1, width: 2, turn: 30 },
    { file: "My Cat.JPG", column: 1, row: 2.25, width: 0.5, turn: 0 },
  ]);
  assert.equal(levelText(level!), pictured);
  // Without a hero the comma is still where it belongs.
  const rest = { ...level! };
  delete rest.hero;
  assert.deepEqual(readLevel(levelText(rest)).level, rest);
  // A level with no image says nothing of them.
  assert.equal(readLevel(yard).level!.images, undefined);
  assert.doesNotMatch(levelText({ ...level!, images: [] }), /images/);
});

test("an image's numbers are kept to two places, and its turn under 360", () => {
  const image = { file: "a.png", column: 1.23456, row: 1, width: 1.005 };
  const read = (turn: number) =>
    readLevel(
      JSON.stringify({
        level: 1,
        ground: ["..", ".."],
        images: [{ ...image, turn }],
      }),
    ).level!.images![0]!;
  assert.deepEqual(read(-90), {
    file: "a.png",
    column: 1.23,
    row: 1,
    width: 1,
    turn: 270,
  });
  assert.equal(read(720).turn, 0);
  assert.equal(read(359.999).turn, 0);
});

test("what is wrong with an image is told", () => {
  const good = { level: 1, ground: ["..", ".."] };
  const image = { file: "tree.png", column: 1, row: 1, width: 1 };
  for (const [images, code] of [
    ["tree.png", "level/images"],
    [{ 0: image }, "level/images"],
    [Array.from({ length: 201 }, () => image), "level/images"],
    [["tree.png"], "level/image"],
    [[{ ...image, file: "..\\tree.png" }], "level/image"],
    [[{ ...image, file: ".tree.png" }], "level/image"],
    [[{ ...image, file: "images/.tree.png" }], "level/image"],
    [[{ ...image, file: "../tree.addon" }], "level/image"],
    [[{ ...image, file: `${"a/".repeat(100)}a.png` }], "level/image"],
    [[{ ...image, file: "tree.gif" }], "level/image"],
    [[{ ...image, file: "tree" }], "level/image"],
    [[{ ...image, file: 7 }], "level/image"],
    [[{ ...image, column: "1" }], "level/image"],
    [[{ file: "tree.png", column: 1, width: 1 }], "level/image"],
    [[{ ...image, width: 0 }], "level/image"],
    [[{ ...image, width: -2 }], "level/image"],
    [[{ ...image, width: 201 }], "level/image"],
    [[{ ...image, turn: "left" }], "level/image"],
  ] as const) {
    assert.deepEqual(
      codes({ ...good, images }),
      [code],
      JSON.stringify(images),
    );
    assert.equal(
      readLevel(JSON.stringify({ ...good, images })).level,
      undefined,
    );
  }
  // A picture can be in any folder.
  for (const file of ["images/tree.png", "../../tree.png", "./tree.png"])
    assert.deepEqual(codes({ ...good, images: [{ ...image, file }] }), []);
  // One that is outside the level is only told of.
  for (const place of [
    { column: 0.4, row: 1 },
    { column: 2.6, row: 1 },
    { column: 1, row: 2.51 },
  ]) {
    const read = readLevel(
      JSON.stringify({ ...good, images: [{ ...image, ...place }] }),
    );
    assert.deepEqual(
      read.problems.map(({ severity, code }) => [severity, code]),
      [["warning", "level/image-outside"]],
    );
    assert.equal(read.level!.images!.length, 1);
  }
  assert.deepEqual(
    codes({ ...good, images: [{ ...image, column: 0.5, row: 2.5 }] }),
    [],
  );
});

type Made = Partial<Omit<Parameters<typeof planFolder>[0], "scripts">>;

/** What a game with a window draws: its scripts by their files. */
function drawnFrom(scripts: Record<string, string>, rest: Made = {}) {
  const splat = languageFor([], true);
  const plan = planFolder({
    scripts: Object.entries({ window: "", ...scripts }).map(
      ([name, source]) => ({ name, source }),
    ),
    folders: ["levels", "levels/den", "levels/yard"],
    ...rest,
  });
  for (const level of plan.levels)
    for (const thing of level.things) {
      const named = familyNamed(splat, thing.source);
      if (named !== undefined) thing.family = named;
    }
  return readDrawn(
    plan,
    ({ source, kind }) => splat.parse(source, { owner: ownerOf(kind) }),
    { columns: 3, rows: 2 },
  );
}
const told = ({ problems }: ReturnType<typeof drawnFrom>) =>
  problems.map(({ path, script, line, severity, code }) =>
    [path ?? `${script}:${line}`, severity, code].join(" "),
  );
const addonJson = (name: string) =>
  readFileSync(`${examples}/${name}/addon.json`, "utf8");
const hammer = {
  still: "addons/hammer.addon/walk-down.png",
  facing: { down: "addons/hammer.addon/walk-down.png" },
};

test("a level's words start from its own folder", () => {
  const map = (key: Record<string, string>, ...images: string[]) =>
    JSON.stringify({
      level: 1,
      key,
      ground: [Object.keys(key).join("").padEnd(3, ".")],
      images: images.map((file) => ({ file, column: 1, row: 1, width: 1 })),
    });
  const game = (yard: string) =>
    drawnFrom(
      {},
      {
        maps: { "levels/yard": yard },
        addons: { "addons/hammer.addon": addonJson("hammer") },
        images: ["images/far.png", "levels/yard/Tree.png"],
      },
    );
  const good = game(
    map(
      { h: "../../addons/hammer.addon", t: "tree", f: "../../images/far.png" },
      "tree.png",
      "../../images/far.png",
    ),
  );
  assert.deepEqual(told(good), []);
  const [drawn] = [...good.levels.values()];
  assert.deepEqual(drawn!.scene.key, {
    h: hammer.still,
    t: "levels/yard/Tree.png",
    f: "images/far.png",
  });
  assert.deepEqual(
    drawn!.scene.images!.map(({ file }) => file),
    ["levels/yard/Tree.png", "images/far.png"],
  );
  // The page finds out how big a plain picture is, and is told of an addon's.
  assert.deepEqual(good.images, ["images/far.png", "levels/yard/Tree.png"]);
  assert.deepEqual(Object.keys(good.pictures), [hammer.still]);

  for (const [yard, code] of [
    [map({ h: "hammer" }), "picture/not-found"],
    [map({ h: "addons/hammer.addon" }), "picture/not-found"],
    [map({}, "far.png"), "picture/not-found"],
    [map({}, "images/far.png"), "picture/not-found"],
    [map({}, "../../../far.png"), "picture/outside-game"],
  ] as const) {
    const wrong = game(yard);
    assert.deepEqual(told(wrong), [`levels/yard/level.json error ${code}`]);
    assert.equal(wrong.levels.size, 0);
  }
});

test("an addon's pictures are its poses, and a way it faces has its own", () => {
  const drawn = drawnFrom(
    { hero: 'my picture = "addons/hammer.addon"' },
    { addons: { "addons/hammer.addon": addonJson("hammer") } },
  );
  assert.deepEqual(drawn.problems, []);
  assert.deepEqual(
    [...drawn.looks.values().next().value!.named],
    [["addons/hammer.addon", hammer]],
  );
  assert.deepEqual(drawn.pictures, {
    "addons/hammer.addon/walk-down.png": { width: 16, height: 16, cell: 16 },
  });
});

test("every example of the format has a picture, or a reason it has none", () => {
  for (const name of readdirSync(examples)) {
    const { problems, looks } = drawnFrom(
      { hero: `my picture = "${name}"` },
      { addons: { [`${name}.addon`]: addonJson(name) } },
    );
    if (looks.values().next().value!.named.has(name)) {
      assert.deepEqual(problems, [], name);
      continue;
    }
    assert.equal(problems.length, 1, name);
    assert.equal(problems[0]!.code, "picture/cant-draw");
    assert.equal(problems[0]!.severity, "error");
    assert.equal(problems[0]!.line, 1);
    assert.match(
      problems[0]!.message,
      name === "pointer"
        ? /addons can't be downloaded yet/
        : /which has no picture to draw/,
      name,
    );
  }
});

test("each thing has the picture beside its own script", () => {
  const drawn = drawnFrom(
    {
      hero: "",
      "levels/den/gnome": "",
      "levels/yard/gnome":
        'when the {Hero} talks to me\n  my picture = "hat"\nend',
      "levels/yard/elf": 'my picture = "hat.png"',
      "levels/yard/rock": "",
    },
    {
      images: [
        "hero.png",
        "rock.png",
        "levels/den/gnome.png",
        "levels/yard/gnome.png",
        "levels/yard/elf.png",
        "levels/yard/hat.png",
        "levels/yard/spare.png",
      ],
    },
  );
  assert.deepEqual(told(drawn), []);
  const plain = (still: string) => ({ still, facing: {} });
  const shown = Object.fromEntries(
    [...drawn.looks].map(([ref, { own, named }]) => [
      ref,
      [own?.still, ...[...named].flat()],
    ]),
  );
  const hat = plain("levels/yard/hat.png");
  assert.deepEqual(Object.values(shown), [
    ["hero.png"],
    ["levels/den/gnome.png"],
    // What a rule sets comes later: until then it is the one beside it.
    // (Each script is in order of its name.)
    [undefined, "hat.png", hat],
    ["levels/yard/gnome.png", "hat", hat],
    [undefined],
  ]);
  // Only what something can show is sent to the window.
  assert.deepEqual(drawn.images, [
    "hero.png",
    "levels/den/gnome.png",
    "levels/yard/gnome.png",
    "levels/yard/hat.png",
  ]);
});

test("a picture that isn't there is an error at its line", () => {
  const drawn = drawnFrom(
    { hero: 'my health = 5\nmy picture = "goblin"' },
    { images: ["images/goblin.png"] },
  );
  assert.deepEqual(told(drawn), ["hero:2 error picture/not-found"]);
});

test("a file with the script's name that can't be drawn is only a warning", () => {
  const broken = { "levels/den/crab.addon": "It is a link." };
  const beside = drawnFrom({ "levels/den/crab": "" }, { broken });
  assert.deepEqual(told(beside), [
    "levels/den/crab:0 warning picture/cant-draw",
  ]);
  assert.equal(
    beside.problems[0]!.message,
    "crab.addon is beside this script and has its name, and can't be its picture. The addon \"crab.addon\" can't be used. It is a link.",
  );
  // With a picture of its own, nothing is said of it: but naming it is wrong.
  const images = ["levels/den/hat.png"];
  assert.deepEqual(
    told(
      drawnFrom(
        { "levels/den/crab": 'my picture = "hat"' },
        { broken, images },
      ),
    ),
    [],
  );
  assert.deepEqual(
    told(drawnFrom({ "levels/den/crab": 'my picture = "crab"' }, { broken })),
    ["levels/den/crab:1 error picture/cant-draw"],
  );
});

test("a family's picture starts from its own folder", () => {
  const family = { "families/rats": 'my picture = "rat"' };
  const broken = { "levels/den/nibbles.addon": "It is a link." };
  const images = ["families/rat.png"];
  const drawn = drawnFrom(
    { ...family, "levels/den/nibbles": "my family = {rats}" },
    { images, broken },
  );
  // The family sets its picture, so what is beside the script isn't for it.
  assert.deepEqual(told(drawn), []);
  const nibbles = [...drawn.looks.values()].at(-1)!;
  assert.equal(nibbles.own, undefined);
  assert.equal(nibbles.named.get("rat")!.still, "families/rat.png");

  // The same words for two files: the game couldn't tell which is meant.
  const both = { images: [...images, "levels/den/rat.png"] };
  const same = drawnFrom(
    {
      ...family,
      "levels/den/nibbles": 'my family = {rats}\nmy picture = "rat"',
    },
    both,
  );
  assert.deepEqual(told(same), [
    "levels/den/nibbles:2 error picture/two-files",
  ]);
  assert.match(same.problems[0]!.message, /Write this one as "rat\.png"\./);
  const mended = drawnFrom(
    {
      ...family,
      "levels/den/nibbles": 'my family = {rats}\nmy picture = "rat.png"',
    },
    both,
  );
  assert.deepEqual(told(mended), []);
  assert.equal(
    [...mended.looks.values()].at(-1)!.named.get("rat.png")!.still,
    "levels/den/rat.png",
  );
});

test("the game and the map have each thing in the same cell", () => {
  const drawn = drawnFrom(
    {
      "levels/den/ant": "",
      "levels/den/bee": "my row = 2",
      "levels/den/cat": "my column = 1\nmy row = 1",
      "levels/den/dog": "my column = @x",
      "levels/den/elk": "my family = {herd}",
      "levels/yard/fox": "",
      "families/herd": "my column = 3\nmy row = 1",
    },
    {
      folders: ["levels", "levels/den", "levels/yard"],
      maps: {
        "levels/den": JSON.stringify({ level: 1, key: {}, ground: ["...."] }),
      },
    },
  );
  const cellOf = (name: string) =>
    [...drawn.cells].find(([ref]) => ref.endsWith(name))?.[1];
  assert.deepEqual(cellOf("ant"), { column: 2, row: 1 });
  // (The level has one row, so a row 2 is past its edge.)
  assert.deepEqual(cellOf("bee"), { column: 1, row: 2 });
  // Those that say where they are, or work it out, are told nothing.
  for (const name of ["cat", "dog", "elk"])
    assert.equal(cellOf(name), undefined, name);
  // A level with no level.json is as big as the window.
  assert.deepEqual(cellOf("fox"), { column: 1, row: 1 });
  assert.deepEqual(told(drawn), ["levels/den/bee:0 warning picture/outside"]);
});

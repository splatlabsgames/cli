import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { nameKey, readDrawn } from "../src/drawn";
import { planFolder } from "../src/folder";
import { emptyLevel, levelText, readLevel } from "../src/level";
import { languageFor } from "../src/reading";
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
    [[{ ...image, file: "images/tree.png" }], "level/image"],
    [[{ ...image, file: "../tree.png" }], "level/image"],
    [[{ ...image, file: ".tree.png" }], "level/image"],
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

test("a level's image has to be one of the game's own pictures", () => {
  const splat = languageFor([], true);
  const drawnOf = (images: string[]) =>
    readDrawn(
      planFolder({
        scripts: [
          { name: "window", source: "" },
          { name: "levels/yard/level", source: "" },
        ],
        folders: ["levels", "levels/yard"],
        maps: { "levels/yard": pictured },
        images,
      }),
      ({ source, kind }) => splat.parse(source, { owner: ownerOf(kind) }),
    );
  const good = drawnOf(["tree.png", "My Cat.JPG", "other.png"]);
  assert.deepEqual(good.problems, []);
  assert.deepEqual(good.images, ["images/My Cat.JPG", "images/tree.png"]);
  assert.equal(good.maps.size, 1);

  const one = drawnOf(["tree.png", "my cat.jpg"]);
  assert.deepEqual(
    one.problems.map(({ path, severity, code, message }) => ({
      path,
      severity,
      code,
      message,
    })),
    [
      {
        path: "levels/yard/level.json",
        severity: "error",
        code: "level/no-image",
        message:
          'The game has no image called "My Cat.JPG". Its images folder has my cat.jpg and tree.png.',
      },
    ],
  );
  assert.equal(one.maps.size, 0);
  assert.deepEqual(one.images, []);
  assert.match(
    drawnOf([]).problems[0]!.message,
    /A picture goes in the game's images folder\./,
  );
});

/** A game with a window and a hero that is each of the format's examples. */
function drawnWith(
  names: readonly string[],
  hero: string,
  broken: Record<string, string> = {},
) {
  const splat = languageFor([], true);
  const plan = planFolder({
    scripts: [
      { name: "window", source: "" },
      { name: "hero", source: hero },
    ],
    folders: [],
    addons: Object.fromEntries(
      names.map((name) => [
        `addons/${name}.addon`,
        readFileSync(`${examples}/${name}/addon.json`, "utf8"),
      ]),
    ),
    broken,
  });
  return readDrawn(plan, ({ source, kind }) =>
    splat.parse(source, { owner: ownerOf(kind) }),
  );
}

test("a name is an addon's file, however it is written", () => {
  assert.equal(nameKey(" Long Beam "), "long-beam");
  assert.equal(nameKey("long_beam"), "long-beam");
  const drawn = drawnWith(["long-beam"], 'my picture = "Long Beam"');
  assert.deepEqual(drawn.problems, []);
  assert.ok(drawn.looks.has("long-beam"));
});

test("an addon's pictures are its poses, and a way it faces has its own", () => {
  const drawn = drawnWith(["hammer"], 'my picture = "hammer"');
  assert.deepEqual(drawn.problems, []);
  assert.deepEqual(drawn.looks.get("hammer"), {
    still: "addons/hammer.addon/walk-down.png",
    facing: { down: "addons/hammer.addon/walk-down.png" },
  });
  assert.deepEqual(drawn.pictures, {
    "addons/hammer.addon/walk-down.png": { width: 16, height: 16, cell: 16 },
  });
});

test("every example of the format has a picture, or a reason it has none", () => {
  const names = readdirSync(examples);
  for (const name of names) {
    const { problems, looks } = drawnWith(names, `my picture = "${name}"`);
    if (looks.has(name)) {
      assert.deepEqual(problems, [], name);
      continue;
    }
    assert.equal(problems.length, 1, name);
    assert.equal(problems[0]!.code, "picture/no-addon");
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

test("a picture that is no addon of the game's is a problem in the script", () => {
  const { problems } = drawnWith(["grass"], 'my picture = "goblin"');
  assert.deepEqual(
    problems.map(({ script, line, code, message }) => ({
      script,
      line,
      code,
      message,
    })),
    [
      {
        script: "hero",
        line: 1,
        code: "picture/no-addon",
        message: 'The game has no addon called "goblin". It has grass.',
      },
    ],
  );
  assert.match(
    drawnWith([], 'my picture = "goblin"').problems[0]!.message,
    /It has none yet: "splat import" puts one in\./,
  );
});

test("an addon that can't be read is a problem only where it is named", () => {
  const broken = { "addons/Old Crab.addon": "It is a link." };
  assert.deepEqual(
    drawnWith(["grass"], 'my picture = "grass"', broken).problems,
    [],
  );
  const { problems } = drawnWith([], 'my picture = "old-crab"', broken);
  assert.deepEqual(
    problems.map(({ line, code, message }) => ({ line, code, message })),
    [
      {
        line: 1,
        code: "picture/no-addon",
        message: 'The addon "old-crab" can\'t be used. It is a link.',
      },
    ],
  );
});

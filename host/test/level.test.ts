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
        '"music" means nothing in a level. It has "level", "key", "ground", "on top", "hero".',
    },
  ]);
  assert.ok(read.level);
});

/** A game with a window and a hero that is each of the format's examples. */
function drawnWith(names: readonly string[], hero: string) {
  const splat = languageFor([], true);
  const plan = planFolder({
    scripts: [
      { name: "window", source: "" },
      { name: "hero", source: hero },
    ],
    folders: [],
    addons: Object.fromEntries(
      names.map((name) => [
        name,
        readFileSync(`${examples}/${name}/addon.json`, "utf8"),
      ]),
    ),
  });
  return readDrawn(plan, ({ source, kind }) =>
    splat.parse(source, { owner: ownerOf(kind) }),
  );
}

test("a name is an addon's folder, however it is written", () => {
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
    still: "addons/hammer/walk-down.png",
    facing: { down: "addons/hammer/walk-down.png" },
  });
  assert.deepEqual(drawn.pictures, {
    "addons/hammer/walk-down.png": { width: 16, height: 16, cell: 16 },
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

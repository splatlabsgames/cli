import assert from "node:assert/strict";
import { test } from "node:test";

import { fileName, newPath, newText, scriptName } from "../src/names";

test("a typed name becomes a file in the right place", () => {
  assert.equal(scriptName("  Rat  King "), "rat-king");
  assert.equal(
    newPath("level", "Big Hall"),
    "levels/big-hall/level.splatscript",
  );
  assert.equal(
    newPath("thing", "Rat King", "levels/cellar"),
    "levels/cellar/rat-king.splatscript",
  );
  assert.equal(newPath("family", "Goblins"), "families/goblins.splatscript");
  assert.equal(newPath("helper", "Maths"), "maths.splatscript");
  assert.equal(newPath("window", ""), "window.splatscript");
  assert.equal(fileName(" Notes "), "Notes.splatscript");
  assert.equal(fileName("scores.json"), "scores.json");
  assert.equal(fileName(""), "");
});

test("a game's name can't end the words it is written in", () => {
  assert.equal(
    newText("window", "", 'My "{best}" \\ game'),
    'my title = "My best  game"\nmy columns = 16\nmy rows = 12\n',
  );
});

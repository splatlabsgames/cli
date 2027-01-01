import assert from "node:assert/strict";
import { test } from "node:test";

import { gameFiles } from "../../host/src/picture-path";
import {
  itsPicture,
  noPicture,
  pictureWords,
  unsaidPicture,
  type MapLooks,
} from "../src/map-pictures";
import { placedText } from "../src/names";
import { HERO_PLACED, placeOf, THING_PLACED } from "../src/placed";

const files = gameFiles([
  "addons/hammer.addon",
  "families/rat.png",
  "hero.png",
  "images/icon@2x.png",
  "images/tree.png",
  "levels/den/gnome.png",
  "levels/den/hat.png",
  "levels/den/rat.png",
  "levels/yard/gnome.png",
]);
const script = "levels/den/gnome.splatscript";
const thing = (text: string, path = script): MapLooks => ({
  path,
  place: placeOf(text),
});
const rats = (text: string) => thing(text, "families/rats.splatscript");

test("the path that is written starts from the script's folder", () => {
  for (const [path, file, words] of [
    // Beside the script, in another folder, and in the game's own.
    [script, "levels/den/hat.png", "hat.png"],
    [script, "levels/yard/gnome.png", "../yard/gnome.png"],
    [script, "images/tree.png", "../../images/tree.png"],
    [script, "hero.png", "../../hero.png"],
    ["hero.splatscript", "hero.png", "hero.png"],
    ["hero.splatscript", "addons/hammer.addon", "addons/hammer.addon"],
    // A plain "@" isn't a @variable's.
    [script, "images/icon@2x.png", "../../images/icon@2x.png"],
  ] as const) {
    assert.deepEqual(pictureWords(path, file, files), { words });
    // What is written leads to the file: in a script, and in a new one.
    const settings = path === script ? THING_PLACED : HERO_PLACED;
    const text = settings.write("my health = 5\n", "picture", words)!;
    for (const each of [text, placedText("a thing", words, 1, 1)])
      assert.deepEqual(
        itsPicture({ path, place: placeOf(each, settings) }, undefined, files),
        { from: "script", file },
      );
  }
});

test("a path that a script can't have isn't written", () => {
  const whyOf = (file: string) => {
    const said = pictureWords(script, file, files);
    return "why" in said ? said.why : said.words;
  };
  assert.match(whyOf(`images/${"a".repeat(60)}.png`), /too long for a script/);
  for (const letter of ['"', "\\", "{", "}"])
    assert.match(whyOf(`images/a${letter}b.png`), /has a letter that/);
});

test("with nothing in its script, a thing has the picture beside it", () => {
  assert.deepEqual(itsPicture(thing(""), undefined, files), {
    from: "beside",
    file: "levels/den/gnome.png",
  });
  assert.deepEqual(
    itsPicture(
      thing('my direction = "left"', "levels/den/elf.splatscript"),
      undefined,
      files,
    ),
    { from: "beside", direction: "left" },
  );
  assert.equal(
    noPicture("elf", "levels/den/elf.splatscript"),
    "elf has no picture. Pick one, or put elf.png beside its script.",
  );
  // What it would have is known while it has another.
  const hat = thing('my picture = "hat"');
  assert.equal(itsPicture(hat, undefined, files).file, "levels/den/hat.png");
  assert.deepEqual(unsaidPicture(hat, undefined, files), {
    from: "beside",
    file: "levels/den/gnome.png",
  });
});

test("a picture that isn't there is told of as splat does", () => {
  const { from, file, why } = itsPicture(
    thing('my picture = "tree"'),
    undefined,
    files,
  );
  assert.deepEqual([from, file], ["script", undefined]);
  assert.match(why!, /^There is no picture called "tree" in levels\/den/);
  assert.match(
    itsPicture(thing("my picture = @hat"), undefined, files).why!,
    /works its picture out/,
  );
});

test("a family's picture is its members', unless they say", () => {
  const family = rats('my picture = "rat.png"\nmy direction = "up"');
  assert.deepEqual(itsPicture(thing(""), family, files), {
    from: "family",
    file: "families/rat.png",
    direction: "up",
  });
  assert.deepEqual(
    itsPicture(
      thing('my picture = "hat"\nmy direction = "left"'),
      family,
      files,
    ),
    { from: "script", file: "levels/den/hat.png", direction: "left" },
  );
  assert.equal(
    unsaidPicture(thing('my picture = "hat"'), family, files).from,
    "family",
  );
  assert.equal(itsPicture(thing(""), rats(""), files).from, "beside");

  // The same words for another file than the family's are made to differ.
  assert.deepEqual(pictureWords(script, "levels/den/rat.png", files, family), {
    words: "./rat.png",
  });
  assert.deepEqual(
    pictureWords(script, "levels/den/rat.png", files, rats("")),
    {
      words: "rat.png",
    },
  );
  assert.equal(
    itsPicture(thing('my picture = "./rat.png"'), family, files).file,
    "levels/den/rat.png",
  );
});

test("the one beside the script takes the line out", () => {
  const text = 'my name = "a gnome"\nmy picture = "hat.png"\nmy column = 2\n';
  const next = THING_PLACED.remove(text, "picture")!;
  assert.equal(next, 'my name = "a gnome"\nmy column = 2\n');
  assert.equal(
    itsPicture(thing(next), undefined, files).file,
    "levels/den/gnome.png",
  );
  // One that is worked out is the script's own to change.
  assert.equal(THING_PLACED.remove("my picture = @hat\n", "picture"), null);
});

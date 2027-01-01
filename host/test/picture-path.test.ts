import assert from "node:assert/strict";
import { test } from "node:test";

import { scriptWindowPictures } from "@splatlabsgames/splat-script";

import {
  folderOf,
  gameFiles,
  isAddonFile,
  isPlainPicture,
  nameOf,
  ownPicture,
  pathFrom,
  pictureFile,
} from "../src/picture-path";
import { languageFor } from "../src/reading";
import { ownerOf } from "../src/vocabulary";

/** What some words in a script of levels/den are, in a game of these files. */
const inDen = (words: string, ...files: string[]) =>
  pictureFile(words, "levels/den", gameFiles(files));
const code = (found: ReturnType<typeof pictureFile>) =>
  typeof found === "string" ? found : found.code;
const message = (found: ReturnType<typeof pictureFile>) =>
  typeof found === "string" ? found : found.message;

test("a name alone is a file beside the script", () => {
  assert.equal(inDen("elf", "levels/den/elf.png"), "levels/den/elf.png");
  assert.equal(inDen("elf", "levels/den/elf.addon"), "levels/den/elf.addon");
  assert.equal(inDen("elf.png", "levels/den/elf.png"), "levels/den/elf.png");
  assert.equal(
    inDen("elf.addon", "levels/den/elf.addon"),
    "levels/den/elf.addon",
  );
});

test("a path starts from the script's folder", () => {
  for (const [words, file] of [
    ["../../images/foo.png", "images/foo.png"],
    ["../../foo.png", "foo.png"],
    ["../cave/foo.webp", "levels/cave/foo.webp"],
    ["more/foo.addon", "levels/den/more/foo.addon"],
    ["./foo.jpg", "levels/den/foo.jpg"],
    ["../den/foo.jpeg", "levels/den/foo.jpeg"],
  ] as const)
    assert.equal(inDen(words, file), file, words);
  // The hero's script is in the game's own folder.
  const files = gameFiles(["images/foo.png", "foo.png"]);
  assert.equal(pictureFile("images/foo.png", "", files), "images/foo.png");
  assert.equal(pictureFile("foo", "", files), "foo.png");
  assert.equal(pictureFile("./foo.png", "", files), "foo.png");
});

test("the endings of a name alone are tried in order", () => {
  const all = ["addon", "png", "jpg", "jpeg", "webp"].map(
    (ending) => `levels/den/elf.${ending}`,
  );
  for (const [at, file] of all.entries())
    assert.equal(inDen("elf", ...all.slice(at).reverse()), file);
  // Writing the ending picks another one.
  assert.equal(inDen("elf.webp", ...all), "levels/den/elf.webp");
  // No other ending is a picture's.
  assert.equal(code(inDen("elf", "levels/den/elf.gif")), "picture/not-found");
  // What a picture is saved as doesn't matter to a name that isn't it.
  assert.equal(
    inDen("elf.v2", "levels/den/elf.v2.png"),
    "levels/den/elf.v2.png",
  );
});

test("the game is never searched for a name", () => {
  const files = ["images/elf.png", "addons/elf.addon", "levels/cave/elf.png"];
  for (const words of ["elf", "elf.png", "elf.addon"]) {
    const found = inDen(words, ...files);
    assert.equal(code(found), "picture/not-found", words);
    assert.match(message(found), /in levels\/den/);
  }
  assert.equal(
    message(inDen("elf")),
    'There is no picture called "elf" in levels/den, as elf.addon, elf.png, elf.jpg, elf.jpeg or elf.webp. For one in another folder, write the way to it, like "../../images/elf.png".',
  );
  assert.equal(
    message(pictureFile("elf.png", "", gameFiles([]))),
    'There is no picture called "elf.png" in the game\'s folder. For one in another folder, write the way to it, like "images/elf.png".',
  );
});

test("only a name alone can leave out its ending", () => {
  const found = inDen("../../images/foo", "images/foo.png");
  assert.equal(code(found), "picture/not-found");
  assert.equal(
    message(found),
    '"../../images/foo" needs the file\'s ending too: "../../images/foo.png".',
  );
  assert.equal(code(inDen("./foo", "levels/den/foo.png")), "picture/not-found");
  assert.equal(
    message(inDen("../../images/foo.png", "foo.png")),
    'There is no picture at "../../images/foo.png": the game has no file images/foo.png.',
  );
});

test("capitals don't count, and every other letter does", () => {
  assert.equal(inDen("ELF", "levels/den/elf.PNG"), "levels/den/elf.PNG");
  assert.equal(
    inDen("../../Images/Foo.PNG", "images/foo.png"),
    "images/foo.png",
  );
  for (const words of ["old crab", "old_crab", "oldcrab"])
    assert.equal(
      code(inDen(words, "levels/den/old-crab.png")),
      "picture/not-found",
      words,
    );
  // Two files that differ in nothing else: the one that is written just so.
  const both = ["levels/den/elf.png", "levels/den/Elf.png"];
  assert.equal(inDen("elf.png", ...both), "levels/den/elf.png");
  assert.equal(inDen("Elf.png", ...both), "levels/den/Elf.png");
});

test("a plain @ that was read from a script is an @", () => {
  const splat = languageFor([], true);
  const [words] = scriptWindowPictures(
    splat.parse('my picture = "icon\\@2x.png"', { owner: ownerOf("hero") }),
  );
  const files = gameFiles(["icon@2x.png"]);
  assert.equal(pictureFile(words!, "", files), "icon@2x.png");
  // A level.json has it as it is.
  assert.equal(pictureFile("icon@2x.png", "", files), "icon@2x.png");
  assert.match(
    message(pictureFile(words!, "", gameFiles([]))),
    /"icon@2x\.png"/,
  );
});

test("a path that leads out of the game is told of", () => {
  for (const words of ["../../../foo.png", "../../../../etc/foo.png"])
    assert.equal(code(inDen(words, "foo.png")), "picture/outside-game", words);
  // Even when it comes back in.
  assert.equal(
    code(inDen("../../../game/foo.png", "foo.png")),
    "picture/outside-game",
  );
  // A path has no first "/", and a "\" is no folder's.
  for (const words of ["/foo.png", "..\\..\\foo.png", "..", ".", ""])
    assert.equal(code(inDen(words, "foo.png")), "picture/not-found", words);
});

test("a script that says nothing has what is beside it, with its name", () => {
  const own = (script: string, ...files: string[]) =>
    ownPicture(script, gameFiles(files));
  const gnome = "levels/den/gnome";
  assert.equal(own(gnome, `${gnome}.png`), `${gnome}.png`);
  assert.equal(own(gnome, `${gnome}.png`, `${gnome}.addon`), `${gnome}.addon`);
  assert.equal(own(gnome, "levels/den/Gnome.PNG"), "levels/den/Gnome.PNG");
  assert.equal(own("hero", "hero.webp"), "hero.webp");
  assert.equal(own(gnome, "gnome.png", "levels/cave/gnome.png"), undefined);
  assert.equal(own(gnome, `${gnome}.gif`, `${gnome}s.png`), undefined);
});

test("the path that is written leads back to the file", () => {
  for (const [folder, file, words] of [
    ["levels/den", "levels/den/gnome.png", "gnome.png"],
    ["levels/den", "images/foo.png", "../../images/foo.png"],
    ["levels/den", "foo.png", "../../foo.png"],
    ["levels/den", "levels/cave/foo.addon", "../cave/foo.addon"],
    ["levels/den", "levels/den/more/foo.png", "more/foo.png"],
    ["levels/den", "levels/foo.png", "../foo.png"],
    // A file that has a folder's name.
    ["levels/den", "levels/den.png", "../den.png"],
    ["", "images/foo.png", "images/foo.png"],
    ["", "foo.png", "foo.png"],
  ] as const) {
    assert.equal(pathFrom(folder, file), words);
    assert.equal(pictureFile(words, folder, gameFiles([file])), file);
  }
});

test("a file is an addon or a plain picture by its ending", () => {
  assert.ok(isAddonFile("levels/den/Gnome.ADDON"));
  assert.ok(!isAddonFile("gnome.addon/a.png"));
  for (const file of ["a.png", "a.JPG", "b/a.jpeg", "a.webp"])
    assert.ok(isPlainPicture(file), file);
  for (const file of ["a.gif", "a.addon", "png", "a.png/b"])
    assert.ok(!isPlainPicture(file), file);
  assert.deepEqual([folderOf("a/b/c.png"), folderOf("c.png")], ["a/b", ""]);
  assert.deepEqual([nameOf("a/b/c.png"), nameOf("c.png")], ["c.png", "c.png"]);
});

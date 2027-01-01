import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";

import { languageOf } from "../src/language";

/** What the editor takes a file's first word after "my " for. */
function setting(path: string, hasWindow: boolean): string {
  const state = EditorState.create({
    doc: 'my title = "Cellar"',
    extensions: languageOf(path, hasWindow),
  });
  return (
    ensureSyntaxTree(state, state.doc.length)?.resolveInner(3, 1).name ?? ""
  );
}

test("only a script has the language's words", () => {
  assert.equal(setting("level.json", false), "");
  assert.equal(setting("notes.txt", true), "");
  assert.notEqual(setting("game.splatscript", false), "");
});

test("the window's words are known in a game that has a window", () => {
  assert.equal(setting("levels/cellar/lamp.splatscript", true), "Property");
  assert.equal(setting("levels/cellar/lamp.splatscript", false), "Function");
});

test("it stays the same object, so an open file isn't read again", () => {
  assert.equal(
    languageOf("game.splatscript", true),
    languageOf("hero.splatscript", true),
  );
  assert.notEqual(
    languageOf("game.splatscript", true),
    languageOf("game.splatscript", false),
  );
});

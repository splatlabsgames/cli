import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatted,
  close,
  conflicted,
  EMPTY,
  missing,
  moved,
  opened,
  pick,
  recovered,
  recoveryOf,
  removed,
  reread,
  saved,
  taken,
  type,
  unsavedIn,
  type Workspace,
} from "../src/workspace";

const read = (text: string, version = `v-${text}`) => ({ text, version });
const three = ["a", "b", "c"].reduce<Workspace>(
  (at, path) => opened(at, path, read(path)),
  EMPTY,
);

test("each file has its own words, and says if they are saved", () => {
  let at = type(type(three, "a", "a1"), "b", "b1");
  assert.deepEqual(unsavedIn(at), ["a", "b"]);
  assert.equal(at.open, "c");
  // More was typed while it was being saved.
  at = type(at, "a", "a2");
  at = saved(at, "a", read("a1"));
  assert.deepEqual(unsavedIn(at), ["a", "b"]);
  at = saved(at, "a", read("a2"));
  assert.deepEqual(unsavedIn(at), ["b"]);
  // Typed back as it was.
  assert.deepEqual(unsavedIn(type(at, "b", "b")), []);
});

test("closing a tab opens the next one, and loses nothing", () => {
  let at = close(pick(three, "b"), "b");
  assert.deepEqual([at.tabs, at.open], [["a", "c"], "c"]);
  at = close(at, "a");
  assert.equal(at.open, "c");
  at = close(at, "c");
  assert.deepEqual([at.tabs, at.open, at.files.size], [[], null, 0]);

  at = close(type(three, "b", "typed"), "b");
  assert.deepEqual(at.tabs, ["a", "c"]);
  assert.deepEqual(unsavedIn(at), ["b"]);
  const again = opened(at, "b", read("b"));
  assert.equal(again.files.get("b")!.text, "typed");
  assert.equal(again.open, "b");
  // Run saves it too, and then it isn't needed any more.
  assert.equal(saved(at, "b", read("typed")).files.has("b"), false);
});

test("a file that something else changed", () => {
  const typed = type(three, "b", "mine");
  let at = reread(reread(typed, "a", read("new a")), "b", read("new b"));
  assert.equal(at.files.get("a")!.text, "new a");
  assert.deepEqual(unsavedIn(at), ["b"]);
  assert.equal(at.files.get("b")!.text, "mine");
  assert.equal(at.files.get("b")!.version, "v-b");
  at = conflicted(at, "b");
  assert.equal(at.files.get("b")!.conflict, true);
  assert.equal(
    saved(at, "b", read("mine")).files.get("b")!.conflict,
    undefined,
  );
  at = taken(at, "b", read("new b"));
  assert.deepEqual([at.files.get("b")!.text, unsavedIn(at)], ["new b", []]);
  assert.equal(at.files.get("b")!.conflict, undefined);

  at = missing(missing(typed, "a"), "b");
  assert.deepEqual(at.tabs, ["b", "c"]);
  assert.deepEqual(unsavedIn(at), ["b"]);
});

test("a folder gets another name, or is deleted", () => {
  const at = ["x/a", "x/b", "xy"].reduce<Workspace>(
    (at, path) => opened(at, path, read(path)),
    EMPTY,
  );
  const typed = type(pick(at, "x/a"), "x/b", "typed");
  const next = moved(typed, "x", "z");
  assert.deepEqual([next.tabs, next.open], [["z/a", "z/b", "xy"], "z/a"]);
  assert.deepEqual(unsavedIn(next), ["z/b"]);
  assert.equal(next.files.get("z/a")!.id, at.files.get("x/a")!.id);
  const gone = removed(typed, "x");
  assert.deepEqual([gone.tabs, gone.open, unsavedIn(gone)], [["xy"], "xy", []]);
});

test("a game comes back as it was left", () => {
  const left = recoveryOf(
    close(type(type(pick(three, "a"), "a", "a1"), "c", "c1"), "c"),
  );
  assert.deepEqual(left, {
    tabs: ["a", "b"],
    open: "a",
    unsaved: { a: "a1", c: "c1" },
    versions: { a: "v-a", c: "v-c" },
  });
  const at = recovered(
    left,
    new Map([
      ["a", read("changed since")],
      ["b", read("b")],
      ["c", null],
    ]),
  );
  assert.deepEqual([at.tabs, at.open], [["a", "b"], "a"]);
  assert.deepEqual(unsavedIn(at), ["a", "c"]);
  // Saving it finds out that the file isn't that one any more.
  assert.equal(at.files.get("a")!.version, "v-a");
  // One that is gone, with nothing typed in it, stays gone.
  const without = recovered(left, new Map());
  assert.deepEqual(without.tabs, ["a"]);
  assert.equal(recovered({ ...left, open: "b" }, new Map()).open, "a");
  assert.equal(
    recovered(
      { tabs: null, open: "", unsaved: null, versions: null },
      new Map(),
    ).open,
    null,
  );
});

test("what is typed while a file is formatted stays", () => {
  const read = { text: "a\n  b\n", version: "2" };
  const before = opened(EMPTY, "a", { text: "a\nb\n", version: "1" });
  assert.deepEqual(formatted(before, "a", read).files.get("a"), {
    id: 1,
    saved: read.text,
    ...read,
  });
  const typed = formatted(type(before, "a", "a\nbc\n"), "a", read);
  const file = typed.files.get("a")!;
  assert.equal(file.text, "a\nbc\n");
  // It isn't saved yet, and saving it is no conflict.
  assert.deepEqual(unsavedIn(typed), ["a"]);
  assert.equal(file.version, "2");
  assert.equal(formatted(before, "gone", read), before);
});

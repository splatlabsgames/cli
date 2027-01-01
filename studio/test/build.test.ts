import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import type { Checked, Problem } from "../src/backend";
import {
  Builder,
  FRIENDLY,
  friendly,
  inOrder,
  outcome,
  PAUSE,
  type Build,
} from "../src/build";

const problem = (severity: string, message = ""): Problem => ({
  file: "game.splatscript",
  severity,
  message,
});

/** A Builder with a mock of Go, whose checks end when the test says so. */
function starts(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked: {
    game: string;
    unsaved: Readonly<Record<string, string>>;
    end: (found: Checked) => Promise<void>;
    fail: (why: string) => Promise<void>;
  }[] = [];
  const shown: Build[] = [];
  const settled = async () => {
    for (let turns = 0; turns < 10; turns++) await Promise.resolve();
  };
  const builder = new Builder(
    (game, unsaved) =>
      new Promise((done, fail) =>
        asked.push({
          game,
          unsaved,
          end: (found) => (done(found), settled()),
          fail: (why) => (fail(new Error(why)), settled()),
        }),
      ),
    (now) => shown.push(now),
  );
  return { builder, asked, shown, now: () => shown.at(-1)! };
}

const NONE: Checked = { problems: [] };
const files = {};

test("a game is checked when it is opened, and after a pause from then on", async (t) => {
  const { builder, asked, now } = starts(t);
  builder.changed({ game: "Hall", unsaved: {}, files });
  t.mock.timers.tick(0);
  assert.equal(asked.length, 1);
  assert.deepEqual(now(), { found: null, isChecking: true });
  await asked[0]!.end(NONE);
  assert.deepEqual(now(), { found: NONE, isChecking: false });

  // Each key begins the pause again.
  for (const text of ["d", "da", "dance"]) {
    builder.changed({ game: "Hall", unsaved: { a: text }, files });
    t.mock.timers.tick(PAUSE - 1);
  }
  assert.equal(asked.length, 1);
  t.mock.timers.tick(1);
  assert.deepEqual(asked[1]!.unsaved, { a: "dance" });
  // The last problems stay until there are others.
  assert.deepEqual(now(), { found: NONE, isChecking: true });
});

test("only what can change the outcome has it checked again", async (t) => {
  const { builder, asked } = starts(t);
  builder.changed({ game: "Hall", unsaved: { a: "x" }, files });
  t.mock.timers.tick(0);
  await asked[0]!.end(NONE);
  // Another tab is in front.
  builder.changed({ game: "Hall", unsaved: { a: "x" }, files });
  t.mock.timers.tick(PAUSE);
  assert.equal(asked.length, 1);
  // It was saved.
  builder.changed({ game: "Hall", unsaved: {}, files });
  t.mock.timers.tick(PAUSE);
  assert.equal(asked.length, 2);
  await asked[1]!.end(NONE);
  // Something else may have changed the files.
  builder.changed({ game: "Hall", unsaved: {}, files: {} });
  t.mock.timers.tick(PAUSE);
  assert.equal(asked.length, 3);
});

test("one check goes on at a time, and the newest words get one", async (t) => {
  const { builder, asked } = starts(t);
  const type = (text: string) =>
    builder.changed({ game: "Hall", unsaved: { a: text }, files });
  type("1");
  t.mock.timers.tick(0);
  type("2");
  t.mock.timers.tick(PAUSE);
  type("3");
  t.mock.timers.tick(PAUSE);
  assert.equal(asked.length, 1);
  await asked[0]!.end(NONE);
  // Its pause is over already.
  assert.equal(asked.length, 2);
  assert.deepEqual(asked[1]!.unsaved, { a: "3" });
  type("4");
  await asked[1]!.end(NONE);
  // This one's isn't.
  assert.equal(asked.length, 2);
  t.mock.timers.tick(PAUSE);
  assert.deepEqual(asked[2]!.unsaved, { a: "4" });
  await asked[2]!.end(NONE);
  t.mock.timers.tick(PAUSE * 5);
  assert.equal(asked.length, 3);
});

test("what was wrong with another game isn't shown", async (t) => {
  const { builder, asked, shown, now } = starts(t);
  builder.changed({ game: "Hall", unsaved: {}, files });
  t.mock.timers.tick(0);
  builder.changed({ game: "Cave", unsaved: {}, files: {} });
  t.mock.timers.tick(0);
  const before = shown.length;
  await asked[0]!.end({ problems: [problem("error")] });
  assert.ok(shown.slice(before).every(({ found }) => found === null));
  assert.equal(asked[1]!.game, "Cave");
  await asked[1]!.end(NONE);
  assert.deepEqual(now(), { found: NONE, isChecking: false });

  builder.changed(null);
  t.mock.timers.tick(PAUSE);
  assert.deepEqual(now(), { found: null, isChecking: false });
  assert.equal(asked.length, 2);
});

test("a check that fails says why, and the next one goes on", async (t) => {
  const { builder, asked, now } = starts(t);
  builder.changed({ game: "Hall", unsaved: {}, files });
  t.mock.timers.tick(0);
  await asked[0]!.fail("No.");
  assert.deepEqual(now().found, { problems: [], error: "No." });
  builder.changed({ game: "Hall", unsaved: { a: "x" }, files });
  t.mock.timers.tick(PAUSE);
  assert.equal(asked.length, 2);
  // The page is gone.
  const count = asked.length;
  builder.changed({ game: "Hall", unsaved: { a: "y" }, files });
  builder.stop();
  t.mock.timers.tick(PAUSE);
  await asked[1]!.end(NONE);
  assert.equal(asked.length, count);
});

test("the errors are first, and counted", () => {
  const [error, warning] = [problem("error"), problem("warning")];
  assert.deepEqual(inOrder([warning, error]), [error, warning]);
  const says = (...problems: Problem[]) => outcome({ problems });
  assert.deepEqual(says(), { text: "No errors found", isGood: true });
  assert.deepEqual(says(warning), { text: "1 warning", isGood: true });
  assert.deepEqual(says(error, error, warning), {
    text: "2 errors, 1 warning",
    isGood: false,
  });
  assert.equal(outcome({ problems: [], error: "No." }).isGood, false);
});

test("each emoji is a whole one, and can be picked", () => {
  const segments = new Intl.Segmenter();
  for (const [at, emoji] of FRIENDLY.entries()) {
    assert.match(emoji, /^\p{Emoji_Presentation}$/u);
    assert.equal(friendly((at + 0.5) / FRIENDLY.length), emoji);
  }
  assert.equal(
    [...segments.segment(FRIENDLY.join(""))].length,
    FRIENDLY.length,
  );
  assert.ok(FRIENDLY.includes(friendly()));
});

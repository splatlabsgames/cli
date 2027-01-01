import assert from "node:assert/strict";
import test from "node:test";

import { play, printed, readShared, sharedTests } from "./support/shared";

const names = sharedTests();

test("there are tests to run", () => assert.ok(names.length > 20));

for (const name of names) {
  const { wanted, scripts, files } = readShared(name);
  test(`${name}: ${wanted.about}`, () => {
    const played = play(scripts, wanted, files);
    const {
      problems = [],
      prints = [],
      cries = [],
      notes = [],
      over,
      saved = {},
    } = wanted;
    const { window, frames = [], places = [] } = wanted;
    assert.deepEqual(played.problems, problems);
    assert.deepEqual(printed(played, "out", prints), prints);
    assert.deepEqual(printed(played, "cry", cries), cries);
    assert.deepEqual(printed(played, "note", notes), notes);
    assert.deepEqual(played.over, over);
    assert.deepEqual(played.saved, saved);
    assert.deepEqual(played.window, window);
    assert.deepEqual(played.frames, frames);
    assert.deepEqual(played.places, places);
    assert.deepEqual(played.tested, wanted.tested);
  });
}

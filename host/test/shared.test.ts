import assert from "node:assert/strict";
import test from "node:test";

import { play, printed, readShared, sharedTests } from "./support/shared";

const names = sharedTests();

test("there are tests to run", () => assert.ok(names.length > 20));

for (const name of names) {
  const { wanted, scripts } = readShared(name);
  test(`${name}: ${wanted.about}`, () => {
    const played = play(scripts, wanted);
    const { problems = [], prints = [], notes = [], over } = wanted;
    assert.deepEqual(played.problems, problems);
    assert.deepEqual(printed(played, "out", prints), prints);
    assert.deepEqual(printed(played, "note", notes), notes);
    assert.deepEqual(played.over, over);
  });
}

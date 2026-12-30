/** The games in examples/ read without a problem, written as Format does. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { membersOf, planFolder } from "../src/folder";
import { formatFile } from "../src/format";
import { createHost } from "../src/host";
import { languageFor } from "../src/reading";
import { ownerOf } from "../src/vocabulary";
import { filesIn, requestFor, SHARED } from "./support/shared";

const EXAMPLES = path.join(SHARED, "../examples");

for (const name of fs.readdirSync(EXAMPLES)) {
  const { scripts, files } = filesIn(path.join(EXAMPLES, name));
  const request = requestFor(scripts, {});

  test(`${name} has no problems`, () => {
    const checked = createHost().ask({ ...request, do: "check" });
    assert.ok(checked.is === "checked");
    // One about a file is only a problem when there is none.
    const problems = checked.problems.filter(
      ({ file }) => file === undefined || !files.has(file),
    );
    assert.deepEqual(problems, []);
  });

  test(`${name} is formatted`, () => {
    // As `splat format` leaves it, and as each one's own script too.
    for (const source of scripts.values())
      assert.equal(formatFile(source), source);
    const splat = languageFor([]);
    const plan = planFolder(request.folder!);
    for (const { source, kind } of membersOf(plan))
      assert.equal(
        splat.format(source, ownerOf(kind)).trimEnd(),
        source.trimEnd(),
      );
  });
}

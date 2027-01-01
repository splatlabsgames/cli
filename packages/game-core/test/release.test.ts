import assert from "node:assert/strict";
import test from "node:test";

import {
  datedChangelog,
  nextVersion,
  PACKAGES,
  versioned,
  // @ts-expect-error: a plain script, with no types.
} from "../../../scripts/release.mjs";

test("a version goes up by the part that is asked for", () => {
  assert.equal(nextVersion("0.1.2", "patch"), "0.1.3");
  assert.equal(nextVersion("0.1.2", "minor"), "0.2.0");
  assert.equal(nextVersion("0.1.2", "major"), "1.0.0");
  assert.throws(() => nextVersion("0.1.2-beta", "patch"), /plain x\.y\.z/);
  assert.throws(() => nextVersion("0.1.2", "big"), /patch, minor or major/);
});

test("a changelog's unreleased notes go under the new version", () => {
  const first = "# Changelog\n\n## Unreleased\n\n- One for $1.\n";
  const { notes, changelog } = datedChangelog(first, "0.1.0", "2026-12-29");
  assert.equal(notes, "- One for $1.");
  assert.equal(
    changelog,
    "# Changelog\n\n## Unreleased\n\n## 0.1.0 (2026-12-29)\n\n- One for $1.\n",
  );
  const second = changelog.replace("Unreleased\n", "Unreleased\n\n- Two.\n");
  assert.equal(
    datedChangelog(second, "0.2.0", "2027-01-02").changelog,
    "# Changelog\n\n## Unreleased\n\n## 0.2.0 (2027-01-02)\n\n- Two.\n\n## 0.1.0 (2026-12-29)\n\n- One for $1.\n",
  );
  assert.throws(
    () => datedChangelog(changelog, "0.2.0", "2027-01-02"),
    /no notes/,
  );
});

test("the packages have the command's version, so they are released together", async () => {
  const fs = await import("node:fs");
  const read = (file: string) =>
    JSON.parse(
      fs.readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8"),
    ) as { version: string };
  for (const name of PACKAGES as string[])
    assert.equal(
      read(`packages/${name}/package.json`).version,
      read("package.json").version,
      name,
    );
  assert.equal(
    versioned('{\n  "version": "0.1.2",\n  "x": "0.1.2"\n}', "0.1.2", "0.2.0"),
    '{\n  "version": "0.2.0",\n  "x": "0.1.2"\n}',
  );
});

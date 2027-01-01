import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  createSplatScript,
  SCRIPT_FEATURES,
  type Vocabulary,
} from "@splatlabsgames/splat-script";

import { createHost } from "../src";
import { ANYONE, WINDOWED } from "../src/vocabulary";

const answer = createHost().ask({ do: "words" });
assert.ok(answer.is === "words");
const words = JSON.parse(answer.vocabulary) as Vocabulary;

test("the words are all there as data, but for the hooks", () => {
  const { hooks, ...rest } = WINDOWED;
  assert.ok(hooks);
  assert.deepEqual(words, rest);
});

test("a tool with only the data misreads nothing but coins and the bag", () => {
  const data = createSplatScript(words, { features: SCRIPT_FEATURES });
  const whole = createSplatScript(WINDOWED, { features: SCRIPT_FEATURES });
  const folder = new URL("../../../examples/", import.meta.url);
  const scripts = fs
    .readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".splatscript"));
  assert.ok(scripts.length > 10);
  for (const name of scripts) {
    const source = fs.readFileSync(new URL(name, folder), "utf8");
    const wrong = (splat: typeof data) =>
      splat
        .parse(source, { owner: ANYONE })
        .problems.filter(({ severity }) => severity === "error")
        .map(({ line }) => source.split("\n")[line - 1]!);
    const known = new Set(wrong(whole));
    for (const line of wrong(data).filter((each) => !known.has(each)))
      assert.match(line, /\b(give|take|has|bag)\b/, name);
  }
});

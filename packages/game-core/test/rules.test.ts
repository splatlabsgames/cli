/**
 * The rules the Go program has too: which names a game's files may have,
 * what is taken out of words, and how many ticks are due. The first two are
 * in tests/rules, which the Go program reads as well.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { clean } from "../src/clean";
import { BETWEEN_MS, due, MOST_BEHIND_MS, type Timing } from "../src/clock";
import { allowedName, readableName, writableName } from "../src/files";
import { SHARED } from "./support/shared";

const rules = <T>(name: string) =>
  JSON.parse(fs.readFileSync(path.join(SHARED, "rules", name), "utf8")) as T;

test("a file's name is allowed, readable and writable as the rules say", () => {
  const { names } = rules<{
    names: {
      name: string;
      allowed: boolean;
      readable: boolean;
      writable: boolean;
    }[];
  }>("names.json");
  assert.ok(names.length > 40);
  for (const { name, allowed, readable, writable } of names) {
    const shown = JSON.stringify(name);
    assert.equal(allowedName(name), allowed, `${shown} allowed`);
    assert.equal(readableName(name), readable, `${shown} readable`);
    assert.equal(writableName(name), writable, `${shown} writable`);
  }
});

test("words are cleaned as the rules say", () => {
  const { texts } = rules<{ texts: { text: string; clean: string }[] }>(
    "clean.json",
  );
  assert.ok(texts.length > 5);
  for (const { text, clean: wanted } of texts)
    assert.equal(clean(text), wanted, JSON.stringify(text));
});

const TICK_MS = 5;

/** The ticks that are due at each of these times, one after the other. */
function ticksAt(clocks: number[]): number[] {
  let timing: Timing | undefined;
  return clocks.map((clock) => {
    const now = due(timing, clock, TICK_MS);
    timing = { ...now.timing, ran: now.timing.ran + now.ticks };
    return now.ticks;
  });
}

test("the first tick is at once, and then one is due each time a tick's time has passed", () => {
  assert.deepEqual(ticksAt([100, 105, 110, 112, 115]), [1, 1, 1, 0, 1]);
  assert.deepEqual(ticksAt([0, BETWEEN_MS, 2 * BETWEEN_MS]), [1, 2, 2]);
});

test("a clock that stands still, or goes back, has no ticks due", () => {
  assert.deepEqual(ticksAt([50, 50, 20, 55]), [1, 0, 0, 1]);
});

test("a game that fell behind doesn't rush to catch up", () => {
  const most = MOST_BEHIND_MS / TICK_MS;
  // Ten seconds went by at once: only the most it can be behind is run, and
  // the tick that is due now.
  assert.deepEqual(ticksAt([0, 10_000, 10_005]), [1, most + 1, 1]);
});

test("ticks that weren't run are still due", () => {
  const first = due(undefined, 0, TICK_MS);
  // The game ran none of them: it was busy.
  assert.equal(due(first.timing, 20, TICK_MS).ticks, 5);
});

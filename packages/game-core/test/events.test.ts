/**
 * What the host does for whoever plays a game by a clock and shows it as
 * events: the Go program with `--json`, and a page.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { BETWEEN_MS } from "../src/clock";
import { createHost } from "../src/host";
import type { Going, GoOnRequest } from "../src/messages";
import { requestFor } from "./support/shared";

// (The tab in what it says is a real one.)
const SCRIPT = `when I start
  say "Hello,\tworld!"
  wait 1 second
  say "Later."
  @name = the answer to "Who is there?" with "Ann", "Bob"
  say "Hi, @name."
end
`;

function started(events: boolean, source = SCRIPT) {
  const host = createHost();
  const going = host.ask({
    ...requestFor(new Map([["main", source]]), {}),
    do: "start",
    ...(events ? { events: true as const } : {}),
  });
  assert.equal(going.is, "going");
  const goOn = (request: Partial<GoOnRequest>) =>
    host.ask({ do: "go-on", ticks: 0, now: 0, files: [], ...request }) as Going;
  return { host, going: going as Going, goOn };
}

test("with a clock, the host counts the ticks that are due", () => {
  const { goOn } = started(false);
  assert.equal(goOn({ clock: 1000 }).ticks, 1);
  assert.equal(goOn({ clock: 1000 + BETWEEN_MS }).ticks, 2);
  assert.equal(goOn({ clock: 1000 + BETWEEN_MS }).ticks, 0);
  assert.equal(goOn({ clock: 1000 + 3 * BETWEEN_MS }).ticks, 4);
});

test("without a clock, it runs the ticks it is given", () => {
  const { goOn } = started(false);
  assert.equal(goOn({ ticks: 7 }).ticks, 7);
  assert.equal(goOn({ ticks: 1 }).ticks, 1);
});

test("no time passes for the scripts while the player is asked", () => {
  const { goOn } = started(false);
  let clock = 0;
  let going = goOn({ clock });
  while (!going.ask) going = goOn({ clock: (clock += BETWEEN_MS) });
  // A minute goes by before the answer comes.
  clock += 60_000;
  assert.equal(goOn({ clock }).ticks, 0);
  // Not the twelve thousand of that minute: it starts to count again.
  assert.equal(goOn({ clock, answer: "Ann" }).ticks, 1);
});

test("without events, an answer has its lines as before", () => {
  const { going, goOn } = started(false);
  assert.equal(going.events, undefined);
  const first = goOn({ clock: 0 });
  assert.equal(first.events, undefined);
  assert.deepEqual(first.lines, [{ kind: "out", text: "Hello,\tworld!" }]);
});

test("with events, what is shown comes as events, cleaned, and once", () => {
  const { going, goOn } = started(true);
  assert.deepEqual(going.events, []);
  const first = goOn({ clock: 0 });
  assert.deepEqual(first.lines, []);
  assert.deepEqual(first.events, [
    { is: "line", kind: "out", text: "Hello, world!" },
  ]);
  const shown = [];
  let clock = 0;
  let asked = first;
  while (!asked.ask) {
    asked = goOn({ clock: (clock += BETWEEN_MS) });
    shown.push(...asked.events!);
  }
  assert.ok(Math.abs(clock - 1000) <= BETWEEN_MS);
  assert.deepEqual(
    shown.map((event) => event.is),
    ["line", "line", "line", "line", "ask"],
  );
  // The question's lines were written, and the question has them too.
  assert.equal(
    JSON.stringify(shown.at(-1)),
    '{"is":"ask","prompt":"> ","lines":[{"text":"Who is there?"},{"text":"1. Ann"},{"text":"2. Bob"}],"choices":[{"text":"Ann","answer":"1"},{"text":"Bob","answer":"2"}]}',
  );
  // It is still asked, and not said again.
  assert.deepEqual(goOn({ clock: clock + 500 }).events, []);
  const answered = goOn({ clock: clock + 900, answer: "Ann" });
  assert.deepEqual(answered.events, [
    { is: "line", kind: "out", text: "Hi, Ann." },
  ]);
});

test("a line with a color has its parts, in the order the Go program writes them", () => {
  const { goOn } = started(
    true,
    'when I start\n  say "A red door.", "red"\nend\n',
  );
  const [line] = goOn({ clock: 0 }).events!;
  assert.equal(
    JSON.stringify(line),
    '{"is":"line","kind":"out","text":"A red door.","parts":[{"text":"A red door.","color":"red"}]}',
  );
});

test("a test is run by its ticks, whatever was played before", () => {
  const { host } = started(true);
  const request = requestFor(
    new Map([["main", 'when testing "one"\n  test if 1 == 1\nend\n']]),
    {},
  );
  const testing = host.ask({ ...request, do: "test" });
  assert.equal(testing.is, "going");
  const going = host.ask({
    do: "go-on",
    ticks: 50,
    clock: 0,
    now: 0,
    files: [],
  }) as Going;
  assert.equal(going.events, undefined);
  assert.ok(going.ticks > 1 || going.tested !== undefined);
});

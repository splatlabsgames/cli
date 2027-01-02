import assert from "node:assert/strict";
import { test } from "node:test";

import type { StudioEvent } from "../src/backend";

test("events go to the page they are for, in their order", async () => {
  const asked: string[] = [];
  let answer: (value: unknown) => void = () => {};
  const page = {
    studioCall: (name: string) => {
      asked.push(name);
      return new Promise((done) => {
        if (name === "boot") answer = done;
        else if (name === "events.got") done({ ok: true });
        else done({ ok: false, why: "No.", conflict: true });
      });
    },
  } as unknown as Window & typeof globalThis;
  globalThis.window = page;
  const { backend, Refused } = await import("../src/backend");

  const got: string[] = [];
  const line = (text: string): StudioEvent => ({
    is: "line",
    kind: "out",
    text,
  });
  const begun = backend.start(
    (start) => got.push(`start ${start.name}`),
    (events) =>
      events.forEach((event) =>
        got.push(event.is === "line" ? event.text : ""),
      ),
  );
  page.studioEvents!({ epoch: 1, events: [line("for an old page")] });
  page.studioEvents!({ epoch: 2, events: [line("second")] });
  answer({
    ok: true,
    value: { name: "Studio", epoch: 2, events: [line("first")] },
  });
  await begun;
  page.studioEvents!({ epoch: 2, events: [line("third")] });
  assert.deepEqual(got, ["start Studio", "first", "second", "third"]);
  assert.equal(asked.filter((name) => name === "events.got").length, 2);

  await assert.rejects(backend.write("a", "b"), (error) => {
    assert.ok(error instanceof Refused);
    assert.equal(error.message, "No.");
    assert.equal(error.conflict, true);
    return true;
  });
});

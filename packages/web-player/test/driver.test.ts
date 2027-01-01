/**
 * The driver, with a worker that is made up: it runs what the real one runs
 * (serve.ts), in here, on a clock that the test moves.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { mock, test } from "node:test";

import {
  openGame,
  type GameEvent,
  type Mode,
  type OpenGame,
  type Saved,
} from "@splatscript/game-core";

import { gameIn } from "../../game-core/test/support/game";
import { browserGame, MOST_QUIET_MS } from "../src/driver";
import {
  BEAT_MS,
  serveGame,
  type FromWorker,
  type ToWorker,
} from "../src/serve";

const SHARED = path.resolve(import.meta.dirname, "../../../tests/game");

/** The time on every made-up worker's clock. */
let clock = 0;

class MadeUp {
  static all: MadeUp[] = [];
  /** A worker that takes what it is told, and never says anything. */
  static isSilent = false;
  onmessage: ((event: { data: FromWorker }) => void) | null = null;
  onerror: ((event: object) => void) | null = null;
  isEnded = false;
  /** What it was told. */
  got: ToWorker[] = [];
  /** Everything it said, also after the page stopped hearing. */
  said: FromWorker[] = [];
  private run: (() => void) | undefined;
  private take: (message: ToWorker) => void;

  constructor(public address: string | URL) {
    MadeUp.all.push(this);
    this.take = serveGame(
      (message) => {
        this.said.push(message);
        // A message is a copy, as it is between a page and a worker.
        if (!this.isEnded) this.onmessage?.({ data: structuredClone(message) });
      },
      {
        now: () => clock,
        every: (_ms, run) => {
          this.run = run;
          return () => (this.run = undefined);
        },
      },
    );
  }
  postMessage(message: ToWorker) {
    this.got.push(message);
    if (!MadeUp.isSilent && !this.isEnded) this.take(structuredClone(message));
  }
  terminate() {
    this.isEnded = true;
  }
  tick() {
    if (!this.isEnded) this.run?.();
  }
}
Object.assign(globalThis, { Worker: MadeUp });

/** Lets time pass for the workers, ten milliseconds at a time. */
function pass(ms: number) {
  for (const until = clock + ms; clock < until;) {
    clock += 10;
    for (const worker of MadeUp.all) worker.tick();
  }
}

/** Starts a game, and keeps what it says. */
function started(game: OpenGame, saved?: Saved) {
  const events: GameEvent[] = [];
  const windows: { mode: Mode; pictures: string[]; before: number }[] = [];
  const kept: Saved[] = [];
  const playing = browserGame(game, {
    workerUrl: "made-up.js",
    seed: 1,
    ...(saved ? { saved } : {}),
    onEvents: (more) => events.push(...more),
    onWindow: (mode, pictures) =>
      windows.push({ mode, pictures, before: events.length }),
    onSaved: (saved) => kept.push(saved),
  });
  return { playing, events, windows, kept, worker: MadeUp.all.at(-1)! };
}

const linesOf = (events: GameEvent[]) =>
  events.flatMap((event) => (event.is === "line" ? [event.text] : []));

const gameOf = (files: Record<string, string>) => {
  const read = openGame(
    new Map(
      Object.entries(files).map(([name, text]) => [
        name,
        new TextEncoder().encode(text),
      ]),
    ),
    { name: "made-up", splat: "test" },
  );
  if ("problems" in read) throw new Error(read.problems.join("\n"));
  return read.game;
};

/** It says whether it was played before, and writes that it was. */
const COUNTS = gameOf({
  "game.splatscript": `when the game starts
  @seen = the json of "seen.json"
  if @seen == nothing
    say "First time."
    write the json of 1 to "seen.json"
  else
    say "Again: @seen"
    write the json of 2 to "seen.json"
  end
  exit
end
`,
});

test("a text game is played in the worker, and answered from the page", () => {
  const { playing, events, windows, worker } = started(
    gameIn(path.join(SHARED, "two-ask")),
  );
  assert.equal(worker.address, "made-up.js");
  assert.deepEqual(events[0], { is: "start", game: true, window: false });
  pass(100);
  assert.equal(events.at(-1)?.is, "ask");
  // While it asks, the worker says only that it is there.
  const asked = events.length;
  pass(3 * BEAT_MS);
  assert.equal(events.length, asked);
  assert.ok(worker.said.filter(({ is }) => is === "beat").length >= 3);

  playing.answer("one");
  pass(100);
  playing.answer("two");
  pass(100);
  assert.deepEqual(
    linesOf(events).filter((text) => /asks|heard/.test(text)),
    ["Ann asks", "Ann heard one", "Bob asks", "Bob heard two"],
  );
  assert.deepEqual(events.at(-1), { is: "end", code: 0, ended: true });
  assert.deepEqual(windows, []);
  // Over: the worker is ended, and a late answer goes nowhere.
  assert.equal(worker.isEnded, true);
  playing.answer("three");
  assert.equal(worker.got.length, 3);
});

test("what a game writes comes to the page, and the game again has it", () => {
  const { playing, events, kept } = started(COUNTS);
  pass(50);
  assert.deepEqual(linesOf(events), ["First time."]);
  assert.deepEqual(kept, [{ "seen.json": "1\n" }]);

  playing.again();
  const second = MadeUp.all.at(-1)!;
  assert.deepEqual(second.got[0]?.do === "start" && second.got[0].saved, {
    "seen.json": "1\n",
  });
  pass(50);
  assert.deepEqual(linesOf(events), ["First time.", "Again: 1"]);
  assert.deepEqual(kept.at(-1), { "seen.json": "2\n" });
});

test("a game starts with what the page kept of it", () => {
  const { events } = started(COUNTS, { "seen.json": "7\n" });
  pass(50);
  assert.deepEqual(linesOf(events), ["Again: 7"]);
});

test("a game with a window says how it is laid out before it starts", () => {
  const game = gameIn(path.join(SHARED, "level-two"));
  const { playing, events, windows, worker } = started(game);
  assert.equal(windows.length, 1);
  const [{ mode, pictures, before }] = windows as [(typeof windows)[0]];
  assert.equal(before, 0);
  assert.deepEqual([mode.columns, mode.rows, mode.tile], [4, 3, 16]);
  assert.deepEqual(pictures, [
    "addons/grass.addon/grass.png",
    "addons/hammer.addon/walk-down.png",
  ]);
  // The page has the pictures it was told of.
  assert.ok(pictures.every((name) => game.pictures.has(name)));
  assert.deepEqual(events[0], { is: "start", game: true, window: true });
  // The game's sounds and words weren't sent: only what plays it.
  const [first] = worker.got;
  assert.ok(first?.do === "start");
  assert.equal(first.game.texts.length, 0);
  assert.ok(game.texts.length > 0);

  pass(100);
  const frames = events.filter((event) => event.is === "frame");
  assert.ok(frames.length > 0);
  assert.ok(frames.at(-1)!.frame.level);
  // With a window the game goes on while it asks, and the player can stop.
  assert.ok(events.some((event) => event.is === "ask"));
  playing.stop();
  assert.deepEqual(events.at(-1), { is: "end", code: 0, stopped: true });
  assert.equal(worker.isEnded, true);
});

test("a game with an error says its problems, and is over", () => {
  const { events, worker } = started(
    gameOf({ "game.splatscript": 'when the game starts\n  say "Hi\nend\n' }),
  );
  assert.equal(events[0]?.is, "problem");
  assert.deepEqual(events.at(-1), { is: "end", code: 1 });
  assert.equal(worker.isEnded, true);
});

test("a game that is ended says nothing more", () => {
  const { playing, events, worker } = started(
    gameIn(path.join(SHARED, "two-ask")),
  );
  const said = events.length;
  playing.end();
  pass(200);
  assert.equal(worker.isEnded, true);
  assert.equal(events.length, said);
  playing.end();
});

test("a worker that says nothing for too long is ended", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  MadeUp.isSilent = true;
  t.after(() => (MadeUp.isSilent = false));
  const { events, worker } = started(COUNTS);
  t.mock.timers.tick(MOST_QUIET_MS);
  assert.deepEqual(events, []);
  assert.equal(worker.isEnded, false);
  t.mock.timers.tick(3000);
  assert.deepEqual(events, [
    { is: "error", message: "The game took too long." },
    { is: "end", code: 1 },
  ]);
  assert.equal(worker.isEnded, true);
  // It is said once.
  t.mock.timers.tick(MOST_QUIET_MS);
  assert.equal(events.length, 2);
});

test("a worker that is heard from is never ended for being slow", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  const { events, worker } = started(gameIn(path.join(SHARED, "two-ask")));
  for (let second = 0; second < 30; second += 1) {
    pass(1000);
    t.mock.timers.tick(1000);
  }
  assert.equal(worker.isEnded, false);
  assert.ok(!events.some((event) => event.is === "error"));
  mock.reset();
});

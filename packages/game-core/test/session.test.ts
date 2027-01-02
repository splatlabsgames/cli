/**
 * A game that is played from memory, by its events. The games in tests/ are
 * played this way too, and must say what they say when the Go program plays
 * them.
 */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { readGameFile, writeGameFile } from "../src/file";
import type { Frame, GameEvent, LineEvent, Over } from "../src/messages";
import { levelScenes } from "../src/scenes";
import {
  checkGame,
  createSession,
  TICKS_PER_SECOND,
  type Session,
} from "../src/session";
import { gameFilesIn, gameIn } from "./support/game";
import {
  readShared,
  SHARED,
  sharedTests,
  type Printed,
  type SharedTest,
} from "./support/shared";

const TICK_MS = 1000 / TICKS_PER_SECOND;
const bytes = (text: string) => new TextEncoder().encode(text);

/** A line's words as tests have them: "<red>Hello!</red>". */
const written = ({ text, parts }: LineEvent) =>
  parts
    ?.map(({ text, color }) => (color ? `<${color}>${text}</${color}>` : text))
    .join("") ?? text;

type Played = {
  events: GameEvent[];
  session: Session;
};

/** Plays a game a tick at a time, typing the answers as it asks. */
function play(
  session: Session,
  { seconds, answers = [] }: Pick<SharedTest, "seconds" | "answers">,
): Played {
  const events = session.start();
  let clock = 0;
  let answered = 0;
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
    const waits = session.waits();
    if (waits === "over") break;
    if (waits === "answer" && answered === answers.length) break;
    events.push(
      ...(waits === "answer"
        ? session.answer(answers[answered++]!, clock)
        : session.goOn(clock)),
    );
    clock += TICK_MS;
  }
  return { events, session };
}

const lines = (events: GameEvent[], kind: LineEvent["kind"]): Printed[] =>
  events.flatMap((event): Printed[] =>
    event.is === "clear" && kind === "out"
      ? [{ text: "(the screen is cleared)" }]
      : event.is === "line" && event.kind === kind
        ? [{ text: written(event) }]
        : [],
  );

const words = (printed: readonly Printed[] = []) =>
  printed.map(({ text }) => ({ text }));

function overOf(events: GameEvent[]): Over | undefined {
  const end = events.find((event) => event.is === "end");
  if (!end || end.is !== "end" || end.stopped) return undefined;
  return {
    code: end.code,
    ...(end.words === undefined ? {} : { words: end.words }),
    ...(end.ended ? { ended: true } : {}),
  };
}

const games = sharedTests().filter((name) => {
  const { wanted, scripts } = readShared(name);
  return (
    name.startsWith("game/") &&
    !scripts.has("main") &&
    // Those are run as `splat test` runs them, or need a terminal.
    !wanted.test &&
    !wanted.cursor
  );
});

test("there are games to play", () => assert.ok(games.length > 25));

for (const name of games) {
  const { wanted } = readShared(name);
  test(`${name}: ${wanted.about}`, () => {
    const game = gameIn(path.join(SHARED, name, wanted.folder ?? ""));
    // The other tests name a script without its ending, and the game's own
    // folder with no name: here every problem has its file's whole name.
    const named = (problem: string) =>
      problem
        .replace(/^:/, `${game.about.name}:`)
        .replace(/\.splatscript:/, ":");
    const problems = checkGame(game).map(
      ({ file, line = 0, severity, code }) =>
        `${file}:${line} ${severity} ${code}`,
    );
    assert.deepEqual(problems.map(named), (wanted.problems ?? []).map(named));
    const session = createSession(game, {
      seed: wanted.seed ?? 1,
      now: () => 0,
      ...(wanted.level === undefined ? {} : { level: wanted.level }),
      ...(wanted.debug === undefined ? {} : { debug: wanted.debug }),
      ...(wanted.disable === undefined ? {} : { disable: wanted.disable }),
    });
    const { events } = play(session, wanted);
    const refused = events[0]?.is !== "start";
    assert.equal(
      refused,
      (wanted.problems ?? []).some((problem) => problem.includes(" error ")),
    );
    assert.deepEqual(session.mode(), wanted.window);
    // A window is opened here, and none is in the other tests: its script
    // has rules for that, so what comes of it isn't the same.
    if (refused || wanted.window || wanted.happens || wanted.thinks) return;
    assert.deepEqual(lines(events, "out"), words(wanted.prints));
    assert.deepEqual(lines(events, "cry"), words(wanted.cries));
    assert.deepEqual(lines(events, "note"), words(wanted.notes));
    assert.deepEqual(overOf(events), wanted.over);
    assert.deepEqual(session.saved(), wanted.saved ?? {});
  });
}

const HALL = {
  "game.splatscript": "when the game starts\n  play the {hall}\nend\n",
  "levels/hall/level.splatscript":
    'when any {Heroes} enters\n  say "Hello."\nend\n',
  "levels/hall/cat.splatscript":
    'my color = "red"\nwhen the {Hero} talks to me\n  say "Purr."\nend\n',
};

function gameOf(files: Record<string, string>) {
  const read = readGameFile(
    writeGameFile(
      new Map(Object.entries(files).map(([name, text]) => [name, bytes(text)])),
      { name: "hall", splat: "test" },
    ),
  );
  if ("problems" in read) throw new Error(read.problems.join("\n"));
  return read.game;
}

/** Goes on until the game wants something that isn't time. */
function until(session: Session, from: number, typed?: string): GameEvent[] {
  const events =
    typed === undefined ? session.goOn(from) : session.answer(typed, from);
  for (
    let clock = from + TICK_MS;
    session.waits() === "clock";
    clock += TICK_MS
  ) {
    if (clock > from + 5000) throw new Error("it never asked");
    events.push(...session.goOn(clock));
  }
  return events;
}

test("a game starts, asks, is answered and is stopped, all as events", () => {
  const session = createSession(gameOf(HALL), { seed: 1, now: () => 0 });
  assert.equal(session.waits(), "clock");
  assert.deepEqual(session.goOn(0), []);
  assert.deepEqual(session.start(), [
    { is: "start", game: true, window: false },
  ]);
  assert.deepEqual(session.start(), []);
  assert.equal(session.mode(), undefined);

  const first = until(session, 0);
  assert.equal(session.waits(), "answer");
  const asked = first.at(-1);
  assert.deepEqual(asked, {
    is: "ask",
    prompt: "> ",
    lines: [
      {
        text: "1. Talk to the cat",
        parts: [{ text: "1. Talk to " }, { text: "the cat", color: "red" }],
      },
      { text: "q. Stop playing" },
    ],
    choices: [
      {
        text: "Talk to the cat",
        parts: [{ text: "Talk to " }, { text: "the cat", color: "red" }],
        answer: "1",
      },
      { text: "Stop playing", answer: "q" },
    ],
  });
  assert.deepEqual(
    first.filter((event) => event.is === "line").map((event) => event.text),
    ["Hello.", "", "1. Talk to the cat", "q. Stop playing"],
  );
  // While it asks, time does nothing, and the question isn't asked again.
  assert.deepEqual(session.goOn(60_000), []);

  const second = until(session, 60_000, "1");
  assert.ok(
    second.some((event) => event.is === "line" && event.text === "Purr."),
  );
  assert.equal(second.at(-1)?.is, "ask");

  assert.deepEqual(session.stop(), [{ is: "end", code: 0, stopped: true }]);
  assert.equal(session.waits(), "over");
  assert.deepEqual(session.goOn(70_000), []);
  assert.deepEqual(session.answer("1", 70_000), []);
  assert.deepEqual(session.stop(), []);
});

test("a wrong answer says why, and the player who stops ends the game", () => {
  const session = createSession(gameOf(HALL), { seed: 1, now: () => 0 });
  session.start();
  until(session, 0);
  const wrong = until(session, 10, "9").at(-1);
  assert.ok(wrong?.is === "ask" && wrong.wrong);
  const stopped = until(session, 20, "q");
  assert.deepEqual(stopped.at(-1), { is: "end", code: 0, stopped: true });
  assert.equal(session.waits(), "over");
});

test("a game with an error isn't played: its problems come, and the end", () => {
  const game = gameOf({ ...HALL, "levels/hall/cat.splatscript": 'say "Purr' });
  const events = createSession(game).start();
  assert.equal(events.at(-1)?.is, "end");
  assert.deepEqual(events.at(-1), { is: "end", code: 1 });
  const [problem] = events;
  assert.ok(problem?.is === "problem");
  assert.equal(problem.file, "levels/hall/cat.splatscript");
  assert.equal(problem.line, 1);
  assert.equal(problem.severity, "error");
  assert.deepEqual(checkGame(game), events.slice(0, -1));
});

test("what a game writes is kept, and is there for the next game", () => {
  const files = {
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
  };
  const game = gameOf(files);
  const first = createSession(game, { seed: 1, now: () => 0 });
  first.start();
  const said = until(first, 0);
  const problems = checkGame(game);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    said.filter((event) => event.is === "line").map((event) => event.text),
    ["First time."],
  );
  assert.equal(said.at(-1)?.is, "end");
  assert.deepEqual(first.saved(), { "seen.json": "1\n" });

  const second = createSession(game, {
    seed: 1,
    now: () => 0,
    saved: first.saved(),
  });
  second.start();
  const again = until(second, 0);
  assert.deepEqual(
    again.filter((event) => event.is === "line").map((event) => event.text),
    ["Again: 1"],
  );
  assert.deepEqual(second.saved(), { "seen.json": "2\n" });
  // What the first game kept wasn't changed by the second.
  assert.deepEqual(first.saved(), { "seen.json": "1\n" });
});

test("a game goes at the clock's pace, however often it is asked", () => {
  const files = {
    "game.splatscript": `when the game starts
  say "one"
  wait 1 second
  say "two"
  exit
end
`,
  };
  /** When "two" is said, with this long between two requests. */
  const saidAt = (between: number) => {
    const session = createSession(gameOf(files), { seed: 1, now: () => 0 });
    session.start();
    for (let clock = 0; clock < 3000; clock += between) {
      const events = session.goOn(clock);
      if (events.some((event) => event.is === "line" && event.text === "two"))
        return clock;
    }
    return undefined;
  };
  for (const between of [1, 5, 10, 16, 50]) {
    const at = saidAt(between);
    assert.ok(at !== undefined, `never said, ${between} ms apart`);
    assert.ok(
      Math.abs(at - 1000) <= between + TICK_MS,
      `${at} ms, ${between} apart`,
    );
  }
});

test("a game with a window tells its frames, and its pictures are ready", () => {
  const name = "game/level-drawn";
  const { wanted } = readShared(name);
  const game = gameIn(path.join(SHARED, name));
  const session = createSession(game, { seed: 1, now: () => 0 });
  assert.deepEqual(session.start()[0], {
    is: "start",
    game: true,
    window: true,
  });
  assert.deepEqual(session.mode(), wanted.window);
  assert.deepEqual(
    [...session.pictures().keys()].sort(),
    Object.keys(wanted.window!.pictures ?? {}).sort(),
  );
  for (const { data, kind } of session.pictures().values()) {
    assert.ok(data.length > 0);
    assert.equal(kind, "image/png");
  }
  const frames = until(session, 0).flatMap((event): Frame[] =>
    event.is === "frame" ? [event.frame] : [],
  );
  assert.ok(frames.length >= 2);
  assert.deepEqual(frames[1]!.level, wanted.frames![1]!.level);
  assert.deepEqual(frames[1]!.things, wanted.frames![1]!.things);
  // The window's rule for being closed runs before the end.
  assert.deepEqual(session.stop().at(-1), {
    is: "end",
    code: 0,
    stopped: true,
  });
});

test("each level's first picture is known without playing the game", () => {
  const name = "game/level-drawn";
  const { wanted } = readShared(name);
  const { files, folders } = gameFilesIn(path.join(SHARED, name));
  const read = readGameFile(
    writeGameFile(files, { name: "drawn", splat: "test" }, folders),
  );
  assert.ok("game" in read);
  const { mode, levels } = levelScenes(read.game.folder);
  assert.deepEqual(mode, wanted.window);
  assert.deepEqual(
    levels.map(({ id, folder }) => ({ id, folder })),
    [{ id: "yard", folder: "levels/yard" }],
  );
  assert.deepEqual(levels[0]!.frame.level, wanted.frames![1]!.level);
  // A game with no window has no pictures of its levels.
  assert.deepEqual(levelScenes(gameOf(HALL).folder), { levels: [] });
});

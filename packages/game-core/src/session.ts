/**
 * Plays a game that is in memory, for a driver that isn't the Go program: a
 * page, or a test. It is the loop of internal/run/run.go. The driver has the
 * clock and the player: it calls `goOn` as time passes, and `answer` with
 * what the player types, and shows the events that come back.
 */
import { endTold, noteShown, problemTold } from "./events";
import { drawnPictures, type Drawing, type OpenGame } from "./file";
import { SCRIPT_ENDING } from "./files";
import { createHost } from "./host";
import type {
  FileAnswer,
  GameEvent,
  Going,
  GoOnRequest,
  Mode,
  Over,
  Problem,
  ProblemEvent,
  Response,
  StartRequest,
} from "./messages";
import { answerFiles, type Saved } from "./saved";

/** How fast a game goes: ten times what a game with moving pictures has. */
export const TICKS_PER_SECOND = 200;
/**
 * How long a window's rule for being closed is stayed for, by the clock on
 * the wall. The rule has more of the game's time than this.
 */
const MOST_CLOSING_MS = 3000;
/** How many times a game can ask for files in one go. */
const MOST_ROUNDS = 100;

export type SessionOptions = {
  /** Picks the game's chances: the same number, the same game. Absent: any. */
  seed?: number;
  /** What the game wrote before, to start with. It isn't changed. */
  saved?: Saved;
  /** Show what the scripts log, and the remarks about their steps. */
  debug?: boolean;
  /** The level to begin at, by its ID. */
  level?: string;
  /** The features to turn off. */
  disable?: readonly string[];
  /** The time on the player's clock, as if it were UTC. Absent: the computer's. */
  now?: () => number;
};

export type Session = {
  /**
   * Reads the game and gets it ready. The first event is `start`, or the
   * game can't be played: then the problems come, and `end`.
   */
  start(): GameEvent[];
  /** How the game's window is laid out, once it has started. Undefined: it has none. */
  mode(): Mode | undefined;
  /** The pictures its window shows, once it has started. */
  pictures(): ReadonlyMap<string, Drawing>;
  /**
   * Gives the game the time that has passed. `clock` is in milliseconds, on
   * a clock that only goes forward. While the player is asked something,
   * only a game with a window needs this: that time is its window's.
   */
  goOn(clock: number): GameEvent[];
  /** Gives the game what the player typed, when it asked. */
  answer(text: string, clock: number): GameEvent[];
  /** The player stops: the window's rule for being closed runs, then `end`. */
  stop(): GameEvent[];
  /** What it needs next: time, an answer, or nothing more. */
  waits(): "clock" | "answer" | "over";
  /** What the game has written so far. */
  saved(): Saved;
};

/** The file a problem is in, as the game's own paths have it. */
const fileOf = ({ path, script }: Problem, game: OpenGame) =>
  path === undefined ? `${script}${SCRIPT_ENDING}` : path || game.about.name;

const requestFor = (
  game: OpenGame,
  { seed, debug, level, disable = [] }: SessionOptions,
): Omit<StartRequest, "do"> => ({
  folder: game.folder,
  libraries: {},
  disable,
  seed: seed ?? Math.floor(Math.random() * 0x7fff_ffff),
  ticksPerSecond: TICKS_PER_SECOND,
  ...(debug ? { debug } : {}),
  ...(level === undefined ? {} : { level }),
});

/**
 * What is wrong with a game, as `splat check --json` says it. A file that a
 * script reads is only a problem when the game has none by that name.
 */
export function checkGame(game: OpenGame): ProblemEvent[] {
  const checked = createHost().ask({ ...requestFor(game, {}), do: "check" });
  if (checked.is !== "checked")
    throw new Error(checked.is === "failed" ? checked.why : checked.is);
  return checked.problems
    .filter(({ file }) => file === undefined || !game.files.has(file))
    .map((problem) => problemTold(fileOf(problem, game), problem));
}

export function createSession(
  game: OpenGame,
  options: SessionOptions = {},
): Session {
  const host = createHost();
  const saved: Saved = { ...options.saved };
  const now =
    options.now ?? (() => Date.now() - new Date().getTimezoneOffset() * 60_000);
  let state: "new" | "clock" | "answer" | "over" = "new";
  let mode: Mode | undefined;
  let pictures: ReadonlyMap<string, Drawing> = new Map();
  /** What came of the files the game last asked for, not told yet. */
  let files: FileAnswer[] = [];
  /** The window's script was told that it is on the screen. */
  let opened = false;

  const failed = (answer: Response): GameEvent[] => {
    state = "over";
    return [
      {
        is: "error",
        message:
          answer.is === "failed" ? answer.why : "The game can't be played.",
      },
      endTold(1, undefined, false),
    ];
  };

  const ask = (request: Omit<GoOnRequest, "do" | "now" | "files">) => {
    const answer = host.ask({ ...request, do: "go-on", now: now(), files });
    if (answer.is === "going")
      files = answerFiles(answer.files ?? [], game.files, saved);
    return answer;
  };

  /**
   * The window is closed: its script has its rule for that, before anything
   * else is said. Nothing is asked any more.
   */
  function closing(): GameEvent[] {
    const events: GameEvent[] = [];
    if (!opened) return events;
    for (const until = Date.now() + MOST_CLOSING_MS; Date.now() < until;) {
      const answer = ask({ ticks: TICKS_PER_SECOND, closing: true });
      if (answer.is !== "going") break;
      events.push(...(answer.events ?? []));
      if (answer.closed) break;
    }
    return events;
  }

  function ended(over: Over | undefined, stopped: boolean): GameEvent[] {
    const events = closing();
    state = "over";
    // A terminal has no codes under 0, so a page has none either.
    return [...events, endTold(over ? over.code & 0xff : 0, over, stopped)];
  }

  function shown(going: Going): GameEvent[] {
    return [
      ...(going.events ?? []),
      ...(going.frame ? [{ is: "frame" as const, frame: going.frame }] : []),
    ];
  }

  function goOn(clock: number, typed?: string): GameEvent[] {
    if (state === "new" || state === "over") return [];
    const events: GameEvent[] = [];
    let answer = typed;
    for (let round = 0; round < MOST_ROUNDS; round += 1) {
      const going = ask({
        ticks: 0,
        clock,
        ...(answer === undefined ? {} : { answer }),
        ...(mode && !opened ? { opened: true } : {}),
      });
      answer = undefined;
      if (going.is !== "going") return [...events, ...failed(going)];
      if (mode) opened = true;
      events.push(...shown(going));
      if (going.over || going.stop)
        return [...events, ...ended(going.over, going.over === undefined)];
      state = going.ask ? "answer" : "clock";
      // What it asked for is there already: it doesn't wait for the clock.
      if (!files.length) break;
    }
    return events;
  }

  return {
    start() {
      if (state !== "new") return [];
      let answer: Response = { is: "failed", why: "" };
      const libraries: Record<string, string | null> = {};
      // A game's libraries are in it. One that it names and doesn't have
      // isn't there.
      for (let round = 0; round < MOST_ROUNDS; round += 1) {
        answer = host.ask({
          ...requestFor(game, options),
          do: "start",
          libraries,
          events: true,
        });
        if (answer.is !== "need") break;
        for (const name of answer.libraries) libraries[name] = null;
      }
      if (answer.is === "refused") {
        state = "over";
        return [
          ...answer.problems.map((problem) =>
            problemTold(fileOf(problem, game), problem),
          ),
          endTold(1, undefined, false),
        ];
      }
      if (answer.is !== "going") return failed(answer);
      state = "clock";
      mode = answer.window;
      const drawn = mode && drawnPictures(game, mode);
      pictures = drawn?.pictures ?? pictures;
      return [
        { is: "start", game: true, window: mode !== undefined },
        ...(drawn?.wrong ?? []).map(noteShown),
      ];
    },
    mode: () => mode,
    pictures: () => pictures,
    goOn: (clock) => goOn(clock),
    answer: (text, clock) => (state === "answer" ? goOn(clock, text) : []),
    stop() {
      if (state === "new" || state === "over") return [];
      return ended(undefined, true);
    },
    waits: () => (state === "new" ? "clock" : state),
    saved: () => ({ ...saved }),
  };
}

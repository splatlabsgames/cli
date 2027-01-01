/**
 * Plays a game on a page: starts the worker that runs it, and gives the page
 * what the game says. The scripts of a game aren't JavaScript, and their
 * language has no words for a page or a network. So the worker is there to
 * keep the page quick, and to be ended when a game goes on for ever. It is
 * not what keeps a game in.
 */
import type { GameEvent, Mode, OpenGame, Saved } from "@splatscript/game-core";

import type { FromWorker, ToWorker } from "./serve";
import { WORKER_TEXT } from "./worker-text";

/** How long a worker can say nothing for, before its game is ended. */
export const MOST_QUIET_MS = 10_000;
/** How often that is looked at. */
const LOOK_MS = 1000;

export type BrowserGameOptions = {
  /**
   * What the game says, in order: the events of `splat run --json`, and
   * `frame` for a game with a window. A game's last event is `end`.
   */
  onEvents(events: GameEvent[]): void;
  /**
   * The game has a window. It comes before the game's `start` event, with
   * how the window is laid out and the files of the pictures it may show,
   * which are in the game's `pictures`.
   */
  onWindow?(mode: Mode, pictures: string[]): void;
  /** The game wrote something: all it has written so far. */
  onSaved?(saved: Saved): void;
  /** What the game wrote before, to start with. */
  saved?: Saved;
  /** Picks the game's chances: the same number, the same game. Absent: any. */
  seed?: number;
  /**
   * Where the worker's file is (`@splatscript/web-player/worker.js`), for a
   * site whose policy doesn't let a worker start from a `blob:` address.
   * Absent: the package's own copy is started from one.
   */
  workerUrl?: string | URL;
};

export type BrowserGame = {
  /** Gives the game what the player typed. It counts only while it asks. */
  answer(text: string): void;
  /** The player stops. The game ends as its scripts have it, and says `end`. */
  stop(): void;
  /** Starts the game again, with what it has written so far. */
  again(): void;
  /** Ends it at once, and nothing more is said. Call it when the page is done with the game. */
  end(): void;
};

/** What is said when a game's worker can't go on. */
const ended = (message: string): GameEvent[] => [
  { is: "error", message },
  { is: "end", code: 1 },
];

/** Starts a game that was read with `readGameFile` or `openGame`. */
export function browserGame(
  game: OpenGame,
  options: BrowserGameOptions,
): BrowserGame {
  let saved: Saved = { ...options.saved };
  let worker: Worker | undefined;
  let stopLooking = () => {};

  const send = (message: ToWorker) => worker?.postMessage(message);

  /** Ends the worker. Nothing it said that hasn't come yet is heard. */
  function close() {
    stopLooking();
    if (!worker) return;
    worker.onmessage = worker.onerror = null;
    worker.terminate();
    worker = undefined;
  }

  function begin() {
    let address = options.workerUrl;
    let made: string | undefined;
    if (address === undefined) {
      if (WORKER_TEXT === undefined)
        throw new Error(
          "The web player has no worker in it. Build the package, or give workerUrl.",
        );
      made = URL.createObjectURL(
        new Blob([WORKER_TEXT], { type: "text/javascript" }),
      );
      address = made;
    }
    const mine = new Worker(address);
    // The worker has read its file by the time it says anything.
    const forget = () => {
      if (made !== undefined) URL.revokeObjectURL(made);
      made = undefined;
    };
    worker = mine;

    let heard = Date.now();
    let wasQuiet = false;
    const look = setInterval(() => {
      if (worker !== mine) return;
      const isQuiet = Date.now() - heard > MOST_QUIET_MS;
      // Twice in a row: a page that was asleep looks before it hears what
      // its worker said meanwhile.
      if (isQuiet && wasQuiet) {
        close();
        options.onEvents(ended("The game took too long."));
      }
      wasQuiet = isQuiet;
    }, LOOK_MS);
    stopLooking = () => {
      clearInterval(look);
      forget();
      stopLooking = () => {};
    };

    mine.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      heard = Date.now();
      forget();
      if (data.is === "window") options.onWindow?.(data.mode, data.pictures);
      if (data.is !== "events") return;
      if (data.saved) {
        saved = data.saved;
        options.onSaved?.({ ...saved });
      }
      const isOver = data.events.some((event) => event.is === "end");
      // Over: the worker has nothing more to do.
      if (isOver) close();
      if (data.events.length) options.onEvents(data.events);
    };
    mine.onerror = (event) => {
      event.preventDefault?.();
      close();
      options.onEvents(ended("The game can't be played."));
    };
    // The game's sounds and words are for whoever checks a game, not for
    // playing it: they stay here.
    send({
      do: "start",
      game: { ...game, sounds: new Map(), texts: [] },
      saved,
      ...(options.seed === undefined ? {} : { seed: options.seed }),
    });
  }

  begin();
  return {
    answer: (text) => send({ do: "answer", text }),
    stop: () => send({ do: "stop" }),
    again() {
      close();
      begin();
    },
    end: close,
  };
}

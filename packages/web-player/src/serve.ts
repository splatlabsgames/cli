/**
 * What the worker does: plays one game with a session of the core's, and
 * tells the page what to show. It is apart from worker.ts so that it can be
 * run with no worker, by a test.
 */
import {
  BETWEEN_MS,
  createSession,
  type GameEvent,
  type Mode,
  type OpenGame,
  type Saved,
  type Session,
} from "@splatscript/game-core";

/** What the page tells the worker. `start` comes first, and once. */
export type ToWorker =
  | {
      do: "start";
      game: OpenGame;
      /** What the game wrote before. */
      saved: Saved;
      /** Picks the game's chances. Absent: any. */
      seed?: number;
    }
  | { do: "answer"; text: string }
  /** The player stops: the game ends as it does when its window is closed. */
  | { do: "stop" };

/** What the worker tells the page. */
export type FromWorker =
  /** The game has a window: how it is laid out, and the pictures it may show. */
  | { is: "window"; mode: Mode; pictures: string[] }
  /** What happened, and all the game has written if that changed. */
  | { is: "events"; events: GameEvent[]; saved?: Saved }
  /** It is still there. One comes at least once a second while a game runs. */
  | { is: "beat" };

/** How long the worker says nothing for, at most, while a game runs. */
export const BEAT_MS = 1000;

/** The time and the timer, which a test has its own of. */
export type Ticker = {
  /** Milliseconds, on a clock that only goes forward. */
  now(): number;
  /** Runs it again and again, and gives what stops that. */
  every(ms: number, run: () => void): () => void;
};

const TICKER: Ticker = {
  now: () => performance.now(),
  every(ms, run) {
    const timer = setInterval(run, ms);
    return () => clearInterval(timer);
  },
};

const isSame = (one: Saved, other: Saved) => {
  const names = Object.keys(one);
  return (
    names.length === Object.keys(other).length &&
    names.every((name) => one[name] === other[name])
  );
};

/**
 * Gives what takes the page's messages. `post` sends one to the page.
 * Nothing is fetched and nothing is kept in here: the game's files come with
 * `start`, and what it writes goes back with its events.
 */
export function serveGame(
  post: (message: FromWorker) => void,
  ticker: Ticker = TICKER,
): (message: ToWorker) => void {
  let session: Session | undefined;
  let hasWindow = false;
  let saved: Saved = {};
  let said = 0;
  let stopTicking = () => {};

  const tell = (events: GameEvent[]) => {
    const now = session!.saved();
    const changed = !isSame(saved, now);
    if (changed) saved = now;
    if (events.length || changed) {
      post({ is: "events", events, ...(changed ? { saved: now } : {}) });
      said = ticker.now();
    }
    if (session!.waits() === "over") stopTicking();
  };

  const tick = () => {
    const waits = session!.waits();
    // While the player is asked something, no time passes for a text game.
    // A window is still there to look at, so its game goes on.
    if (waits === "clock" || (waits === "answer" && hasWindow))
      tell(session!.goOn(ticker.now()));
    if (session!.waits() !== "over" && ticker.now() - said >= BEAT_MS) {
      post({ is: "beat" });
      said = ticker.now();
    }
  };

  return (message) => {
    if (message.do === "start") {
      if (session) return;
      saved = message.saved;
      session = createSession(message.game, {
        saved,
        ...(message.seed === undefined ? {} : { seed: message.seed }),
      });
      const events = session.start();
      const mode = session.mode();
      hasWindow = mode !== undefined;
      if (mode)
        post({ is: "window", mode, pictures: [...session.pictures().keys()] });
      stopTicking = ticker.every(BETWEEN_MS, tick);
      tell(events);
      return;
    }
    if (!session || session.waits() === "over") return;
    if (message.do === "answer")
      tell(session.answer(message.text, ticker.now()));
    else if (message.do === "stop") tell(session.stop());
  };
}

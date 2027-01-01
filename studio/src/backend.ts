/**
 * The only way to Go, and the only file that knows of it: what the pages can
 * ask for (internal/studio/calls.go), and the events that come by themselves
 * (internal/studio/stage.go). Go checks all it is asked.
 */

declare global {
  interface Window {
    studioCall?: (name: string, payload: unknown) => Promise<Reply>;
    studioEvents?: (batch: Batch) => void;
  }
}

type Reply = {
  ok: boolean;
  value?: unknown;
  /** A sentence for the kid. */
  why?: string;
  conflict?: boolean;
};

type Batch = { epoch: number; events: StudioEvent[] };

export type Kind = "folder" | "script" | "text" | "picture";
export type Entry = { path: string; kind: Kind };

export type Settings = {
  view: "game" | "file";
  filesShut: boolean;
  /** The Terminal's part of the room, of 1. */
  terminalShare: number;
};

/** What was open in a game, and what was typed and not saved. */
export type Recovery = {
  tabs: string[] | null;
  open: string;
  unsaved: Record<string, string> | null;
  versions: Record<string, string> | null;
};

export type Game = {
  name: string;
  entries: Entry[];
  /** There are too many to list them all. */
  more: boolean;
  recovery?: Recovery;
};

export type Listed = { name: string; hasWindow: boolean; changed: string };

export type Boot = {
  name: string;
  version: string;
  /** Go's name for it: "linux", "windows" or "darwin". */
  system: string;
  gamesFolder: string;
  settings: Settings;
  /** Why there can't be any games. */
  problem?: string;
  game?: Game;
};

export type PlayBoot = { mode: "text" | "answer"; title: string };

/** The name of a piece of software, and the text of its license. */
export type License = { name: string; text: string };

/** Studio's own license, and those of the software that is inside it. */
export type Licenses = { own: string; others: License[] };

/** What `splat run --json` and `splat test --json` write, and a few more. */
export type Text = {
  text: string;
  parts?: { text: string; color?: string }[];
};
export type StudioEvent =
  | {
      is: "run";
      what: "run" | "test" | "format";
      state: "going" | "asking" | "over";
      /** The game has a window of its own. */
      windowed: boolean;
      /** Only when it starts. */
      title?: string;
      path?: string;
      /** Only when it is over. */
      code?: number;
      stopped?: boolean;
    }
  | { is: "start"; game: boolean; window: boolean }
  | ({ is: "line"; kind: "out" | "note" | "cry" } & Text)
  | { is: "clear" }
  | ({ is: "ask" } & Ask)
  | { is: "answer"; text: string }
  | ({ is: "problem" } & Problem)
  | { is: "error"; message: string }
  | ({ is: "tested" } & Tested)
  | ({ is: "end" } & End)
  | { is: "left-out"; count: number };

export type Ask = { prompt: string; lines: Text[]; wrong?: string };

export type Problem = {
  /** With no file it is the game's folder. */
  file: string;
  line?: number;
  column?: number;
  severity: string;
  message: string;
  suggestion?: string;
};

export type Went = "passed" | "failed" | "unchecked" | "skipped";

/** A line that a test checked. There is no place for one in a library. */
export type Check = { text: string; went: Went; file?: string; line?: number };

/** One script that was tested. */
export type Tested = {
  file: string;
  tests: {
    name: string;
    /** A family's test is in another file than the script. */
    file: string;
    line: number;
    around?: boolean;
    passed: boolean;
    why?: string;
    checks: Check[];
  }[];
  /** Checks outside of any test. */
  skipped: Check[];
};

export type End = {
  code: number;
  words?: string;
  ended?: boolean;
  stopped?: boolean;
  /** The rest is a test's. */
  passed?: number;
  failed?: number;
  around?: number;
  notTested?: string[];
};

/** Something that Go wouldn't or couldn't do. Its message is for the kid. */
export class Refused extends Error {
  readonly conflict: boolean;
  constructor({ why, conflict }: Pick<Reply, "why" | "conflict">) {
    super(why ?? "That didn't work.");
    this.conflict = conflict === true;
  }
}

async function call<T = void>(name: string, payload?: unknown): Promise<T> {
  const reply = await window.studioCall!(name, payload ?? null);
  if (!reply.ok) throw new Refused(reply);
  return reply.value as T;
}

/** Runs something once the page is drawn. One that is out of sight isn't. */
function drawn(then: () => void) {
  if (typeof requestAnimationFrame === "undefined") return then();
  let isDone = false;
  const once = () => {
    if (!isDone) then();
    isDone = true;
  };
  requestAnimationFrame(() => setTimeout(once));
  setTimeout(once, 300);
}

/**
 * Asks for what a page begins with, and then hands on what comes. What
 * happened before the page was there comes first. A page that is loaded again
 * asks again, and what is still on its way to the old one isn't for it.
 */
async function begin<T extends object>(
  name: "boot" | "play.boot",
  onStart: (start: T) => void,
  onEvents: (events: StudioEvent[]) => void,
) {
  let epoch: number | null = null;
  const early: Batch[] = [];
  const take = (batch: Batch) => {
    if (batch.epoch !== epoch) return;
    onEvents(batch.events);
    // Only when they are on the screen, so Go sends no faster than they show.
    drawn(() => void call("events.got"));
  };
  window.studioEvents = (batch) => {
    if (epoch === null) early.push(batch);
    else take(batch);
  };
  const start = await call<T & Batch>(name);
  epoch = start.epoch;
  onStart(start);
  if (start.events.length) onEvents(start.events);
  early.forEach(take);
}

/**
 * The address of a picture of the open game, for the page to show. Go gives
 * only what is a picture and is in the game (internal/studio/page.go).
 */
export const pictureAt = (path: string) =>
  `app://studio/game/${path.split("/").map(encodeURIComponent).join("/")}`;

/** Calls of one kind, one after another: Go may take two at once. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(does: () => Promise<T>): Promise<T> {
  const next = last.then(does, does);
  last = next.catch(() => {});
  return next;
}

export const backend = {
  start: (
    onStart: (start: Boot) => void,
    onEvents: (events: StudioEvent[]) => void,
  ) => begin("boot", onStart, onEvents),
  games: () => call<Listed[]>("games.list"),
  newGame: (name: string) => inTurn(() => call<Game>("games.new", { name })),
  openGame: (name: string) => inTurn(() => call<Game>("games.open", { name })),
  /** Asks for a folder. With null, none was picked. */
  addGame: () =>
    inTurn(async () => {
      const got = await call<Game | { cancelled: true }>("games.add");
      return "cancelled" in got ? null : got;
    }),
  list: () => call<{ entries: Entry[]; more: boolean }>("files.list"),
  read: (path: string) =>
    call<{ text: string; version: string }>("files.read", { path }),
  /** Without a version it writes over whatever is there. */
  write: (path: string, text: string, version?: string) =>
    inTurn(() =>
      call<{ version: string }>("files.write", { path, text, version }),
    ),
  create: (path: string, text: string) =>
    inTurn(() => call<{ version: string }>("files.create", { path, text })),
  mkdir: (path: string) => inTurn(() => call("files.mkdir", { path })),
  rename: (from: string, to: string) =>
    inTurn(() => call("files.rename", { from, to })),
  remove: (path: string) => inTurn(() => call("files.delete", { path })),
  keep: (game: string, recovery: Recovery) =>
    inTurn(() => call("session.keep", { game, ...recovery })),
  set: (settings: Partial<Settings>) =>
    inTurn(() => call("settings.set", settings)),
  run: () => call("run.start"),
  /** Tests one script, or the whole game. */
  test: (path?: string) => call("test.start", { path }),
  /** Formats every script of the game, as they are on the disk. */
  format: () => call("format.start"),
  stop: () => call("run.stop"),
  showAnswer: () => call("run.showAnswer"),
  licenses: () => call<Licenses>("about.licenses"),
};

/** The same for the window that a game is played or answered in. */
export const playBackend = {
  start: (
    onStart: (start: PlayBoot) => void,
    onEvents: (events: StudioEvent[]) => void,
  ) => begin("play.boot", onStart, onEvents),
  answer: (text: string) => call("play.answer", { text }),
  again: () => call("play.again"),
};

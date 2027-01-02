/**
 * The only way to Go, and the only file that knows of it: what the pages can
 * ask for (apps/studio/backend/calls.go), and the events that come by themselves
 * (apps/studio/backend/stage.go). Go checks all it is asked.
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

export type Kind = "folder" | "script" | "text" | "picture" | "addon";
export type Entry = { path: string; kind: Kind };

export type Settings = {
  view: "game" | "file";
  filesShut: boolean;
  /** The Terminal's part of the room, of 1. */
  terminalShare: number;
  /** The Build panel's part of the room it has with the Terminal, of 1. */
  buildShare: number;
  /** How wide the boxes beside a map or a window's picture are, in dots. */
  sideWidth: number;
  /** How wide the list of files is, in dots. */
  filesWidth: number;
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

/**
 * An addon or a picture whose name is taken in the folder it goes in. Go keeps
 * it until it is settled.
 */
export type Taken = {
  kind: "addon" | "picture";
  /** What it is called, for people. */
  name: string;
  /** The name of the file that is there. */
  taken: string;
  /** The name that the new one could have beside it. */
  free: string;
};
export type Settle = "replace" | "both" | "cancel";

/**
 * What became of a file that was imported. With `cancelled`, nothing. `file`
 * is where it is now, and `name` what it is called, for people.
 */
export type Imported =
  | { cancelled: true }
  | Taken
  | {
      kind: "addon" | "picture";
      name: string;
      file: string;
      warnings?: string[];
    };

/** Where something of the game was exported to. */
export type Exported =
  | { cancelled: true }
  | {
      /** What the file is called there. */
      name: string;
      /** The name of the folder that it is in. */
      folder: string;
    };

/**
 * What became of a game that was to be one file. With problems, the game has
 * an error, and no file was made.
 */
export type ExportedGame =
  | { cancelled: true }
  | { problems: Problem[] }
  | {
      name: string;
      folder: string;
      /** A sentence that names what isn't in it, as a game can't use it. */
      leftOut?: string;
    };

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

/**
 * What is wrong with the open game. The files are their paths in the game.
 * With an error, it can't be checked at all.
 */
export type Checked = { problems: Problem[]; error?: string };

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
 * only what is a picture and is in the game (apps/studio/backend/page.go).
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

/** The most that Go takes (shared/files/addon.go). */
const MOST_IMPORT = 33_500_000;

/** A file's bytes, as base64. */
const bytesOf = (file: File) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => {
      const address = reader.result as string;
      done(address.slice(address.indexOf(",") + 1));
    };
    reader.onerror = () => fail(new Error(`${file.name} can't be read.`));
    reader.readAsDataURL(file);
  });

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
  /**
   * Asks for the file of an addon or a picture, and imports it. Go finds out
   * which it is. (Not in turn: what is typed is still kept while the person
   * looks for it.)
   */
  chooseImport: () => call<Imported>("import.choose"),
  /**
   * Asks where an addon or a picture of the game is to go, and writes it there.
   * The folder of an addon is packed into one file. (Not in turn either.)
   */
  exportFile: (path: string) => call<Exported>("export.choose", { path }),
  /**
   * Makes one file of the game as it is on the disk, for a site that plays it
   * online, and asks where it is to go. (Not in turn either.)
   */
  exportGame: (name: string) => call<ExportedGame>("export.game", { name }),
  /** Imports a file that was dropped on a folder: "" is the game's own. */
  dropImport: async (game: string, folder: string, file: File) => {
    const { name, size } = file;
    // Before it is read: it may be anything, and of any size.
    if (size > MOST_IMPORT) throw new Error("That file is too big.");
    const data = await bytesOf(file);
    return inTurn(() =>
      call<Imported>("import.drop", { game, folder, name, data }),
    );
  },
  /**
   * The names of the files that were just dropped. On Linux the web view keeps
   * the files from the page, but Go knows them.
   */
  dropped: () => inTurn(() => call<string[]>("import.dropped")),
  /** Imports one of those, by its place in the list. */
  takeImport: (game: string, folder: string, at: number) =>
    inTurn(() => call<Imported>("import.take", { game, folder, at })),
  settleImport: (how: Settle) =>
    inTurn(() => call<Imported>("import.settle", { how })),
  list: () => call<{ entries: Entry[]; more: boolean }>("files.list"),
  /**
   * A file's words. An addon's are its addon.json, and a file in one has a path
   * as if the addon were a folder. Neither can be written.
   */
  read: (path: string) =>
    call<{ text: string; version: string }>("files.read", { path }),
  /** A sound of one of the game's addons, as an address that holds it. */
  sound: async (path: string) => {
    const { kind, data } = await call<{ kind: string; data: string }>(
      "files.sound",
      { path },
    );
    return `data:${kind};base64,${data}`;
  },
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
  /**
   * Finds what is wrong with the game, with what isn't saved in place of what
   * is on the disk. It runs nothing. (Not in turn: files are still saved while
   * it goes on.)
   */
  check: (game: string, unsaved: Readonly<Record<string, string>>) =>
    call<Checked>("check.game", { game, unsaved }),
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

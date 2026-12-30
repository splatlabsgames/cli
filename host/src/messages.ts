/**
 * What the Go program and this one say to each other. Each call is one
 * message in and one out, as JSON. This side never calls the other: what it
 * needs, it asks for in its answer. internal/engine/messages.go has the
 * same types.
 */

/** One script, by the name `import` would use: "treasure", "lib/treasure". */
export type ScriptFile = { name: string; source: string };

/** A game's folder: names go from there, with "/" between folders. */
export type Folder = {
  scripts: readonly ScriptFile[];
  /** Every folder in it, as a level may have no scripts. */
  folders: readonly string[];
};

export type StartRequest = {
  do: "check" | "start";
  /** The script to run by itself. Its name is its file's, for the problems. */
  script?: ScriptFile;
  /** Or the game to play. It needs no `libraries`: they are in it. */
  folder?: Folder;
  /** The libraries found so far (Need), or null for one that isn't there. */
  libraries: Readonly<Record<string, string | null>>;
  /** The features to turn off. */
  disable: readonly string[];
  /** Picks the script's chances: the same number, the same game. */
  seed: number;
  /** Ticks in a second. */
  ticksPerSecond: number;
  /** In a game, show what scripts log, and the remarks about their steps. */
  debug?: boolean;
  /** The level to begin at, by its ID, whatever the game's script plays. */
  level?: string;
  /** Go on with this game (Kept), if it still can be. */
  kept?: string;
};

export type GoOnRequest = {
  do: "go-on";
  /** How many ticks have come since the last call. */
  ticks: number;
  /** The time on the player's clock, as if it were UTC, in milliseconds. */
  now: number;
  /** What came of the files asked for in the last answer. */
  files: readonly FileAnswer[];
  /** What the player typed, when the last answer had an `ask`. */
  answer?: string;
  /**
   * Where the terminal's cursor is, when it was looked at since the last
   * call. Never sent when what is shown doesn't go to a terminal.
   */
  cursor?: Cursor;
};

/**
 * The cursor's column and row, from 1 at the top left, and how many of each
 * the terminal has.
 */
export type Cursor = {
  column: number;
  row: number;
  columns: number;
  rows: number;
};

/** Asks for all of the game as it is now, to go on with another day. */
export type KeepRequest = { do: "keep" };

/** A file the script waits for: to read, or to write `text` to. */
export type FileAsk = { token: string; name: string; text?: string };
/**
 * What came of one. Its text is null when there is no such file, and when
 * it was written. `problem`: why it couldn't be done.
 */
export type FileAnswer = {
  token: string;
  text: string | null;
  problem?: string;
};

/**
 * Asks for a script's file laid out the standard way. It is read as nobody's,
 * and needs none of the other scripts: only its lines move.
 */
export type FormatRequest = { do: "format"; source: string };

export type Request = StartRequest | GoOnRequest | KeepRequest | FormatRequest;

export type Problem = {
  /** The script it is in, as in ScriptFile. "" for one that is in none. */
  script: string;
  /** Then: the file or folder that is wrong, or "" for the game's own. */
  path?: string;
  line: number;
  /** Where on the line, counting letters from 0. */
  start: number;
  end: number;
  severity: "error" | "warning" | "tip";
  /** What kind of problem it is, like "lex.open-quote". */
  code?: string;
  message: string;
  suggestion?: string;
  /**
   * A file the script reads: this is only a problem when there is none by
   * that name.
   */
  file?: string;
};

/**
 * One line to show. What a script says or logs is "out", and what it cries
 * is "cry", which goes to stderr. What the player of scripts remarks about a
 * step ("item 9 isn't there") is a "note". "clear" takes away all that was
 * shown. "cursor" shows nothing: it moves the cursor to `column` or `row`.
 */
export type Line = {
  kind: "out" | "cry" | "note" | "clear" | "cursor";
  text: string;
  /** The same text, in parts, when any of it has a color. */
  parts?: Part[];
  /** For "cursor": the column to go to, from 1. */
  column?: number;
  /** For "cursor": the row to go to, from 1. */
  row?: number;
};
export type Part = {
  text: string;
  /** "red", "rainbow": one of the names in internal/screen/colors.go. */
  color?: string;
};

/** Libraries to find first. Then the same request is sent again with them. */
export type Need = { is: "need"; libraries: string[] };
export type Checked = { is: "checked"; problems: Problem[] };
/** The script can't run, for these. */
export type Refused = { is: "refused"; problems: Problem[] };
export type Going = {
  is: "going";
  lines: Line[];
  /** Ticks it got through: fewer than asked when they took too long. */
  ticks: number;
  /**
   * Files to find or keep, also when it is over. It stops at the tick that
   * asks for one, so what a script does doesn't depend on how fast they come.
   */
  files?: FileAsk[];
  /**
   * It waits for the player, who sees this before what they type. No time
   * passes until the answer comes with the next request.
   */
  ask?: { prompt: string };
  /** The player asked to stop. */
  stop?: true;
  over?: Over;
  /**
   * The scripts read or move the cursor, so the next request should say
   * where it is whenever it may have moved.
   */
  cursor?: true;
};
/** The script is over, by `exit` or with nothing left to do. */
export type Over = {
  code: number;
  words?: string;
  /** The game was won, lost or played out: there is nothing to go on with. */
  ended?: true;
};
/** A game to go on with: text for `kept`. */
export type Kept = { is: "kept"; text: string };
/** The scripts aren't those the kept game was played with. */
export type Changed = { is: "changed" };
/** A script's file as it should be written. */
export type Formatted = { is: "formatted"; source: string };
/** Something went wrong in here, not in the script. */
export type Failed = { is: "failed"; why: string };

export type Response =
  Need | Checked | Refused | Going | Kept | Changed | Formatted | Failed;

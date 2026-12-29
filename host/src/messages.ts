/**
 * What the Go program and this one say to each other. Each call is one
 * message in and one out, as JSON. This side never calls the other: what it
 * needs, it asks for in its answer. internal/engine/messages.go has the
 * same types.
 */

/** One script, by the name `import` would use: "treasure", "lib/treasure". */
export type ScriptFile = { name: string; source: string };

export type StartRequest = {
  do: "check" | "start";
  /** The script to run. Its name is its file's, for the problems. */
  script: ScriptFile;
  /** The libraries found so far (Need), or null for one that isn't there. */
  libraries: Readonly<Record<string, string | null>>;
  /** The features to turn off. */
  disable: readonly string[];
  /** Picks the script's chances: the same number, the same game. */
  seed: number;
  /** Ticks in a second. */
  ticksPerSecond: number;
};

export type GoOnRequest = {
  do: "go-on";
  /** How many ticks have come since the last call. */
  ticks: number;
  /** The time on the player's clock, as if it were UTC, in milliseconds. */
  now: number;
};

export type Request = StartRequest | GoOnRequest;

export type Problem = {
  /** The script it is in, as in ScriptFile. */
  script: string;
  line: number;
  /** Where on the line, counting letters from 0. */
  start: number;
  end: number;
  severity: "error" | "warning" | "tip";
  /** What kind of problem it is, like "lex.open-quote". */
  code?: string;
  message: string;
  suggestion?: string;
};

/**
 * One line to show. What a script says or logs is "out". What the player of
 * scripts remarks about a step ("item 9 isn't there") is a "note".
 */
export type Line = { kind: "out" | "note"; text: string };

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
  over?: Over;
};
/** The script is over, by `exit` or with nothing left to do. */
export type Over = { code: number; words?: string };
/** Something went wrong in here, not in the script. */
export type Failed = { is: "failed"; why: string };

export type Response = Need | Checked | Refused | Going | Failed;

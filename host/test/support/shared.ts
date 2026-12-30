/**
 * The tests in tests/, which the Go program runs too
 * (internal/scripts/shared_test.go). tests/README.md says what is in one.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createHost } from "../../src/host";
import type {
  Cursor,
  FileAnswer,
  Line,
  Over,
  Problem,
  StartRequest,
} from "../../src/messages";

export const SHARED = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../tests",
);
export const TICKS_PER_SECOND = 200;

export type Printed = { text: string; seconds?: number };

export type SharedTest = {
  /** What it is a test of. */
  about: string;
  /** The game it plays, from the test's folder, when it isn't in there. */
  folder?: string;
  /** How long it is run for, if it isn't over before. */
  seconds: number;
  disable?: string[];
  seed?: number;
  /** What the player types, in order. The test is over when it runs out. */
  answers?: string[];
  /** The level to begin at. */
  level?: string;
  /** With what the scripts of a game log. */
  debug?: boolean;
  /** Each problem, as "main:2 error lex.open-quote". */
  problems?: string[];
  /** What it writes. */
  prints?: Printed[];
  /** What it writes to stderr with `cry`. */
  cries?: Printed[];
  /** What the player remarks. */
  notes?: Printed[];
  /** Where the terminal's cursor is as it starts. Absent: no terminal. */
  cursor?: Cursor;
  /** How it ends. Absent: it is still going, or didn't start. */
  over?: Over;
  /** The files it wrote, by name. */
  saved?: Record<string, string>;
};

/** The scripts of a test, or its other files, by name. */
export type Scripts = ReadonlyMap<string, string>;

export type Played = {
  problems: string[];
  lines: (Line & { seconds: number })[];
  over?: Over;
  saved: Record<string, string>;
};

/** The folders in tests/ that hold a test. */
export function sharedTests(): string[] {
  return (fs.readdirSync(SHARED, { recursive: true }) as string[])
    .filter((file) => path.basename(file) === "test.json")
    .map((file) => path.dirname(file).replaceAll("\\", "/"))
    .sort();
}

/** The scripts in a folder, and the files they can read. */
export function filesIn(folder: string): { scripts: Scripts; files: Scripts } {
  /** The files with these endings, by name without `cut`. */
  const those = (endings: RegExp, cut = "") =>
    new Map(
      (fs.readdirSync(folder, { recursive: true }) as string[])
        .filter((file) => endings.test(file) && file !== "test.json")
        .map((file) => file.replaceAll("\\", "/"))
        // What a game wrote, when someone has played it.
        .filter((file) => !file.startsWith("."))
        .map((file) => [
          file.replace(cut, ""),
          fs.readFileSync(path.join(folder, file), "utf8"),
        ]),
    );
  return {
    scripts: those(/\.splatscript$/, ".splatscript"),
    files: those(/\.(json|txt)$/),
  };
}

export function readShared(name: string): {
  wanted: SharedTest;
  scripts: Scripts;
  files: Scripts;
} {
  const wanted = JSON.parse(
    fs.readFileSync(path.join(SHARED, name, "test.json"), "utf8"),
  ) as SharedTest;
  return { wanted, ...filesIn(path.join(SHARED, name, wanted.folder ?? "")) };
}

const problemLine = ({ script, path, line, severity, code }: Problem) =>
  `${path ?? script}:${line} ${severity} ${code}`;

/** The folders these scripts are in, and the ones those are in. */
const foldersOf = (scripts: Scripts) => [
  ...new Set(
    [...scripts.keys()].flatMap((name) => {
      const parts = name.split("/").slice(0, -1);
      return parts.map((_, at) => parts.slice(0, at + 1).join("/"));
    }),
  ),
];

/** The request to check or start the script "main", or a game with none. */
export const requestFor = (
  scripts: Scripts,
  {
    disable = [],
    seed = 1,
    level,
    debug,
  }: Pick<SharedTest, "disable" | "seed" | "level" | "debug">,
): Omit<StartRequest, "do"> => ({
  ...(scripts.has("main")
    ? { script: { name: "main", source: scripts.get("main")! } }
    : {
        folder: {
          scripts: [...scripts].map(([name, source]) => ({ name, source })),
          folders: foldersOf(scripts),
        },
      }),
  libraries: {},
  disable,
  seed,
  ticksPerSecond: TICKS_PER_SECOND,
  ...(level === undefined ? {} : { level }),
  ...(debug === undefined ? {} : { debug }),
});

/**
 * A line as tests have it: clearing the screen and moving the cursor are
 * lines of their own, and what has a color is written "<red>Hello!</red>".
 */
export const asWritten = ({ kind, text, parts, column, row }: Line): Line =>
  kind === "clear"
    ? { kind: "out", text: "(the screen is cleared)" }
    : kind === "cursor"
      ? {
          kind: "out",
          text: `(the cursor goes to ${column === undefined ? `row ${row}` : `column ${column}`})`,
        }
      : {
          kind,
          text:
            parts
              ?.map(({ text, color }) =>
                color ? `<${color}>${text}</${color}>` : text,
              )
              .join("") ?? text,
        };

/** Checks and runs a test's script or game, a tick at a time. */
export function play(
  scripts: Scripts,
  wanted: Omit<SharedTest, "about" | "folder">,
  files: Scripts = new Map(),
): Played {
  const { seconds, answers = [], cursor } = wanted;
  const host = createHost();
  const libraries: Record<string, string | null> = {};
  const ask = (what: StartRequest["do"]) => {
    for (;;) {
      const answer = host.ask({
        ...requestFor(scripts, wanted),
        do: what,
        libraries,
      });
      if (answer.is !== "need") return answer;
      for (const name of answer.libraries)
        libraries[name] = scripts.get(name) ?? null;
    }
  };
  const checked = ask("check");
  if (checked.is !== "checked") throw new Error(JSON.stringify(checked));
  const played: Played = {
    problems: checked.problems
      .filter(({ file }) => file === undefined || !files.has(file))
      .map(problemLine),
    lines: [],
    saved: {},
  };
  let came: FileAnswer[] = [];
  if (ask("start").is === "refused") return played;
  let typed: string | undefined;
  let answered = 0;
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
    const answer = host.ask({
      do: "go-on",
      ticks: 1,
      now: 0,
      files: came,
      ...(typed === undefined ? {} : { answer: typed }),
      // Looked at once: after that the host goes by what it shows.
      ...(tick === 0 && cursor ? { cursor } : {}),
    });
    if (answer.is !== "going") throw new Error(JSON.stringify(answer));
    for (const line of answer.lines)
      played.lines.push({
        ...asWritten(line),
        seconds: tick / TICKS_PER_SECOND,
      });
    came = (answer.files ?? []).map(({ token, name, text }) => {
      if (text !== undefined) played.saved[name] = text;
      return {
        token,
        text:
          text === undefined
            ? (played.saved[name] ?? files.get(name) ?? null)
            : null,
      };
    });
    if (answer.over) return { ...played, over: answer.over };
    typed = undefined;
    if (answer.stop || (answer.ask && answered === answers.length)) break;
    if (answer.ask) typed = answers[answered++];
  }
  return played;
}

/** What was written, with the time only where `wanted` has one. */
export function printed(
  { lines }: Played,
  kind: Line["kind"],
  wanted: readonly Printed[] = [],
): Printed[] {
  return lines
    .filter((line) => line.kind === kind)
    .map(({ text, seconds }, index) => ({
      text,
      ...(wanted[index]?.seconds === undefined ? {} : { seconds }),
    }));
}

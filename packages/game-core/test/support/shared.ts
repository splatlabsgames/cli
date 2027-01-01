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
  Folder,
  FileAnswer,
  Frame,
  Place,
  Line,
  Mode,
  Over,
  Problem,
  StartRequest,
  Tested,
} from "../../src/messages";
import { isPlainPicture } from "../../src/picture-path";

export const SHARED = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../tests",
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
  /** It is run as `splat test` runs it, and not played. */
  test?: boolean;
  /** The scripts of a game to test, by name. Absent: all that have a test. */
  only?: string[];
  /** How the test of each script went, then, in the order they were run. */
  tested?: Tested[];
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
  /** How a game's window is laid out. Absent: it has none. */
  window?: Mode;
  /** What the window shows, each time that changes. */
  frames?: Frame[];
  /** Where the scripts ask for the window to be, each time one does. */
  places?: Place[];
  /**
   * What happens to the game's window, and when. No window is opened in a
   * test, so this stands in for one.
   */
  happens?: Happens[];
  /**
   * How long the player takes to type each answer, in seconds. Only the
   * window's script has that time.
   */
  thinks?: number;
};

/**
 * Something that happens to the window `at` so many seconds: it has
 * `opened`, it says it is at a new place (`window`), or the player closes
 * it (`closing`).
 */
export type Happens = {
  at: number;
  opened?: true;
  window?: Place;
  closing?: true;
};

/** The scripts of a test, or its other files, by name. */
export type Scripts = ReadonlyMap<string, string>;

export type Played = {
  problems: string[];
  lines: (Line & { seconds: number })[];
  over?: Over;
  saved: Record<string, string>;
  window?: Mode;
  frames: Frame[];
  places: Place[];
  tested?: Tested[];
};

/** The folders in tests/ that hold a test. */
export function sharedTests(): string[] {
  return (fs.readdirSync(SHARED, { recursive: true }) as string[])
    .filter((file) => path.basename(file) === "test.json")
    .map((file) => path.dirname(file).replaceAll("\\", "/"))
    .sort();
}

/**
 * The addon.json in an addon. The files of the ones in tests/ are stored as
 * they are, and not made smaller, so this needs nothing that reads zips.
 */
function manifestIn(addon: string): string {
  const zip = fs.readFileSync(addon);
  // The list of the files is at the end, and the zip's last 22 bytes say where.
  let at = zip.readUInt32LE(zip.length - 6);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const size = zip.readUInt32LE(at + 20);
    const named = zip.readUInt16LE(at + 28);
    const name = zip.toString("utf8", at + 46, at + 46 + named);
    if (name.split("/").at(-1) === "addon.json") {
      if (zip.readUInt16LE(at + 10) !== 0)
        throw new Error(`The files in ${addon} have to be stored`);
      const file = zip.readUInt32LE(at + 42);
      const start =
        file + 30 + zip.readUInt16LE(file + 26) + zip.readUInt16LE(file + 28);
      return zip.toString("utf8", start, start + size);
    }
    at += 46 + named + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`${addon} has no addon.json`);
}

/**
 * The scripts in a folder, and the files they can read. An addon is there as
 * its addon.json.
 */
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
  // A picture is only named: what is in it is the window's to read.
  const pictures = (fs.readdirSync(folder, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => isPlainPicture(file) && !/(^|\/)\./.test(file));
  const addons = (fs.readdirSync(folder, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.addon$/i.test(file));
  return {
    scripts: those(/\.splatscript$/, ".splatscript"),
    files: new Map([
      ...those(/\.(json|txt)$/),
      ...pictures.map((file) => [file, ""] as const),
      ...addons.map(
        (file) => [file, manifestIn(path.join(folder, file))] as const,
      ),
    ]),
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

/**
 * Each level's level.json by its folder, each addon's addon.json by the
 * addon's path, and the paths of its own pictures, as the command gives
 * them with a game's scripts.
 */
function looksIn(files: Scripts): Pick<Folder, "maps" | "addons" | "images"> {
  const maps: Record<string, string> = {};
  const addons: Record<string, string> = {};
  const images: string[] = [];
  for (const [name, text] of files) {
    const parts = name.split("/");
    if (isPlainPicture(name)) images.push(name);
    if (/\.addon$/i.test(name)) addons[name] = text;
    if (
      parts.length === 3 &&
      parts[0] === "levels" &&
      parts[2] === "level.json"
    )
      maps[`levels/${parts[1]}`] = text;
  }
  return {
    ...(Object.keys(maps).length ? { maps } : {}),
    ...(Object.keys(addons).length ? { addons } : {}),
    ...(images.length ? { images: images.sort() } : {}),
  };
}

/** The request to check or start the script "main", or a game with none. */
export const requestFor = (
  scripts: Scripts,
  {
    disable = [],
    seed = 1,
    level,
    debug,
    only,
  }: Pick<SharedTest, "disable" | "seed" | "level" | "debug" | "only">,
  files: Scripts = new Map(),
): Omit<StartRequest, "do"> => ({
  ...(scripts.has("main")
    ? { script: { name: "main", source: scripts.get("main")! } }
    : {
        folder: {
          scripts: [...scripts].map(([name, source]) => ({ name, source })),
          // A level may have a level.json and no script.
          folders: foldersOf(
            new Map([
              ...scripts,
              ...[...files].filter(([name]) =>
                /^levels\/[^/]+\/level\.json$/.test(name),
              ),
            ]),
          ),
          ...looksIn(files),
        },
      }),
  libraries: {},
  disable,
  seed,
  ticksPerSecond: TICKS_PER_SECOND,
  ...(level === undefined ? {} : { level }),
  ...(debug === undefined ? {} : { debug }),
  ...(only === undefined ? {} : { only }),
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
        ...requestFor(scripts, wanted, files),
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
    frames: [],
    places: [],
  };
  let came: FileAnswer[] = [];
  const started = ask(wanted.test ? "test" : "start");
  if (started.is === "refused") return played;
  if (started.is === "going" && started.window) played.window = started.window;
  let typed: string | undefined;
  let answered = 0;
  /** The ticks until the player has typed an answer, while one is asked. */
  let thinking: number | undefined;
  /** The window is open, and then closed: as the program does it. */
  let open = false;
  let closing = false;
  let over: Over | undefined;
  const happens = (tick: number) =>
    (wanted.happens ?? []).filter(
      ({ at }) => Math.round(at * TICKS_PER_SECOND) === tick,
    );
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
    const now = happens(tick);
    const moved = now.flatMap(({ window }) => (window ? [window] : [])).at(-1);
    const opened = now.some(({ opened }) => opened);
    open ||= opened;
    closing ||= open && now.some(({ closing }) => closing);
    const answer = host.ask({
      do: "go-on",
      ticks: 1,
      now: 0,
      files: came,
      ...(closing
        ? { closing }
        : {
            ...(typed === undefined ? {} : { answer: typed }),
            ...(moved ? { window: moved } : {}),
            ...(opened ? { opened } : {}),
          }),
      // Looked at once: after that the host goes by what it shows.
      ...(tick === 0 && cursor ? { cursor } : {}),
    });
    if (answer.is !== "going") throw new Error(JSON.stringify(answer));
    if (answer.tested) (played.tested ??= []).push(answer.tested);
    if (answer.frame) played.frames.push(answer.frame);
    if (answer.place) played.places.push(answer.place);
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
    if (closing) {
      if (answer.closed) break;
      continue;
    }
    typed = undefined;
    over = answer.over;
    let stops = over !== undefined || answer.stop === true;
    if (!stops && answer.ask) {
      thinking ??= Math.round((wanted.thinks ?? 0) * TICKS_PER_SECOND);
      if (thinking > 0) {
        thinking -= 1;
        continue;
      }
      thinking = undefined;
      if (answered === answers.length) stops = true;
      else typed = answers[answered++];
    }
    // A window that is open is closed when the game stops, however it does.
    if (stops && open) closing = true;
    else if (stops) break;
  }
  return over ? { ...played, over } : played;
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

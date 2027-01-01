/**
 * What is in the Terminal: what Run, Test and Format told, as rows to show. There is
 * nothing of a page in here.
 */
import type { Check, Problem, StudioEvent, Tested, Text } from "./backend";
import { trimmed } from "../../packages/web-player/src/long";

export type Entry = { id: number } & (
  | ({ is: "line"; kind: "out" | "note" | "cry" } & Text)
  /** What Studio itself says. */
  | { is: "says"; text: string }
  | { is: "problem"; problem: Problem }
  | { is: "error"; message: string }
  | { is: "tested"; tested: Tested }
  | { is: "summary"; text: string; good: boolean }
);

export type Terminal = {
  entries: readonly Entry[];
  nextId: number;
  /** Some went, as there were too many. */
  left: number;
  /** How many of those had been in the entries. */
  gone: number;
  /** What is going on, or was last: null when nothing was. */
  run: {
    what: "run" | "test" | "format";
    state: "going" | "asking" | "over";
    windowed: boolean;
    title: string;
    /** The one script that is tested. */
    path?: string;
  } | null;
  /** The script whose results go first. */
  first: string | null;
};

export const QUIET: Terminal = {
  entries: [],
  nextId: 1,
  left: 0,
  gone: 0,
  run: null,
  first: null,
};

export const cleared = (at: Terminal): Terminal => ({
  ...at,
  entries: [],
  left: 0,
  gone: 0,
});

/** A path as the rest of the page has it. Windows writes "\" in its own. */
export const pathOf = (file: string) => file.replaceAll("\\", "/");

const DOING = { run: "Playing", test: "Testing", format: "Formatting" };

const WHAT_IT_IS = "A test is a rule that begins with: when testing";

/** What `splat test` says of how many passed. */
export function summary(passed: number, failed: number, around: number) {
  const count = passed + failed;
  const parts = [
    ...(passed ? [`${passed} passed`] : []),
    ...(failed ? [`${failed} failed`] : []),
  ];
  const counted = `${count} ${count === 1 ? "test" : "tests"}: ${parts.join(", ")}`;
  if (!around) return counted;
  const rules = around === 1 ? "rule" : "rules";
  return `${counted}, and ${around} ${rules} around ${count === 1 ? "it" : "them"} failed`;
}

/** What `splat test` says of where a check is. */
export function placeOf({ line, file }: Check, tested: string) {
  const other = file && file !== tested ? file : "";
  if (!line) return other && ` (in ${other})`;
  return other ? ` (line ${line} of ${other})` : ` (line ${line})`;
}

/**
 * A game that wasn't made into a file, for its errors: what is wrong with it,
 * as a game that can't start shows it.
 */
export function notExported(
  before: Terminal,
  title: string,
  problems: readonly Problem[],
): Terminal {
  let { nextId } = before;
  const entries: Entry[] = [
    { id: nextId++, is: "says", text: `Exporting ${title}…` },
    ...problems.map((problem): Entry => ({
      id: nextId++,
      is: "problem",
      problem,
    })),
    {
      id: nextId++,
      is: "error",
      message: `${title} has an error, so no file was made of it.`,
    },
  ];
  return { ...before, entries, nextId, left: 0, gone: 0, first: null };
}

type New = Entry extends infer Each
  ? Each extends { id: number }
    ? Omit<Each, "id">
    : never
  : never;

/** What the game calls a script: "rat king". */
const nameOf = (path: string) =>
  path
    .slice(path.lastIndexOf("/") + 1)
    .replace(/\.splatscript$/, "")
    .replace(/[-_]/g, " ");

/** Takes what happened. `open` is the file in front, when a test starts. */
export function after(
  before: Terminal,
  events: readonly StudioEvent[],
  open: string | null,
): Terminal {
  let { nextId, left, gone, run, first } = before;
  let entries = [...before.entries];
  const add = (entry: New, at = entries.length) =>
    entries.splice(at, 0, { ...entry, id: nextId++ } as Entry);
  const says = (text: string) => add({ is: "says", text });

  for (const event of events) {
    switch (event.is) {
      case "run": {
        const { what, state, windowed, title, path } = event;
        if (title !== undefined) {
          // It has only just started.
          entries = [];
          left = 0;
          gone = 0;
          first = open;
          run = { what, state, windowed, title, path };
          says(`${DOING[what]} ${path === undefined ? title : nameOf(path)}…`);
        } else if (run) run = { ...run, state, windowed };
        if (state === "over" && what !== "run" && event.stopped)
          says("Stopped.");
        break;
      }
      case "line":
        add(event);
        break;
      case "problem":
        add({ is: "problem", problem: event });
        break;
      case "error":
        add({ is: "error", message: event.message });
        break;
      case "tested": {
        const isFirst = first !== null && pathOf(event.file) === first;
        const top = entries.findIndex((entry) => entry.is === "tested");
        if (!isFirst || top < 0) {
          add({ is: "tested", tested: event });
          break;
        }
        // What the script logged is right before, and goes with it.
        const last = entries.findLastIndex((entry) => entry.is === "tested");
        const logged = entries.splice(last + 1);
        entries.splice(top, 0, ...logged);
        add({ is: "tested", tested: event }, top + logged.length);
        break;
      }
      case "end":
        if (run?.what === "test") {
          const { passed = 0, failed = 0, around = 0, notTested = [] } = event;
          if (passed + failed)
            add({
              is: "summary",
              text: summary(passed, failed, around),
              good: !failed && !around,
            });
          else if (!notTested.length)
            says(
              run.path === undefined
                ? `There are no tests in ${run.title}. ${WHAT_IT_IS}`
                : `${nameOf(run.path)} has no tests. ${WHAT_IT_IS}`,
            );
          if (notTested.length)
            add({
              is: "summary",
              text: `Not tested, for ${notTested.length === 1 ? "its" : "their"} errors: ${notTested.join(", ")}`,
              good: false,
            });
        } else if (event.stopped) says("Stopped.");
        else if (!event.code)
          says(
            event.words
              ? `The game is over. ${event.words}`
              : "The game is over.",
          );
        break;
      case "left-out":
        left += event.count;
        break;
    }
  }
  const kept = trimmed(entries, gone);
  left += kept.gone - gone;
  return { entries: kept.lines, nextId, left, gone: kept.gone, run, first };
}

/**
 * The tests in tests/, which the Go program runs too
 * (internal/scripts/shared_test.go). tests/README.md says what is in one.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createHost } from "../../src/host";
import type { Line, Over, Problem, StartRequest } from "../../src/messages";

export const SHARED = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../tests",
);
export const TICKS_PER_SECOND = 200;

export type Printed = { text: string; seconds?: number };

export type SharedTest = {
  /** What it is a test of. */
  about: string;
  /** How long it is run for, if it isn't over before. */
  seconds: number;
  disable?: string[];
  seed?: number;
  /** Each problem, as "main:2 error lex.open-quote". */
  problems?: string[];
  /** What it writes. */
  prints?: Printed[];
  /** What the player remarks. */
  notes?: Printed[];
  /** How it ends. Absent: it is still going, or didn't start. */
  over?: Over;
};

/** The scripts of a test, by name. */
export type Scripts = ReadonlyMap<string, string>;

export type Played = {
  problems: string[];
  lines: (Line & { seconds: number })[];
  over?: Over;
};

/** The folders in tests/ that hold a test. */
export function sharedTests(): string[] {
  return (fs.readdirSync(SHARED, { recursive: true }) as string[])
    .filter((file) => path.basename(file) === "test.json")
    .map((file) => path.dirname(file).replaceAll("\\", "/"))
    .sort();
}

export function readShared(name: string): {
  wanted: SharedTest;
  scripts: Scripts;
} {
  const folder = path.join(SHARED, name);
  const scripts = new Map(
    (fs.readdirSync(folder, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".splatscript"))
      .map((file) => [
        file.replaceAll("\\", "/").replace(/\.splatscript$/, ""),
        fs.readFileSync(path.join(folder, file), "utf8"),
      ]),
  );
  return {
    wanted: JSON.parse(
      fs.readFileSync(path.join(folder, "test.json"), "utf8"),
    ) as SharedTest,
    scripts,
  };
}

const problemLine = ({ script, line, severity, code }: Problem) =>
  `${script}:${line} ${severity} ${code}`;

/** Checks and runs the script "main", a tick at a time. */
export function play(
  scripts: Scripts,
  { seconds, disable = [], seed = 1 }: SharedTest,
): Played {
  const host = createHost();
  const libraries: Record<string, string | null> = {};
  const ask = (what: StartRequest["do"]) => {
    for (;;) {
      const answer = host.ask({
        do: what,
        script: { name: "main", source: scripts.get("main")! },
        libraries,
        disable,
        seed,
        ticksPerSecond: TICKS_PER_SECOND,
      });
      if (answer.is !== "need") return answer;
      for (const name of answer.libraries)
        libraries[name] = scripts.get(name) ?? null;
    }
  };
  const checked = ask("check");
  if (checked.is !== "checked") throw new Error(JSON.stringify(checked));
  const played: Played = {
    problems: checked.problems.map(problemLine),
    lines: [],
  };
  if (ask("start").is === "refused") return played;
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
    const answer = host.ask({ do: "go-on", ticks: 1, now: 0 });
    if (answer.is !== "going") throw new Error(JSON.stringify(answer));
    for (const line of answer.lines)
      played.lines.push({ ...line, seconds: tick / TICKS_PER_SECOND });
    if (answer.over) return { ...played, over: answer.over };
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

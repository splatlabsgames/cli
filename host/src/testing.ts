/**
 * What "splat test" makes of a script: which `test if` lines it has, and
 * how its test went, from the ones that ran.
 */
import {
  eachScriptStatement,
  type ParsedScript,
  type ScriptStatement,
} from "@splatlabsgames/splat-script";

import type { Check, Tested } from "./messages";

/** The rule a test is, by its word's id (vocabulary.ts): `when testing`. */
export const TESTING = "testing";

/** How long a test can go on, in the game's own time. */
export const TEST_SECONDS = 10;

/** Why a test failed, when no check of its own says so. */
export const WHY = {
  asked: "It asked a question, and nobody answers in a test.",
  long: `It was still going after ${TEST_SECONDS} seconds, so it was stopped.`,
  cut: "Another rule started before it was done, and took over from it.",
};

/** A `test if` line as it is written. `own`: it is in a test's own rule. */
type Written = Pick<Check, "text" | "line"> & { own: boolean };

/** Every `test if` line of a script, from the top. */
function written({ rules, words }: ParsedScript): Written[] {
  const lines: Written[] = [];
  const add = (body: readonly ScriptStatement[], own: boolean) =>
    eachScriptStatement(body, (statement) => {
      if (statement.type === "command" && statement.word === "test")
        lines.push({
          text: statement.args.text ?? "",
          line: statement.line,
          own,
        });
    });
  for (const { event, body } of rules) add(body, event.word === TESTING);
  for (const { body } of words) add(body, false);
  return lines.sort((one, other) => one.line - other.line);
}

/** Whether a script has a test: a rule for `when testing`. */
export const hasTest = ({ rules }: ParsedScript) =>
  rules.some(({ event }) => event.word === TESTING);

/**
 * How a script's test went. `ran` has each `test if` line that ran, by its
 * words, and whether it was true every time. A line that never ran is not
 * checked when it is the test's own, and that fails the test. Under another
 * rule it was skipped, which fails nothing: the test may have taken the
 * other side of an `if`.
 */
export function testedOf(
  script: string,
  parsed: ParsedScript,
  ran: ReadonlyMap<string, boolean>,
  why?: string,
): Tested {
  const lines = written(parsed);
  const skipped = lines
    .filter(({ text, own }) => !own && !ran.has(text))
    .map(({ text, line }) => ({ script, text, line }));
  if (!hasTest(parsed)) return { tests: [], skipped };
  const known = new Set(lines.map(({ text }) => text));
  const how = (passed: boolean) => (passed ? "passed" : "failed");
  const checks: Check[] = [
    ...lines.flatMap(({ text, line, own }): Check[] => {
      const passed = ran.get(text);
      if (passed !== undefined) return [{ text, line, is: how(passed) }];
      return own ? [{ text, line, is: "unchecked" }] : [];
    }),
    // Those of a library's functions, which have no line here.
    ...[...ran]
      .filter(([text]) => !known.has(text))
      .map(([text, passed]): Check => ({ text, line: 0, is: how(passed) })),
  ];
  return {
    tests: [
      {
        script,
        name: script.split("/").at(-1)!,
        passed:
          why === undefined && checks.every((check) => check.is === "passed"),
        checks,
        ...(why === undefined ? {} : { why }),
      },
    ],
    skipped,
  };
}

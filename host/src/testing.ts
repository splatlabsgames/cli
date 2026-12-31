/**
 * What "splat test" makes of a script: which `test if` lines it has, and
 * how its test went, from the ones that ran.
 */
import {
  eachScriptStatement,
  SCRIPT_CORE_WORDS,
  type ParsedScript,
  scriptIdKey,
  type ScriptOwner,
  type ScriptStatement,
  type SplatScript,
} from "@splatlabsgames/splat-script";

import { membersOf, type Plan } from "./folder";
import type { Check, Tested } from "./messages";
import { ANYONE, ownerOf } from "./vocabulary";

/**
 * The rule a test is, `when testing`, by the id of the language's word for
 * it. The word is the language's: this command only starts its rule.
 */
export const TESTING = SCRIPT_CORE_WORDS.testing.id;

/** How long a test can go on, in the game's own time. */
export const TEST_SECONDS = 10;

/** Why a test failed, when no check of its own says so. */
export const WHY = {
  asked: "It asked a question, and nobody answers in a test.",
  long: `It was still going after ${TEST_SECONDS} seconds, so it was stopped.`,
  cut: "Another rule started before it was done, and took over from it.",
  over: "The game was over before it was done.",
};

/**
 * A script that is tested: one by itself, or one of a game's, with the game
 * around it.
 */
export type Subject = {
  /** What the stage knows it by. */
  ref: string;
  /** Its file's name, as an import would have it. */
  file: string;
  source: string;
  owner: ScriptOwner;
  /** The level it is, or is a thing of: the hero is there as its test starts. */
  level?: string;
  /**
   * It is a library: no game has it on its stage, so it is put there for
   * its test.
   */
  library?: true;
  /** A thing's family, whose script is part of its own. */
  family?: { file: string; source: string };
};

/** What a library that is tested is known by. No ID has a ":" in it. */
const libraryRef = (name: string) => `library:${name}`;

/**
 * Every script of a game that can have a test, by the names of their files.
 * `only` names the ones that are wanted, when it isn't all of them.
 */
export function subjectsOf(plan: Plan, only?: readonly string[]): Subject[] {
  const levelOf = new Map(
    plan.levels.flatMap((level) =>
      [level, ...level.things].map(({ ref }) => [ref, level.ref] as const),
    ),
  );
  const families = new Map(
    plan.families.map(({ id, file, source }) => [
      scriptIdKey(id),
      { file, source },
    ]),
  );
  return (
    [
      ...membersOf(plan)
        .filter(({ file }) => file !== undefined)
        .map(({ ref, file, source, kind, family }): Subject => {
          const its =
            family === undefined
              ? undefined
              : families.get(scriptIdKey(family));
          return {
            ref,
            file: file!,
            source,
            owner: ownerOf(kind),
            ...(levelOf.has(ref) ? { level: levelOf.get(ref)! } : {}),
            ...(its ? { family: its } : {}),
          };
        }),
      ...[...plan.libraries].map(([name, source]): Subject => ({
        ref: libraryRef(name),
        file: name,
        source,
        owner: ANYONE,
        library: true,
      })),
    ]
      // A family is tested through each of the things in it.
      .filter(
        ({ file, family }) =>
          only === undefined ||
          only.includes(file) ||
          (family !== undefined && only.includes(family.file)),
      )
      .sort((one, other) => (one.file < other.file ? -1 : 1))
  );
}

/** A script as it is read, for which of its lines are tests. */
export type Source = { file: string; parsed: ParsedScript };

const isTest = ({ event }: ParsedScript["rules"][number]) =>
  event.word === TESTING;

/**
 * A subject as it is read: its own script, and then its family's, whose
 * rules are its own too.
 */
export const readSubject = (
  splat: SplatScript,
  { file, source, owner, family }: Omit<Subject, "ref">,
  sources: (name: string) => string | undefined,
): Source[] => [
  { file, parsed: splat.parse(source, { owner, sources }) },
  ...(family
    ? [
        {
          file: family.file,
          parsed: splat.parse(family.source, {
            owner,
            sources,
            scopes: { isFamily: true },
          }),
        },
      ]
    : []),
];

/**
 * Where a script's test is written: in the first of these that has a rule
 * for `when testing`. A thing's own comes before its family's, as it does
 * in a game.
 */
const testOf = (read: readonly Source[]) =>
  read.find(({ parsed }) => parsed.rules.some(isTest));

/** Whether a script has a test. */
export const hasTest = (read: readonly Source[]) => testOf(read) !== undefined;

/** A `test if` line as it is written. `own`: it is in a `when testing` rule. */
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
  for (const rule of rules) add(rule.body, isTest(rule));
  for (const { body } of words) add(body, false);
  return lines.sort((one, other) => one.line - other.line);
}

/**
 * The `test if` lines that ran: for each script that ran any, by who it is
 * (ScriptTestResult.who), each line by its words, and whether it was true
 * every time.
 */
export type Ran = ReadonlyMap<string, ReadonlyMap<string, boolean>>;

/**
 * How a script's test went. `read` is the script as readSubject gives it,
 * and `who` is what the stage calls it. A line of the test's own rule that
 * never ran is not checked, and that fails the test. Under another rule it
 * was skipped, which fails nothing: the test may have taken the other side
 * of an `if`. A line that ran in another script counts for the test too:
 * `other` finds that script, by who it is.
 */
export function testedOf(
  who: string,
  read: readonly Source[],
  ran: Ran,
  other: (who: string) => Source | undefined = () => undefined,
  why?: string,
): Tested {
  const { file } = read[0]!;
  const test = testOf(read);
  const how = (passed: boolean) => (passed ? "passed" : "failed");
  /** The file a line is in, when it isn't the script's own. */
  const where = (from: string) => (from === file ? {} : { script: from });
  const mine = ran.get(who) ?? new Map<string, boolean>();
  const lines = read.flatMap((source) =>
    written(source.parsed).map((line) => ({
      ...line,
      file: source.file,
      // A thing with a test of its own doesn't run its family's.
      own: line.own && source === test,
    })),
  );
  const skipped = lines
    .filter((line) => line.file === file && !line.own && !mine.has(line.text))
    .map(({ text, line }) => ({ script: file, text, line }));
  if (!test) return { tests: [], skipped };
  const known = new Set(lines.map(({ text }) => text));
  const checks: Check[] = [
    ...lines.flatMap(({ text, line, own, file: from }): Check[] => {
      const passed = mine.get(text);
      if (passed !== undefined)
        return [{ text, line, is: how(passed), ...where(from) }];
      return own ? [{ text, line, is: "unchecked", ...where(from) }] : [];
    }),
    // Those of a library's functions, which have no line here.
    ...[...mine]
      .filter(([text]) => !known.has(text))
      .map(([text, passed]): Check => ({ text, line: 0, is: how(passed) })),
    // And those another script ran, as the test told it to do something.
    ...[...ran]
      .filter(([theirs]) => theirs !== who)
      .flatMap(([theirs, texts]) => {
        const from = other(theirs);
        const at = new Map(
          (from ? written(from.parsed) : []).map(({ text, line }) => [
            text,
            line,
          ]),
        );
        return [...texts].map(([text, passed]): Check => ({
          text,
          line: at.get(text) ?? 0,
          is: how(passed),
          ...(from ? { script: from.file } : {}),
        }));
      }),
  ];
  return {
    tests: [
      {
        script: file,
        name: file.split("/").at(-1)!,
        passed:
          why === undefined && checks.every((check) => check.is === "passed"),
        checks,
        ...(why === undefined ? {} : { why }),
      },
    ],
    skipped,
  };
}

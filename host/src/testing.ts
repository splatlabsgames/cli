/**
 * What "splat test" makes of a script: which tests and `test if` lines it
 * has, and how each test went, from the lines that ran while it was going.
 */
import {
  eachScriptStatement,
  SCRIPT_CORE_WORDS,
  SCRIPT_TEST_RULES,
  type ParsedScript,
  scriptIdKey,
  type ScriptOwner,
  type ScriptStatement,
  type SplatScript,
} from "@splatlabsgames/splat-script";

import { membersOf, type Plan } from "./folder";
import type { Check, Test, Tested } from "./messages";
import { ANYONE, ownerOf } from "./vocabulary";
import type { TestRule } from "./world";

/**
 * The rule a test is, `when testing` or `when testing "its name"`, by the id
 * of the language's word for it. The word is the language's: this command
 * only starts its rules.
 */
export const TESTING = SCRIPT_CORE_WORDS.testing.id;
/**
 * The four rules around a script's tests, which are the language's too. It
 * says when each starts: `before testing` once before the first test,
 * `before test` and `after test` around each, and `after testing` once
 * after the last.
 */
export const BEFORE_TESTING = SCRIPT_CORE_WORDS.before_testing.id;
export const BEFORE_TEST = SCRIPT_CORE_WORDS.before_test.id;
export const AFTER_TEST = SCRIPT_CORE_WORDS.after_test.id;
export const AFTER_TESTING = SCRIPT_CORE_WORDS.after_testing.id;

/** One of the five rules as it is written: "before test". */
export const wordsOf = (rule: TestRule): string =>
  SCRIPT_CORE_WORDS[rule].patterns[0]!;

/**
 * How long a test can go on, in the game's own time, and each of the rules
 * around it. The time it waits for a rule it spies on is not counted: the
 * spy says how long that rule has.
 */
export const TEST_SECONDS = 10;

/**
 * Why a test failed, or one of the rules around the tests, when no check of
 * its own says so.
 */
export const WHY = {
  asked: "It asked a question, and nobody answers in a test.",
  long: `It was still going after ${TEST_SECONDS} seconds, so it was stopped.`,
  cut: "Another rule started before it was done, and took over from it.",
  /** It was put by, for a rule it had started with a broadcast or a spy. */
  waiting:
    "Another rule started while it waited for a rule it had started, and took over from both.",
  over: "The game was over before it was done.",
  /**
   * A test that wasn't started, for the rule that comes before it. `why`:
   * that rule was stopped, and otherwise it ended the game.
   */
  unstarted: (rule: TestRule, why?: string) =>
    why === undefined
      ? `It wasn't started: the game was over after "${wordsOf(rule)}".`
      : `It wasn't started: "${wordsOf(rule)}" didn't get done. ${why}`,
  /** A test whose `after test` was stopped. */
  after: (why: string) => `"${wordsOf(AFTER_TEST)}" didn't get done. ${why}`,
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

type Rule = ParsedScript["rules"][number];

const isTest = ({ event }: Rule) => event.word === TESTING;

/**
 * The name a test's rule gives it, as it is written. None for a plain
 * `when testing`.
 */
const nameOf = ({ event }: Rule): string | undefined =>
  typeof event.args.text === "string" ? event.args.text : undefined;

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

/** One test of a script: its rules for `when testing` with one name. */
export type Written = {
  /** None for the one that is a plain `when testing`. */
  name?: string;
  /** The script it is written in: the subject's own, or its family's. */
  from: Source;
  /** The lines its rules begin on. */
  lines: number[];
};

/** The one test that is wanted: the script it is in, and its rule's line. */
export type Place = { file: string; line: number };

/**
 * A script's tests, in the order they are written: one for each name a
 * `when testing` rule has, and one for those with none. A thing's own come
 * before its family's, and one of its own stands for its family's with the
 * same name, as its rules do in a game. `at` picks one of them.
 */
export function testsOf(read: readonly Source[], at?: Place): Written[] {
  const tests: Written[] = [];
  for (const from of read)
    for (const rule of from.parsed.rules.filter(isTest)) {
      const name = nameOf(rule);
      const known = tests.find((test) => test.name === name);
      if (!known)
        tests.push({
          ...(name === undefined ? {} : { name }),
          from,
          lines: [rule.event.line],
        });
      else if (known.from === from) known.lines.push(rule.event.line);
    }
  return at
    ? tests.filter(
        ({ from, lines }) => from.file === at.file && lines.includes(at.line),
      )
    : tests;
}

/** Whether a script has a test. */
export const hasTest = (read: readonly Source[], at?: Place) =>
  testsOf(read, at).length > 0;

/** The part of a script that has one of the rules around its tests, if any has. */
const whereIs = (read: readonly Source[], rule: TestRule) =>
  read.find(({ parsed }) =>
    parsed.rules.some(({ event }) => event.word === rule),
  );

/** Whether a script has one of the rules around its tests. */
export const hasRule = (read: readonly Source[], rule: TestRule) =>
  whereIs(read, rule) !== undefined;

/**
 * A `test if` line as it is written. `under`: it is in one of the five
 * rules for testing, and for a test, the name that has.
 */
type Line = Pick<Check, "text" | "line"> & {
  under?: { rule: TestRule; name?: string };
};

/** Every `test if` line of a script, from the top. */
function written({ rules, words }: ParsedScript): Line[] {
  const lines: Line[] = [];
  const add = (body: readonly ScriptStatement[], under?: Line["under"]) =>
    eachScriptStatement(body, (statement) => {
      if (statement.type === "command" && statement.word === "test")
        lines.push({
          text: statement.args.text ?? "",
          line: statement.line,
          ...(under ? { under } : {}),
        });
    });
  for (const rule of rules) {
    const name = nameOf(rule);
    add(
      rule.body,
      SCRIPT_TEST_RULES.has(rule.event.word)
        ? {
            rule: rule.event.word as TestRule,
            ...(name === undefined ? {} : { name }),
          }
        : undefined,
    );
  }
  for (const { body } of words) add(body);
  return lines.sort((one, other) => one.line - other.line);
}

/**
 * The `test if` lines that ran: for each script that ran any, by who it is
 * (ScriptTestResult.who), each line by its words, and whether it was true
 * every time.
 */
export type Ran = ReadonlyMap<string, ReadonlyMap<string, boolean>>;

/**
 * How one test went, with its `before test` and `after test`, or one of the
 * two rules around all the tests: the lines that ran while it was going,
 * and why it failed otherwise.
 */
export type Run = { ran: Ran; why?: string };

/**
 * How a script's tests went so far: each test that is over, in the order of
 * testsOf, and its `before testing` and `after testing` if they started.
 * These two start once in each game the tests need, so they are all those
 * goes as one.
 */
export type Went = { tests: Run[]; before?: Run; after?: Run };

/**
 * Two goes of one rule as one: a line was true when it was each time, and
 * what went wrong the first time is what went wrong.
 */
export function both(one: Run | undefined, other: Run): Run {
  if (!one) return other;
  const ran = new Map(
    [...one.ran].map(([who, texts]) => [who, new Map(texts)] as const),
  );
  for (const [who, texts] of other.ran) {
    const theirs = ran.get(who) ?? new Map<string, boolean>();
    for (const [text, passed] of texts)
      theirs.set(text, (theirs.get(text) ?? true) && passed);
    ran.set(who, theirs);
  }
  const why = one.why ?? other.why;
  return { ran, ...(why === undefined ? {} : { why }) };
}

/**
 * How a script's tests went. `read` is the script as readSubject gives it,
 * `who` is what the stage calls it, and `went` has its tests and the rules
 * around them. A line of a test's own rule that never ran is not checked,
 * and that fails the test: so does one of its `before test` and its
 * `after test`, which are part of it. Under a rule that is none of the five
 * it was skipped when nothing made it run, which fails nothing: a test may
 * have taken the other side of an `if`. A line that ran in another script
 * counts for the test too: `other` finds that script, by who it is.
 * `before testing` and `after testing` are listed like a test when one
 * failed, and not when it went well. `at` is the one test that was wanted,
 * and then what the others would have made run isn't said to be skipped.
 */
export function testedOf(
  who: string,
  read: readonly Source[],
  went: Went,
  other: (who: string) => Source | undefined = () => undefined,
  at?: Place,
): Tested {
  const { file } = read[0]!;
  const how = (passed: boolean) => (passed ? "passed" : "failed");
  /** The file a line is in, when it isn't the script's own. */
  const where = (from: string) => (from === file ? {} : { script: from });
  const lines = read.flatMap((from) =>
    written(from.parsed).map((line) => ({ ...line, from })),
  );
  type Written = (typeof lines)[number];
  /**
   * Whether a line is under this one of the rules around the tests. A
   * thing's own stands for its family's, as its rules do in a game.
   */
  const isUnder = (rule: TestRule, { under, from }: Written) =>
    under?.rule === rule && from === whereIs(read, rule);
  const runs = [
    ...went.tests,
    ...(went.before ? [went.before] : []),
    ...(went.after ? [went.after] : []),
  ];
  const skipped = lines
    .filter(
      ({ from, under, text }) =>
        !at &&
        from.file === file &&
        !under &&
        !runs.some(({ ran }) => ran.get(who)?.has(text)),
    )
    .map(({ text, line }) => ({ script: file, text, line }));
  /**
   * One line of the list: a test, or a rule around the tests. `own` says
   * which lines are its own, which it should have come to.
   */
  const listed = (
    name: string,
    begins: { line: number; from: Source },
    run: Run,
    own: (line: Written) => boolean,
    around = false,
  ): Test => {
    const mine = run.ran.get(who) ?? new Map<string, boolean>();
    // The lines of the other tests and rules are nothing to this one.
    const its = lines
      .map((line) => ({ ...line, own: own(line) }))
      .filter((line) => line.own || !line.under);
    const known = new Set(its.map(({ text }) => text));
    const checks: Check[] = [
      ...its.flatMap(({ text, line, own: isOwn, from }): Check[] => {
        const passed = mine.get(text);
        if (passed !== undefined)
          return [{ text, line, is: how(passed), ...where(from.file) }];
        return isOwn
          ? [{ text, line, is: "unchecked", ...where(from.file) }]
          : [];
      }),
      // Those of a library's functions, which have no line here.
      ...[...mine]
        .filter(([text]) => !known.has(text))
        .map(([text, passed]): Check => ({ text, line: 0, is: how(passed) })),
      // And those another script ran, as it was told to do something.
      ...[...run.ran]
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
      script: file,
      name,
      line: begins.line,
      ...(begins.from.file === file ? {} : { from: begins.from.file }),
      ...(around ? { around } : {}),
      passed:
        run.why === undefined && checks.every((check) => check.is === "passed"),
      checks,
      ...(run.why === undefined ? {} : { why: run.why }),
    };
  };
  /** One of the two rules around all the tests, when it didn't go well. */
  const around = (rule: TestRule, run: Run | undefined): Test[] => {
    const from = whereIs(read, rule);
    if (!run || !from) return [];
    const { line } = from.parsed.rules.find(
      ({ event }) => event.word === rule,
    )!.event;
    return [
      listed(
        wordsOf(rule),
        { line, from },
        run,
        (each) => isUnder(rule, each),
        true,
      ),
    ].filter(({ passed }) => !passed);
  };
  const tests = testsOf(read, at).flatMap((test, index): Test[] => {
    const run = went.tests[index];
    if (!run) return [];
    return [
      listed(
        test.name ?? file.split("/").at(-1)!,
        { line: test.lines[0]!, from: test.from },
        run,
        (line) =>
          (line.under?.rule === TESTING &&
            line.under.name === test.name &&
            line.from === test.from) ||
          isUnder(BEFORE_TEST, line) ||
          isUnder(AFTER_TEST, line),
      ),
    ];
  });
  return {
    tests: [
      ...around(BEFORE_TESTING, went.before),
      ...tests,
      ...around(AFTER_TESTING, went.after),
    ],
    skipped,
  };
}

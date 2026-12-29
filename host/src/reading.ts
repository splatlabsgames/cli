/**
 * Reads scripts and says what is wrong with them: one by itself, with the
 * libraries it needs, or all of a game folder's.
 */
import {
  createSplatScript,
  eachScriptStatement,
  idParts,
  type ParsedScript,
  SCRIPT_FEATURES,
  SCRIPT_REPEAT_FOREVER,
  type ScriptFeature,
  scriptFileNameProblem,
  scriptFileUses,
  scriptIdKey,
  type ScriptIdEntry,
  type ScriptIds,
  scriptLearnedFunctions,
  type ScriptOwner,
  scriptOwnVariables,
  type ScriptReadContext,
  type ScriptStatement,
  scriptTriggerIndex,
  type ScriptTypeIndex,
  scriptVariableSets,
  variableOfScriptId,
  type SplatScript,
} from "@splatlabsgames/splat-script";

import { type Member, membersOf, type Plan, planFolder } from "./folder";
import type { Need, Problem, ScriptFile, StartRequest } from "./messages";
import { ANYONE, KINDS_FOR, ownerOf, TERMINAL } from "./vocabulary";

export type Read = {
  splat: SplatScript;
  problems: Problem[];
  /** What to play: a game's folder, or a script by itself. */
  plan?: Plan;
  script?: ScriptFile;
  sources(name: string): string | undefined;
};

export const isError = ({ severity }: Problem) => severity === "error";

export const languageFor = (disable: readonly string[]): SplatScript =>
  createSplatScript(TERMINAL, {
    features: SCRIPT_FEATURES.filter(
      (feature: ScriptFeature) => !disable.includes(feature),
    ),
  });

const problemsIn = (name: string, { problems }: ParsedScript): Problem[] =>
  problems.map(({ line, start, end, severity, code, message, suggestion }) => ({
    script: name,
    line,
    start,
    end,
    severity,
    code,
    message,
    ...(suggestion === undefined ? {} : { suggestion }),
  }));

/** A problem that is only another script's, seen from here. */
const isTheirs = ({ code }: Problem) =>
  code === "import.has-errors" || code === "import.library-stops";

/**
 * What is wrong in a library is told there, and not on each line that
 * imports it. A circle of imports is wrong in none of them.
 */
function toldOnce(all: Problem[], otherwise: Problem[]): Problem[] {
  const own = all.filter((problem) => !isTheirs(problem));
  return own.some(isError) || !all.some(isError) ? own : otherwise;
}

/** Reads a script and every library it imports, or says which it needs. */
export function readScript(
  script: ScriptFile,
  { libraries, disable }: StartRequest,
): Need | Read {
  const splat = languageFor(disable);
  const wanted = new Set<string>();
  const missing = new Set<string>();
  const sources = (name: string) => {
    if (!Object.hasOwn(libraries, name)) missing.add(name);
    else if (libraries[name] !== null) wanted.add(name);
    return libraries[name] ?? undefined;
  };
  const problemsOf = ({ name, source }: ScriptFile) =>
    problemsIn(
      name,
      splat.parse(source, { owner: ownerOf("script"), sources }),
    );
  const problems = problemsOf(script);
  if (missing.size) return { is: "need", libraries: [...missing] };
  const others = [...wanted].map((name) => ({
    name,
    source: libraries[name]!,
  }));
  return {
    splat,
    script,
    sources: (name) => libraries[name] ?? undefined,
    problems: withFiles(
      splat,
      [script, ...others],
      toldOnce([...problems, ...others.flatMap(problemsOf)], problems),
    ),
  };
}

/** Reads all of a game's scripts, each as the one whose it is. */
export function readFolder({ folder, disable }: StartRequest): Read {
  const splat = languageFor(disable);
  const plan = planFolder(folder!);
  const sources = (name: string) => plan.libraries.get(name);
  const members = membersOf(plan).filter(({ file }) => file !== undefined);
  const all: (ScriptFile & { owner: ScriptOwner; member?: Member })[] = [
    ...members.map((member) => ({
      name: member.file!,
      source: member.source,
      owner: ownerOf(member.kind),
      member,
    })),
    ...[...plan.libraries].map(([name, source]) => ({
      name,
      source,
      owner: ANYONE,
    })),
  ];
  const triggers = scriptTriggerIndex(all.map(({ source }) => source));
  const contexts = all.map(
    ({ owner, member }): ScriptReadContext & { owner: ScriptOwner } => ({
      owner,
      sources,
      triggers,
      ids: idsFor(splat, plan, member),
      ...(member ? { self: member.id } : {}),
    }),
  );
  /** What each sets of the @variables they share. */
  const variableTypes: ScriptTypeIndex = all.map(({ name, source }, at) => ({
    where: `${name}.splatscript`,
    source,
    sets: scriptVariableSets(
      splat,
      splat.parse(source, contexts[at]),
      all[at]!.owner,
      contexts[at]!.ids,
    ),
  }));
  const set = new Set(
    variableTypes.flatMap(({ sets }) => sets.map(({ name }) => name)),
  );
  const problems = all.flatMap(({ name, source, member }, at) => {
    const parsed = splat.parse(source, { ...contexts[at]!, variableTypes });
    // Another of the game's scripts may be the one that sets it.
    const own = parsed.problems.filter(
      ({ code, data }) =>
        code !== "variable.never-set" || !set.has(String(data?.name)),
    );
    return [
      ...problemsIn(name, { ...parsed, problems: own }),
      ...(member ? neverEnds(name, source, parsed) : []),
      ...wrongKind(name, source, parsed, contexts[at]!.ids),
    ].sort((one, other) => one.line - other.line);
  });
  return {
    splat,
    plan,
    sources,
    problems: [
      ...plan.problems,
      ...unplayed(plan, all),
      ...withFiles(splat, all, toldOnce(problems, problems)),
    ],
  };
}

/** Whom a script can name: every level, and the things where it runs. */
function idsFor(
  splat: SplatScript,
  { game, hero, levels }: Plan,
  from: Member | undefined,
): ScriptIds {
  const ids = new Map<string, ScriptIdEntry>();
  const add = (member: Member, where: string, everywhere?: true) => {
    const key = scriptIdKey(member.id);
    // The game's and the hero's scripts run in every level, so for them two
    // things with one name aren't a mix-up.
    if (ids.has(key)) return;
    ids.set(key, {
      id: member.id,
      where: [where],
      owner: ownerOf(member.kind),
      words: scriptLearnedFunctions(splat, member.source),
      variables: scriptOwnVariables(splat, member.source),
      type: { pointer: member.kind },
      ...(everywhere ? { everywhere } : {}),
    });
  };
  add(game, "the game");
  add(hero, "the hero");
  for (const level of levels) add(level, "a level", true);
  for (const level of levels) {
    const inside = from?.kind === "level" || from?.kind === "thing";
    if (inside && level !== from && !level.things.includes(from)) continue;
    for (const thing of level.things) add(thing, `the {${level.id}}`);
  }
  return ids;
}

/** A game whose script never says which level comes first, or next. */
function unplayed(plan: Plan, all: readonly ScriptFile[]): Problem[] {
  const { file } = plan.game;
  if (
    file === undefined ||
    plan.levels.length < 2 ||
    all.some(({ source }) => /^[ \t]*play[ \t]+\S/im.test(source))
  )
    return [];
  return [
    {
      script: "",
      path: `${file}.splatscript`,
      line: 0,
      start: 0,
      end: 0,
      severity: "warning",
      code: "terminal/no-play",
      message: `No script plays a level. Say which comes first, like: play the {${plan.levels[0]!.id}}.`,
    },
  ];
}

/** Whether a step in these is a way out of a "repeat forever". */
function getsOut(body: readonly ScriptStatement[]): boolean {
  let out = false;
  eachScriptStatement(body, (statement) => {
    out ||=
      statement.type === "break" ||
      statement.type === "return" ||
      (statement.type === "command" &&
        ["exit", "play", "game_won", "game_lost"].includes(statement.word));
  });
  return out;
}

/** Repeats that never end: the player would never get a go. */
function neverEnds(
  name: string,
  source: string,
  { rules }: ParsedScript,
): Problem[] {
  const problems: Problem[] = [];
  const lines = source.split("\n");
  for (const { body } of rules)
    eachScriptStatement(body, (statement) => {
      if (
        statement.type !== "repeat" ||
        statement.times !== SCRIPT_REPEAT_FOREVER ||
        statement.until ||
        getsOut(statement.body)
      )
        return;
      const written = lines[statement.line - 1] ?? "";
      problems.push({
        script: name,
        line: statement.line,
        start: written.length - written.trimStart().length,
        end: written.trimEnd().length,
        severity: "warning",
        code: "terminal/never-ends",
        message:
          "This never ends, so the player never gets a turn. Use “stop repeating”, or a timer like “every 1 second”.",
      });
    });
  return problems;
}

/** A kind of ID, as a note names it. */
const KIND_NAMES: Record<string, string> = {
  game: "the game",
  hero: "the hero",
  level: "a level",
  thing: "a thing in a level",
};

/**
 * A step for one kind of thing, written with an ID of another: "lock the
 * {lever}". The language says so for a @variable; this is for a written ID.
 */
function wrongKind(
  name: string,
  source: string,
  { rules }: ParsedScript,
  ids: ScriptIds | undefined,
): Problem[] {
  const problems: Problem[] = [];
  const lines = source.split("\n");
  for (const { body } of rules)
    eachScriptStatement(body, (statement) => {
      if (statement.type !== "command") return;
      const can = KINDS_FOR.get(statement.word);
      const { id } = statement.args;
      if (!can || typeof id !== "string" || variableOfScriptId(id)) return;
      const key = scriptIdKey(idParts(id)[0]);
      const type = ids?.get(key)?.type;
      const kind =
        typeof type === "object" && "pointer" in type
          ? type.pointer
          : undefined;
      if (kind === undefined || can.kinds.includes(kind)) return;
      const written = lines[statement.line - 1] ?? "";
      const braces = [...written.matchAll(/\{[^{}]*\}/g)].find(
        ([text]) => scriptIdKey(text) === key,
      );
      const start =
        braces?.index ?? written.length - written.trimStart().length;
      problems.push({
        script: name,
        line: statement.line,
        start,
        end: braces ? start + braces[0].length : written.trimEnd().length,
        severity: "error",
        code: "terminal/wrong-kind",
        message: `{${ids!.get(key)!.id}} is ${KIND_NAMES[kind] ?? kind}, and only ${can.what}.`,
      });
    });
  return problems;
}

/**
 * The problems, with a warning for each file that is read and that no
 * script writes. Whether it is there, this side can't know.
 */
function withFiles(
  splat: SplatScript,
  all: readonly ScriptFile[],
  problems: Problem[],
): Problem[] {
  if (!splat.features.has("files")) return problems;
  const uses = all.flatMap(({ name: script, source }) =>
    scriptFileUses(splat, source).map((use) => ({ ...use, script })),
  );
  const writes = uses.filter(({ does }) => does === "write");
  /** Some name is worked out, so it may be any. */
  const writesAny = writes.some(({ name }) => name === undefined);
  const missing = uses.flatMap(
    ({ does, as, name, script, line, start, end }): Problem[] =>
      does === "write" ||
      name === undefined ||
      scriptFileNameProblem(name, as) ||
      (as === "json" &&
        (writesAny || writes.some((write) => write.name === name)))
        ? []
        : [
            {
              script,
              line,
              start,
              end,
              severity: "warning",
              code: "terminal/no-such-file",
              message: `There is no file called "${name}", so this gives nothing.`,
              file: name,
            },
          ],
  );
  return all.flatMap(({ name }) =>
    [...problems, ...missing]
      .filter(({ script }) => script === name)
      .sort((one, other) => one.line - other.line),
  );
}

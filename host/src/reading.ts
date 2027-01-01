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
  scriptRuleKey,
  type ScriptScopes,
  type ScriptStatement,
  scriptMessageIndex,
  type ScriptTypeIndex,
  scriptVariableSets,
  scriptWindowOpening,
  variableOfScriptId,
  type SplatScript,
} from "@splatlabsgames/splat-script";

import {
  type Family,
  type Member,
  membersOf,
  type Plan,
  planFolder,
} from "./folder";
import { readDrawn, type Drawn } from "./drawn";
import type { Mode, Need, Problem, ScriptFile, StartRequest } from "./messages";
import { ANYONE, KINDS_FOR, ownerOf, TERMINAL, WINDOWED } from "./vocabulary";

export type Read = {
  splat: SplatScript;
  problems: Problem[];
  /** What to play: a game's folder, or a script by itself. */
  plan?: Plan;
  script?: ScriptFile;
  /** How the game's window is laid out, when it has one. */
  window?: Mode;
  /** What the window draws: its pictures, and the levels' looks. */
  drawn?: Drawn;
  sources(name: string): string | undefined;
};

export const isError = ({ severity }: Problem) => severity === "error";

/**
 * `windowed`: with the language's words for a window, for a game that has
 * one. That is the game's folder's to say, and nothing turns it off.
 */
export const languageFor = (
  disable: readonly string[],
  windowed = false,
): SplatScript =>
  createSplatScript(windowed ? WINDOWED : TERMINAL, {
    features: SCRIPT_FEATURES.filter((feature: ScriptFeature) =>
      feature === "window" ? windowed : !disable.includes(feature),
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
  const plan = planFolder(folder!);
  const splat = languageFor(disable, plan.window !== undefined);
  const sources = (name: string) => plan.libraries.get(name);
  joinFamilies(splat, plan);
  const members = membersOf(plan).filter(({ file }) => file !== undefined);
  const all: (ScriptFile & {
    owner: ScriptOwner;
    member?: Member;
    family?: Family;
  })[] = [
    ...members.map((member) => ({
      name: member.file!,
      source: member.source,
      owner: ownerOf(member.kind),
      member,
    })),
    // A family's script is read as a thing's: its members are things.
    ...plan.families.map((family) => ({
      name: family.file,
      source: family.source,
      owner: ownerOf("thing"),
      family,
    })),
    ...[...plan.libraries].map(([name, source]) => ({
      name,
      source,
      owner: ANYONE,
    })),
  ];
  const messages = scriptMessageIndex(all.map(({ source }) => source));
  const scopes = familyScopes(splat, plan, sources);
  const contexts = all.map(
    ({
      owner,
      member,
      family,
    }): ScriptReadContext & { owner: ScriptOwner } => ({
      owner,
      sources,
      messages,
      ids: idsFor(splat, plan, member),
      ...(member ? { self: member.id } : {}),
      ...(family ? { scopes: { isFamily: true } } : {}),
      ...(member?.family === undefined
        ? {}
        : { scopes: { family: scopes.get(scriptIdKey(member.family))! } }),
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
  const problems = all.flatMap(({ name, source, member, family }, at) => {
    const parsed = splat.parse(source, { ...contexts[at]!, variableTypes });
    // Another of the game's scripts may be the one that sets it.
    const own = parsed.problems.filter(
      ({ code, data }) =>
        code !== "variable.never-set" || !set.has(String(data?.name)),
    );
    return [
      ...noSuchFamily(source, problemsIn(name, { ...parsed, problems: own })),
      ...(member || family ? neverEnds(name, source, parsed) : []),
      ...wrongKind(name, source, parsed, contexts[at]!.ids),
      ...wrongFamily(name, source, parsed, contexts[at]!.ids, !!family),
    ].sort((one, other) => one.line - other.line);
  });
  const { window } = plan;
  // Only a game with a window has anything drawn.
  const mode =
    window?.file === undefined
      ? undefined
      : readMode(splat.parse(window.source, { owner: ownerOf("window") }));
  const drawn =
    mode &&
    readDrawn(
      plan,
      ({ source, kind }) => splat.parse(source, { owner: ownerOf(kind) }),
      mode,
    );
  const shows = drawn && Object.keys(drawn.pictures).length > 0;
  return {
    splat,
    plan,
    ...(mode === undefined
      ? {}
      : {
          window: {
            ...mode,
            ...(shows ? { pictures: drawn.pictures } : {}),
            ...(drawn?.images.length ? { images: drawn.images } : {}),
          },
        }),
    ...(drawn ? { drawn } : {}),
    sources,
    problems: [
      ...plan.problems,
      ...unplayed(plan, all),
      ...withFiles(splat, all, toldOnce(problems, problems)),
      ...(drawn?.problems ?? []),
    ],
  };
}

/** The family a script's "my family = {goblins}" names, at its top. */
export function familyNamed(
  splat: SplatScript,
  source: string,
): string | undefined {
  if (!MY_FAMILY.test(source)) return undefined;
  const { setup } = splat.parse(source, { owner: ownerOf("thing") });
  return setup.find(({ word }) => word === "my_family")?.args.id;
}

/** A line that begins "my family". */
const MY_FAMILY = /^[ \t]*my[ \t]+family\b/im;

/**
 * Gives each thing its family, from the top of its script. It is known
 * before the game starts, as the family's script is part of the thing's.
 */
function joinFamilies(splat: SplatScript, plan: Plan): void {
  const families = new Map(
    plan.families.map((family) => [scriptIdKey(family.id), family]),
  );
  for (const { things } of plan.levels)
    for (const thing of things) {
      const named = familyNamed(splat, thing.source);
      const family =
        named === undefined ? undefined : families.get(scriptIdKey(named));
      if (family) thing.family = family.id;
    }
}

/** What each family gives its members, as their scripts are read against it. */
function familyScopes(
  splat: SplatScript,
  { families }: Plan,
  sources: (name: string) => string | undefined,
): Map<string, NonNullable<ScriptScopes["family"]>> {
  return new Map(
    families.map(({ id, source }) => {
      const { words, rules } = splat.parse(source, {
        owner: ownerOf("thing"),
        sources,
        scopes: { isFamily: true },
      });
      return [
        scriptIdKey(id),
        {
          name: id,
          words,
          rules: new Set(rules.map(({ event }) => scriptRuleKey(event))),
          variables: scriptOwnVariables(splat, source),
        },
      ];
    }),
  );
}

/** Whom a script can name: every level, and the things where it runs. */
function idsFor(
  splat: SplatScript,
  { game, hero, window, levels, families }: Plan,
  from: Member | undefined,
): ScriptIds {
  const ids = new Map<string, ScriptIdEntry>();
  // What each family gives its members: its functions and its @variables.
  const given = new Map(
    families.map(({ id, source }) => [
      scriptIdKey(id),
      {
        words: scriptLearnedFunctions(splat, source),
        variables: scriptOwnVariables(splat, source),
      },
    ]),
  );
  const add = (member: Member, where: string, everywhere?: true) => {
    const key = scriptIdKey(member.id);
    // The game's and the hero's scripts run in every level, so for them two
    // things with one name aren't a mix-up.
    if (ids.has(key)) return;
    const words = scriptLearnedFunctions(splat, member.source);
    const variables = scriptOwnVariables(splat, member.source);
    // Its family's functions and @variables are its own too, where it has
    // none by the name.
    const its =
      member.family === undefined
        ? undefined
        : given.get(scriptIdKey(member.family));
    ids.set(key, {
      id: member.id,
      where: [where],
      owner: ownerOf(member.kind),
      words: [
        ...words,
        ...(its?.words ?? []).filter(
          ({ name }) => !words.some((word) => word.name === name),
        ),
      ],
      variables: [
        ...variables,
        ...(its?.variables ?? []).filter(
          ({ name }) => !variables.some((one) => one.name === name),
        ),
      ],
      type: { pointer: member.kind },
      ...(everywhere ? { everywhere } : {}),
    });
  };
  add(game, "the game");
  add(hero, "the hero");
  if (window) add(window, "the window");
  for (const level of levels) add(level, "a level", true);
  // Told as one: "all {goblins} wave".
  for (const { id } of families)
    if (!ids.has(scriptIdKey(id)))
      ids.set(scriptIdKey(id), {
        id,
        where: ["a family"],
        family: true,
        owner: ownerOf("thing"),
        words: given.get(scriptIdKey(id))!.words,
        type: { list: "thing" },
      });
  for (const level of levels) {
    const inside = from?.kind === "level" || from?.kind === "thing";
    if (inside && level !== from && !level.things.includes(from)) continue;
    for (const thing of level.things) add(thing, `the {${level.id}}`);
  }
  return ids;
}

/** The mode of a window whose script doesn't say. */
export const USUAL_MODE: Omit<Mode, "width" | "height"> = {
  columns: 16,
  rows: 12,
  tile: 32,
  perspective: "top-down",
};

/** The biggest a window opens, and the smallest, in dots. */
const MOST = { width: 1280, height: 800 };
const LEAST = { width: 160, height: 120 };

/**
 * How big a window opens for a grid: as the grid is, or smaller in the same
 * shape when that is more than most screens have.
 */
export function opensAt(columns: number, rows: number, tile: number) {
  let [width, height] = [columns * tile, rows * tile];
  if (width > MOST.width)
    [width, height] = [MOST.width, (height * MOST.width) / width];
  if (height > MOST.height)
    [width, height] = [(width * MOST.height) / height, MOST.height];
  return {
    width: Math.max(Math.floor(width), LEAST.width),
    height: Math.max(Math.floor(height), LEAST.height),
  };
}

/**
 * How the window's script lays the screen out: what the top of it writes
 * out, which the language reads before the game starts, and the usual for
 * the rest. What is wrong with how it says so is the language's to tell.
 */
function readMode(parsed: ParsedScript): Mode {
  const { columns, rows, tileSize, perspective, width, height } =
    scriptWindowOpening(parsed);
  const mode = {
    columns: columns ?? USUAL_MODE.columns,
    rows: rows ?? USUAL_MODE.rows,
    tile: tileSize ?? USUAL_MODE.tile,
    perspective: perspective ?? USUAL_MODE.perspective,
  };
  // A size written out at the top is the size the window opens, so that it
  // doesn't open at one size and jump to another.
  const opens = opensAt(mode.columns, mode.rows, mode.tile);
  return {
    ...mode,
    width: width ?? opens.width,
    height: height ?? opens.height,
  };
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
  family: "a family",
};

/**
 * A step for one kind of thing, written with an ID of another: "lock the
 * {lever}". The language says so for a @variable; this is for a written ID.
 */
function wrongKind(
  name: string,
  source: string,
  { rules, words }: ParsedScript,
  ids: ScriptIds | undefined,
): Problem[] {
  const problems: Problem[] = [];
  const lines = source.split("\n");
  for (const { body } of [...rules, ...words])
    eachScriptStatement(body, (statement) => {
      if (statement.type !== "command") return;
      const can = KINDS_FOR.get(statement.word);
      const { id } = statement.args;
      if (!can || typeof id !== "string" || variableOfScriptId(id)) return;
      const key = scriptIdKey(idParts(id)[0]);
      const entry = ids?.get(key);
      const type = entry?.type;
      const kind = entry?.family
        ? "family"
        : typeof type === "object" && "pointer" in type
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

/** A line that begins "my family", and the ID in it. */
const FAMILY_LINE = /^([ \t]*)my[ \t]+family\b[^{#\n]*(\{[^{}\n]*\})?/i;

/**
 * "Nothing in this game is called {goblins}", on a "my family" line: says
 * how a family is made.
 */
function noSuchFamily(source: string, problems: Problem[]): Problem[] {
  const lines = source.split("\n");
  return problems.map((problem) => {
    const id = FAMILY_LINE.exec(lines[problem.line - 1] ?? "")?.[2];
    if (problem.code !== "id.unknown" || id === undefined) return problem;
    const file = cleanFileName(id);
    return {
      ...problem,
      code: "terminal/no-such-family",
      message: `There is no family called ${id}. A family is a script in the families folder, like families/${file}.splatscript.`,
    };
  });
}

/** An ID as its file would be named: "Cave Goblins" is cave-goblins. */
const cleanFileName = (id: string) =>
  scriptIdKey(id).replace(/\s+/g, "-") || "goblins";

/**
 * "my family" where it can't be: in a rule, twice, in a family's own
 * script, or with the ID of something that isn't a family.
 */
function wrongFamily(
  name: string,
  source: string,
  { setup, rules, words }: ParsedScript,
  ids: ScriptIds | undefined,
  isFamily: boolean,
): Problem[] {
  if (!MY_FAMILY.test(source)) return [];
  const problems: Problem[] = [];
  const lines = source.split("\n");
  const wrong = (line: number, code: string, message: string) => {
    const written = lines[line - 1] ?? "";
    problems.push({
      script: name,
      line,
      start: written.length - written.trimStart().length,
      end: written.trimEnd().length,
      severity: "error",
      code: `terminal/${code}`,
      message,
    });
  };
  const joins = setup.filter(({ word }) => word === "my_family");
  for (const [at, { line, args }] of joins.entries()) {
    const entry = ids?.get(scriptIdKey(args.id ?? ""));
    const kind =
      typeof entry?.type === "object" && "pointer" in entry.type
        ? entry.type.pointer
        : undefined;
    if (isFamily)
      wrong(
        line,
        "family-in-family",
        "A family can't be in a family. Take this line out.",
      );
    else if (at > 0)
      wrong(
        line,
        "one-family",
        "A thing is in one family. Take one of these lines out.",
      );
    else if (entry && !entry.family)
      wrong(
        line,
        "not-a-family",
        `{${entry.id}} is ${KIND_NAMES[kind ?? ""] ?? "not a family"}, not a family. A family is a script in the families folder, like families/goblins.splatscript.`,
      );
  }
  for (const { body } of [...rules, ...words])
    eachScriptStatement(body, (statement) => {
      if (statement.type === "command" && statement.word === "my_family")
        wrong(
          statement.line,
          "family-at-top",
          `"my family" goes at the top of a script, above its rules and functions. A thing can't change its family while the game is played.`,
        );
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

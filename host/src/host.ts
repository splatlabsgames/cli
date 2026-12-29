/**
 * Reads and runs a script for the splatscript command. It keeps the game
 * between calls. It opens no files and prints nothing: it asks for
 * libraries, and hands back the lines to show.
 */
import {
  createSplatScript,
  SCRIPT_FEATURES,
  type ScriptFeature,
  scriptFileNameProblem,
  scriptFileUses,
  type SplatScript,
} from "@splatlabsgames/splat-script";
import {
  createScriptPlayer,
  type ScriptStage,
} from "@splatlabsgames/splat-script/player";

import type {
  FileAnswer,
  FileAsk,
  Going,
  GoOnRequest,
  Line,
  Need,
  Problem,
  Request,
  Response,
  ScriptFile,
  StartRequest,
} from "./messages";
import { SCRIPT_OWNER, TERMINAL } from "./vocabulary";

/** How long one call goes on starting new ticks, in milliseconds. */
const LONGEST_CALL = 50;
/** The seeds a game can have. */
const SEEDS = 0x7fff_ffff;

type Game = {
  stage: ScriptStage;
  /** What there is to show since the last call. */
  lines: Line[];
  /** The player's clock. */
  now: number;
  /** Files it asks for since the last call. */
  asks: FileAsk[];
  /** Files it waits for, by token, and what came of them. */
  files: Map<string, FileAnswer | undefined>;
};

export type Host = { ask(request: Request): Response };

export function createHost(): Host {
  let game: Game | undefined;
  return {
    ask(request) {
      switch (request.do) {
        case "check": {
          const read = readAll(request);
          return "is" in read
            ? read
            : { is: "checked", problems: withFiles(read) };
        }
        case "start": {
          const read = readAll(request);
          if ("is" in read) return read;
          const errors = read.problems.filter(isError);
          if (errors.length) return { is: "refused", problems: errors };
          game = startGame(read.splat, request);
          return { is: "going", lines: [], ticks: 0 };
        }
        case "go-on":
          return game
            ? goOn(game, request)
            : { is: "failed", why: "No script has started." };
        default:
          return { is: "failed", why: "That isn't a request." };
      }
    },
  };
}

const isError = ({ severity }: Problem) => severity === "error";

type ReadAll = {
  splat: SplatScript;
  problems: Problem[];
  /** The script and the libraries it uses. */
  all: ScriptFile[];
};

/**
 * What is wrong, with a warning for each file that is read and that no
 * script writes. Whether it is there, this side can't know.
 */
function withFiles({ splat, problems, all }: ReadAll): Problem[] {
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

/** Reads a script and every library it imports, or says which it needs. */
function readAll({ script, libraries, disable }: StartRequest): Need | ReadAll {
  const splat = createSplatScript(TERMINAL, {
    features: SCRIPT_FEATURES.filter(
      (feature: ScriptFeature) => !disable.includes(feature),
    ),
  });
  const wanted = new Set<string>();
  const missing = new Set<string>();
  const sources = (name: string) => {
    if (!Object.hasOwn(libraries, name)) missing.add(name);
    else if (libraries[name] !== null) wanted.add(name);
    return libraries[name] ?? undefined;
  };
  const problemsOf = (name: string, source: string): Problem[] =>
    splat
      .parse(source, { owner: SCRIPT_OWNER, sources })
      .problems.map(
        ({ line, start, end, severity, code, message, suggestion }) => ({
          script: name,
          line,
          start,
          end,
          severity,
          code,
          message,
          ...(suggestion === undefined ? {} : { suggestion }),
        }),
      );
  const problems = problemsOf(script.name, script.source);
  if (missing.size) return { is: "need", libraries: [...missing] };
  // What is wrong in a library is told there, and not on each line that
  // imports it. A circle of imports is wrong in none of them.
  const all = [
    ...problems,
    ...[...wanted].flatMap((name) => problemsOf(name, libraries[name]!)),
  ];
  const own = all.filter(
    ({ code }) =>
      code !== "import.has-errors" && code !== "import.library-stops",
  );
  return {
    splat,
    all: [
      script,
      ...[...wanted].map((name) => ({ name, source: libraries[name]! })),
    ],
    problems: own.some(isError) || !all.some(isError) ? own : problems,
  };
}

function startGame(
  splat: SplatScript,
  { script, libraries, seed, ticksPerSecond }: StartRequest,
): Game {
  const lines: Line[] = [];
  const asks: FileAsk[] = [];
  const files: Game["files"] = new Map();
  /** What came of a file, once it has. */
  const answer = (ask: FileAsk) => {
    const { token } = ask;
    const came = files.get(token);
    if (came) files.delete(token);
    else if (!files.has(token)) {
      files.set(token, undefined);
      asks.push(ask);
    }
    return came;
  };
  const player = createScriptPlayer(splat, {
    starts(turn) {
      if (turn.fresh) turn.fire("when_start");
    },
    steps: {
      say: (turn, { text = "" }) => {
        lines.push({ kind: "out", text: turn.filledIn(text) });
      },
    },
    ...(splat.features.has("import")
      ? { sources: (name: string) => libraries[name] ?? undefined }
      : {}),
    files: {
      read({ name, token }) {
        const came = answer({ name, token });
        return came?.problem === undefined ? came : { problem: came.problem };
      },
      write({ name, token, text }) {
        const came = answer({ name, token, text });
        if (!came) return undefined;
        return came.problem === undefined
          ? { written: true }
          : { problem: came.problem };
      },
    },
    exit() {
      // The stage has it, in `ended`.
    },
    // The engine's own clock is always UTC, so the time it is given is read
    // as if it were too.
    now: () => new Date(made.now),
    onError(error) {
      throw error;
    },
  });
  player.log.listen(({ text, said }) =>
    lines.push({ kind: said ? "out" : "note", text }),
  );
  const made: Game = {
    lines,
    asks,
    files,
    now: 0,
    stage: player.stage(
      [{ id: script.name, owner: SCRIPT_OWNER, source: script.source }],
      { ticksPerSecond, random: () => (Math.abs(seed) % SEEDS) / SEEDS },
    ),
  };
  return made;
}

function goOn(game: Game, { ticks, now, files }: GoOnRequest): Going {
  const { stage, lines } = game;
  game.now = now;
  for (const answer of files) game.files.set(answer.token, answer);
  const until = Date.now() + LONGEST_CALL;
  let done = 0;
  while (done < ticks && !stage.ended && !stage.idle) {
    stage.step();
    done += 1;
    if (game.asks.length || Date.now() > until) break;
  }
  const over = stage.ended ?? (stage.idle ? { code: 0 } : undefined);
  return {
    is: "going",
    lines: lines.splice(0),
    ticks: done,
    ...(game.asks.length ? { files: game.asks.splice(0) } : {}),
    ...(over ? { over } : {}),
  };
}

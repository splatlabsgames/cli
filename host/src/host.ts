/**
 * Reads and runs a script for the splatscript command. It keeps the game
 * between calls. It opens no files and prints nothing: it asks for
 * libraries, and hands back the lines to show.
 */
import {
  createSplatScript,
  SCRIPT_FEATURES,
  type ScriptFeature,
  type SplatScript,
} from "@splatlabsgames/splat-script";
import {
  createScriptPlayer,
  type ScriptStage,
} from "@splatlabsgames/splat-script/player";

import type {
  Going,
  GoOnRequest,
  Line,
  Need,
  Problem,
  Request,
  Response,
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
            : { is: "checked", problems: read.problems };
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

/** Reads a script and every library it imports, or says which it needs. */
function readAll({
  script,
  libraries,
  disable,
}: StartRequest): Need | { splat: SplatScript; problems: Problem[] } {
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
    problems: own.some(isError) || !all.some(isError) ? own : problems,
  };
}

function startGame(
  splat: SplatScript,
  { script, libraries, seed, ticksPerSecond }: StartRequest,
): Game {
  const lines: Line[] = [];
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
    now: 0,
    stage: player.stage(
      [{ id: script.name, owner: SCRIPT_OWNER, source: script.source }],
      { ticksPerSecond, random: () => (Math.abs(seed) % SEEDS) / SEEDS },
    ),
  };
  return made;
}

function goOn(game: Game, { ticks, now }: GoOnRequest): Going {
  const { stage, lines } = game;
  game.now = now;
  const until = Date.now() + LONGEST_CALL;
  let done = 0;
  while (done < ticks && !stage.ended && !stage.idle) {
    stage.step();
    done += 1;
    if (Date.now() > until) break;
  }
  const over = stage.ended ?? (stage.idle ? { code: 0 } : undefined);
  return {
    is: "going",
    lines: lines.splice(0),
    ticks: done,
    ...(over ? { over } : {}),
  };
}

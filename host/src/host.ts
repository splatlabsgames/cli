/**
 * Answers the splat command: reads scripts, and plays them. It keeps
 * the game between calls. It opens no files and prints nothing: it asks for
 * libraries, and hands back the lines to show.
 */
import { scriptIdKey } from "@splatlabsgames/splat-script";

import { formatFile } from "./format";
import { type Game, playFolder, playScript, readKept } from "./game";
import type {
  Need,
  Problem,
  Request,
  Response,
  StartRequest,
} from "./messages";
import { isError, type Read, readFolder, readScript } from "./reading";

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
          const errors = [...read.problems, ...noLevel(read, request)].filter(
            isError,
          );
          if (errors.length) return { is: "refused", problems: errors };
          const started = startGame(read, request);
          if (!started) return { is: "changed" };
          game = started;
          return {
            is: "going",
            lines: [],
            ticks: 0,
            ...(read.window ? { window: read.window } : {}),
            ...(usesCursor(request) ? { cursor: true } : {}),
          };
        }
        case "test": {
          if (!request.script)
            return {
              is: "failed",
              why: "Only a script by itself can be tested so far.",
            };
          const read = readAll(request);
          if ("is" in read) return read;
          const errors = read.problems.filter(isError);
          if (errors.length) return { is: "refused", problems: errors };
          const { seed, ticksPerSecond, debug = false } = request;
          game = playScript(read.splat, read.script!, {
            sources: read.sources,
            seed,
            ticksPerSecond,
            debug,
            testing: true,
          });
          return { is: "going", lines: [], ticks: 0 };
        }
        case "go-on":
          return game
            ? game.goOn(request)
            : { is: "failed", why: "No script has started." };
        case "keep":
          return game
            ? { is: "kept", text: game.keep() }
            : { is: "failed", why: "No script has started." };
        case "format":
          return { is: "formatted", source: formatFile(request.source) };
        default:
          return { is: "failed", why: "That isn't a request." };
      }
    },
  };
}

function readAll(request: StartRequest): Need | Read {
  return request.script
    ? readScript(request.script, request)
    : readFolder(request);
}

/** Whether any of the scripts reads or moves the cursor. */
function usesCursor({ script, folder, libraries }: StartRequest): boolean {
  return [
    script?.source,
    ...(folder?.scripts ?? []).map(({ source }) => source),
    ...Object.values(libraries),
  ].some((source) => /\bterminal\s+cursor\b/i.test(source ?? ""));
}

/** The level to begin at isn't one of the game's. */
function noLevel({ plan }: Read, { level }: StartRequest): Problem[] {
  if (level === undefined || findLevel(plan, level) !== undefined) return [];
  const names = plan?.levels.map(({ id }) => id).join(", ");
  return [
    {
      script: "",
      path: "",
      line: 0,
      start: 0,
      end: 0,
      severity: "error",
      code: "terminal/no-such-level",
      message: `There is no level called "${level}". ${names ? `The levels are: ${names}.` : "This game has none."}`,
    },
  ];
}

const findLevel = (plan: Read["plan"], level: string) =>
  plan?.levels.find(
    ({ id }) => scriptIdKey(id) === scriptIdKey(level.replace(/[-_]/g, " ")),
  )?.ref;

/** Undefined when the kept game can't be gone on with. */
function startGame(
  { splat, plan, script, sources, window }: Read,
  request: StartRequest,
): Game | undefined {
  const { seed, ticksPerSecond, debug = false, level, kept } = request;
  const options = {
    sources,
    seed,
    ticksPerSecond,
    debug,
    cursor: usesCursor(request),
    ...(level === undefined ? {} : { level: findLevel(plan, level) }),
    ...(window ? { window } : {}),
  };
  if (!plan) return playScript(splat, script!, options);
  if (kept === undefined) return playFolder(splat, plan, options);
  const before = readKept(kept, plan);
  return before && playFolder(splat, plan, options, before);
}

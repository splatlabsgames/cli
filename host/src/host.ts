/**
 * Answers the splat command: reads scripts, and plays them. It keeps
 * the game between calls. It opens no files and prints nothing: it asks for
 * libraries, and hands back the lines to show.
 */
import { scriptIdKey } from "@splatlabsgames/splat-script";

import { formatFile } from "./format";
import { type Game, playFolder, playScript, readKept, test } from "./game";
import type {
  Need,
  Problem,
  Request,
  Response,
  StartRequest,
} from "./messages";
import { isError, type Read, readFolder, readScript } from "./reading";
import { hasTest, readSubject, type Subject, subjectsOf } from "./testing";
import { ownerOf, WORDS_AS_DATA } from "./vocabulary";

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
          const read = readAll(request);
          if ("is" in read) return read;
          const errors = read.problems.filter(isError);
          if (errors.length)
            return {
              is: "refused",
              problems: errors,
              ...(hasTests(read, request.only) ? {} : { untested: true }),
            };
          const { seed, ticksPerSecond, debug = false, line } = request;
          const file = request.only?.[0] ?? request.script?.name;
          const options = {
            sources: read.sources,
            seed,
            ticksPerSecond,
            debug,
            testing: true,
            ...(line === undefined || file === undefined
              ? {}
              : { at: { file, line } }),
            // No window is opened, but its script is there for the others.
            ...(read.window ? { window: read.window } : {}),
            ...(read.drawn ? { drawn: read.drawn } : {}),
          };
          game = test(
            read.splat,
            read.plan ?? read.script!,
            options,
            request.only,
          );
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
        case "words":
          return { is: "words", vocabulary: WORDS_AS_DATA };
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

/** Whether a script that was read has a test, or any of a game's that are named. */
function hasTests(
  { splat, plan, script, sources }: Read,
  only?: readonly string[],
): boolean {
  const has = (subject: Omit<Subject, "ref">) =>
    hasTest(readSubject(splat, subject, sources));
  return plan
    ? subjectsOf(plan, only).some(has)
    : has({ file: script!.name, ...script!, owner: ownerOf("script") });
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
  { splat, plan, script, sources, window, drawn }: Read,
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
    ...(drawn ? { drawn } : {}),
  };
  if (!plan) return playScript(splat, script!, options);
  if (kept === undefined) return playFolder(splat, plan, options);
  const before = readKept(kept, plan);
  return before && playFolder(splat, plan, options, before);
}

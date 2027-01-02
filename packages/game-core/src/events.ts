/**
 * What happens in a game as events: the ones `splat run --json` writes, which
 * a page that plays a game is told too. The keys are in the order the Go
 * program writes them in (internal/run/report.go), so a line reads the same
 * whoever made it.
 */
import { clean } from "./clean";
import type {
  Ask,
  AskEvent,
  EndEvent,
  Going,
  Line,
  Over,
  Problem,
  ProblemEvent,
  ShownEvent,
  Text,
} from "./messages";

const textOf = ({ text, parts }: Pick<Line, "text" | "parts">): Text => ({
  text: clean(text),
  ...(parts?.length
    ? {
        parts: parts.map(({ text, color }) => ({
          text: clean(text),
          ...(color ? { color } : {}),
        })),
      }
    : {}),
});

/** Some lines as events. Moving the cursor is none: there is no terminal. */
export const linesShown = (lines: readonly Line[]): ShownEvent[] =>
  lines.flatMap((line): ShownEvent[] =>
    line.kind === "clear"
      ? [{ is: "clear" }]
      : line.kind === "cursor"
        ? []
        : [{ is: "line", kind: line.kind, ...textOf(line) }],
  );

export const askShown = ({ prompt, lines, wrong, choices }: Ask): AskEvent => ({
  is: "ask",
  prompt: clean(prompt),
  lines: lines.map(textOf),
  ...(wrong ? { wrong: clean(wrong) } : {}),
  ...(choices?.length
    ? {
        choices: choices.map(({ answer, ...words }) => ({
          ...textOf(words),
          answer: clean(answer),
        })),
      }
    : {}),
});

/**
 * What an answer shows. `asked`: its question was an event already, and is
 * none again.
 */
export const shownBy = (
  { lines, ask }: Pick<Going, "lines" | "ask">,
  asked: boolean,
): ShownEvent[] => [
  ...linesShown(lines),
  ...(ask && !asked ? [askShown(ask)] : []),
];

/** Something about the game that isn't the game's own. */
export const noteShown = (text: string): ShownEvent => ({
  is: "line",
  kind: "note",
  text: clean(text),
});

/** A problem, in the file with this name. */
export const problemTold = (
  file: string,
  { line, start, end, severity, code, message, suggestion }: Problem,
): ProblemEvent => ({
  is: "problem",
  file,
  ...(line > 0 ? { line, column: start + 1, endColumn: end + 1 } : {}),
  severity,
  ...(code ? { code } : {}),
  message,
  ...(suggestion ? { suggestion } : {}),
});

/** The last event: how it ended, or that it was stopped. */
export const endTold = (
  code: number,
  over: Over | undefined,
  stopped: boolean,
): EndEvent => ({
  is: "end",
  code,
  ...(over?.words ? { words: clean(over.words) } : {}),
  ...(over?.ended ? { ended: true } : {}),
  ...(stopped ? { stopped: true } : {}),
});

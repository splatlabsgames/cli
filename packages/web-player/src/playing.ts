/**
 * What a player shows of a game, worked out from the game's events. There is
 * nothing of a page in here.
 */
import type { AskEvent, GameEvent, Text } from "@splatscript/game-core";

import { trimmed } from "./long";

/** What is asked: its prompt, its own lines, and why the last answer wouldn't do. */
export type Ask = Omit<AskEvent, "is">;

/**
 * What a player is told: the game's events, and two of the player's own. A
 * game never says `answer`, so whoever takes the answer does.
 */
export type PlayEvent =
  | GameEvent
  /** What the player typed, to show after what was asked. */
  | { is: "answer"; text: string }
  /** Lines came faster than they could be shown, and some weren't. */
  | { is: "left-out"; count: number };

export type Line = Text & {
  id: number;
  /** It was typed by the player, or said by what plays the game. */
  from?: "player" | "studio";
};

export type Playing = {
  lines: readonly Line[];
  /** How many went, as there were too many. */
  gone: number;
  nextId: number;
  /** What is asked now. Null: nothing is. */
  ask: Ask | null;
  isOver: boolean;
  /** What the game ended with. "": nothing, or it isn't over. */
  lastWords: string;
};

export const NOTHING: Playing = {
  lines: [],
  gone: 0,
  nextId: 1,
  ask: null,
  isOver: false,
  lastWords: "",
};

/** A problem as a terminal has it: where it is, then what it is. */
const problemLine = ({
  file,
  line,
  column,
  severity,
  message,
}: Extract<GameEvent, { is: "problem" }>) =>
  `${line ? `${file}:${line}:${column}` : file}: ${severity}: ${message}`;

export function after(before: Playing, events: readonly PlayEvent[]): Playing {
  let { nextId, ask, isOver, lastWords } = before;
  let lines = [...before.lines];
  const add = (line: Omit<Line, "id">) => lines.push({ ...line, id: nextId++ });
  for (const event of events) {
    switch (event.is) {
      case "start":
        [lines, ask, isOver, lastWords] = [[], null, false, ""];
        break;
      case "clear":
        lines = [];
        break;
      case "line":
        add({ text: event.text, parts: event.parts });
        break;
      case "left-out":
        add({ text: "Some lines were left out.", from: "studio" });
        break;
      case "ask":
        ask = event;
        break;
      case "answer":
        // As a terminal has it: after what it was asked with.
        add({ text: `${ask?.prompt ?? "> "}${event.text}`, from: "player" });
        ask = null;
        break;
      case "problem":
        add({ text: problemLine(event), from: "studio" });
        break;
      case "error":
        add({ text: event.message, from: "studio" });
        break;
      case "end":
        lastWords = event.words ?? "";
        if (event.words) add({ text: event.words });
        add({
          text: event.stopped ? "Stopped." : "The game is over.",
          from: "studio",
        });
        [ask, isOver] = [null, true];
        break;
    }
  }
  return { ...trimmed(lines, before.gone), nextId, ask, isOver, lastWords };
}

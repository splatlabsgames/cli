/** What a play window shows. There is nothing of a page in here. */
import type { Ask, StudioEvent, Text } from "./backend";
import { trimmed } from "./long";

export type Line = Text & {
  id: number;
  /** It was typed by the player, or said by Studio. */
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
};

export const NOTHING: Playing = {
  lines: [],
  gone: 0,
  nextId: 1,
  ask: null,
  isOver: false,
};

export function after(
  before: Playing,
  events: readonly StudioEvent[],
): Playing {
  let { nextId, ask, isOver } = before;
  let lines = [...before.lines];
  const add = (line: Omit<Line, "id">) => lines.push({ ...line, id: nextId++ });
  for (const event of events) {
    switch (event.is) {
      case "start":
        [lines, ask, isOver] = [[], null, false];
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
      case "end":
        if (event.words) add({ text: event.words });
        add({
          text: event.stopped ? "Stopped." : "The game is over.",
          from: "studio",
        });
        [ask, isOver] = [null, true];
        break;
    }
  }
  return { ...trimmed(lines, before.gone), nextId, ask, isOver };
}

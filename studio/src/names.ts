/**
 * What a kid types, as the name of a file, and what a new script begins with.
 * Whether a name will do is Go's to say (internal/files/studio.go).
 */
import type { Cell } from "../../packages/game-core/src/level";
import { ENDING } from "./game-tree";

/** A name as the file of a script has it: "Rat King" is rat-king. */
export const scriptName = (typed: string) =>
  typed.trim().toLowerCase().replace(/\s+/g, "-");

/** A file's whole name, as it is typed in file view. */
export function fileName(typed: string) {
  const name = typed.trim();
  return !name || name.includes(".") ? name : name + ENDING;
}

export type Thing = "level" | "thing" | "family" | "helper" | "hero" | "window";

/** Where something new goes. `level` is the folder of a thing's level. */
export function newPath(what: Thing, typed: string, level = "") {
  const name = scriptName(typed);
  const file = {
    level: `levels/${name}/level`,
    thing: `${level}/${name}`,
    family: `families/${name}`,
    helper: name,
    hero: "hero",
    window: "window",
  }[what];
  return file + ENDING;
}

/**
 * What a new script begins with. `splat format` has nothing to change in it.
 * `cell` is where a thing is on its level's map, in a game with a window.
 */
export function newText(what: Thing, typed: string, game: string, cell?: Cell) {
  const name = typed.trim().replace(/\s+/g, " ");
  // A game that was copied from somewhere can be called anything.
  const title = game.replace(/["\\{}]/g, "");
  switch (what) {
    case "level":
      return `my name = "${name}"\n\nwhen any {Heroes} enters\n  say "You are in ${name}."\nend\n`;
    case "thing":
      return `my name = "${name}"\n${cell ? `my column = ${cell.column}\nmy row = ${cell.row}\n` : ""}\nwhen the {Hero} looks at me\n  say "You see ${name}."\nend\n`;
    case "hero":
      return "my health = 5\n";
    case "window":
      return `my title = "${title}"\nmy columns = 16\nmy rows = 12\n`;
    default:
      return "";
  }
}

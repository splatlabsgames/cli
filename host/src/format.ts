/**
 * A script's file laid out the standard way, for `splat format`. The
 * formatter is Splat Script's own, the one Splat Labs has too. This only
 * makes a file of what it gives.
 */
import type { SplatScript } from "@splatlabsgames/splat-script";

import { languageFor } from "./reading";
import { ANYONE } from "./vocabulary";

let splat: SplatScript | undefined;

/**
 * The script as its file should be. It is read as anyone's, as a library
 * is: where a file is doesn't change how its lines go, so a script formats
 * the same in a game and by itself. A file ends with a new line, and one
 * with nothing in it stays empty.
 */
export function formatFile(source: string): string {
  splat ??= languageFor([]);
  const text = splat.format(source, ANYONE);
  return text === "" ? "" : `${text}\n`;
}

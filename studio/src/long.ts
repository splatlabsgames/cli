/**
 * A long list of lines: a script can say things for ever. It is drawn in
 * blocks, so that the web view can pass over what is out of sight.
 */

/** The most lines that are kept. The newest stay. */
export const MOST = 5000;

/** How many lines are drawn as one block. */
export const BLOCK = 100;

/**
 * A list without what is too much, and how many went from it in all. Whole
 * blocks go, so that the lines of the others stay together.
 */
export function trimmed<Line>(lines: Line[], gone: number) {
  const over = lines.length - MOST;
  if (over <= 0) return { lines, gone };
  const go = Math.ceil(over / BLOCK) * BLOCK;
  return { lines: lines.slice(go), gone: gone + go };
}

/** The list in blocks. A block keeps its key when older ones go. */
export function blocksOf<Line>(lines: readonly Line[], gone: number) {
  const blocks: { key: number; lines: readonly Line[] }[] = [];
  for (let at = 0; at < lines.length; at += BLOCK)
    blocks.push({ key: gone + at, lines: lines.slice(at, at + BLOCK) });
  return blocks;
}

/** Whether two blocks have the very same lines. */
export const isSame = <Line>(one: readonly Line[], other: readonly Line[]) =>
  one.length === other.length && one.every((line, at) => line === other[at]);

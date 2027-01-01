import { memo, type ReactNode } from "react";

import { blocksOf, isSame } from "./long";

type Draw<Line> = (line: Line) => ReactNode;

const Block = memo(
  function Block({
    lines,
    draw,
  }: {
    lines: readonly unknown[];
    draw: Draw<unknown>;
  }) {
    return <div className="splat-studio-block">{lines.map(draw)}</div>;
  },
  (one, other) => one.draw === other.draw && isSame(one.lines, other.lines),
);

/** Many lines. `draw` has to stay the same one, or all is drawn again. */
export function LongList<Line>({
  lines,
  gone,
  draw,
}: {
  lines: readonly Line[];
  /** How many went before the first one. */
  gone: number;
  draw: Draw<Line>;
}) {
  return blocksOf(lines, gone).map(({ key, lines }) => (
    <Block key={key} lines={lines} draw={draw as Draw<unknown>} />
  ));
}

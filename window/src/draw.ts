/**
 * What a game's window shows, drawn on a canvas. The window itself draws with
 * this (main.ts), and so does Splat Studio, to show the same.
 */
import type { Frame, Mode } from "../../host/src/messages";

// A background is a color as CSS writes it: a name, or a code like
// "#ff0000". The command has checked it, and this is checked again here.
const COLOR = /^(?:[a-z]+|#[0-9a-f]{3,8})$/;
/** What shows until a script sets one. */
const BARE = "#1f222a";
/** Around the grid, where the window isn't its shape. */
const BARS = "#000";

/** The part of a mode that says how the grid is. */
export type Laid = Pick<Mode, "columns" | "rows" | "tile">;

/** Where the grid was drawn, in the canvas's own dots. */
export type Grid = { left: number; top: number; cell: number };

/**
 * Draws a window that is `width` by `height` dots. Without a mode it is only
 * dark. `cells`: the edges of the cells show, as with --debug.
 */
export function drawWindow(
  pen: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: Laid | undefined,
  frame: Pick<Frame, "background">,
  cells: boolean,
): Grid | undefined {
  pen.fillStyle = BARS;
  pen.fillRect(0, 0, width, height);
  if (!mode) return undefined;
  // The grid is made to fit the window, and keeps its shape.
  const across = mode.columns * mode.tile;
  const down = mode.rows * mode.tile;
  const scale = Math.min(width / across, height / down);
  const left = Math.round((width - across * scale) / 2);
  const top = Math.round((height - down * scale) / 2);
  const cell = mode.tile * scale;
  const background = String(frame.background);
  pen.fillStyle = BARE;
  pen.fillRect(left, top, across * scale, down * scale);
  if (COLOR.test(background)) {
    // (A color the web view doesn't know leaves the pen as it was.)
    pen.fillStyle = background;
    pen.fillRect(left, top, across * scale, down * scale);
  }
  if (cells) {
    pen.strokeStyle = "rgba(255, 255, 255, 0.25)";
    pen.lineWidth = 1;
    pen.beginPath();
    for (let column = 0; column <= mode.columns; column += 1) {
      const x = Math.round(left + column * cell) + 0.5;
      pen.moveTo(x, top);
      pen.lineTo(x, top + down * scale);
    }
    for (let row = 0; row <= mode.rows; row += 1) {
      const y = Math.round(top + row * cell) + 0.5;
      pen.moveTo(left, y);
      pen.lineTo(left + across * scale, y);
    }
    pen.stroke();
  }
  return { left, top, cell };
}

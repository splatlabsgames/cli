/**
 * What a game's window shows, drawn on a canvas. The command's own window
 * draws with this, and so do Splat Studio and a page that plays a game, to
 * show the same. Nothing in here needs React, or a page: a program with a
 * canvas of another kind can draw with it too.
 */
import type { Frame, Mode, Picture } from "@splatscript/game-core";

// A background is a color as CSS writes it: a name, or a code like
// "#ff0000". The command has checked it, and this is checked again here.
const COLOR = /^(?:[a-z]+|#[0-9a-f]{3,8})$/;
/** What shows until a script sets one. */
const BARE = "#1f222a";
/** Around the grid, where the window isn't its shape. */
const BARS = "#000";

/** A cell of a level with nothing in it. */
const EMPTY = ".";

/** The part of a mode that says how the grid is, and what its pictures are. */
export type Laid = Pick<Mode, "columns" | "rows" | "tile"> &
  Pick<Partial<Mode>, "pictures">;

/** The part of a frame that is drawn. */
export type Seen = Pick<Frame, "background"> &
  Pick<Partial<Frame>, "level" | "things">;

/**
 * What draws: a canvas's 2D context, or anything with these parts of one,
 * such as the context of a canvas library that a server has. `Drawn` is what
 * it can draw as a picture: for a page's canvas an image, a bitmap or another
 * canvas.
 */
export type Pen<Drawn = CanvasImageSource> = {
  /** A color, as CSS writes it. */
  fillStyle: string | object;
  strokeStyle: string | object;
  lineWidth: number;
  imageSmoothingEnabled: boolean;
  fillRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  rect(x: number, y: number, width: number, height: number): void;
  stroke(): void;
  clip(): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  /** Clockwise, in radians. */
  rotate(turn: number): void;
  /** All of a picture, this big. */
  drawImage(
    picture: Drawn,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  /** A part of a picture: where it is in the picture, then where it goes. */
  drawImage(
    picture: Drawn,
    fromX: number,
    fromY: number,
    fromWidth: number,
    fromHeight: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
};

/**
 * The picture in a file of the game's, once it is there to draw: until then,
 * and for one that can't be read, nothing.
 */
export type Pictures<Drawn = CanvasImageSource> = (
  file: string,
) => Drawn | undefined;

/** Where the grid was drawn, in the canvas's own dots. */
export type Grid = { left: number; top: number; cell: number };

/**
 * How big a picture is, in its own dots: an image's `naturalWidth` and
 * `naturalHeight`, and anything else's `width` and `height`. Undefined: it
 * has no size.
 */
export function ownSize(picture: object) {
  const { naturalWidth, naturalHeight, width, height } = picture as {
    naturalWidth?: unknown;
    naturalHeight?: unknown;
    width?: unknown;
    height?: unknown;
  };
  const across = Number(naturalWidth ?? width);
  const down = Number(naturalHeight ?? height);
  return across > 0 && down > 0 ? { width: across, height: down } : undefined;
}

/**
 * A picture of the game's own as one in a cell: a cell wide, and as high as
 * its shape makes it.
 */
function asCell(picture: object): Picture | undefined {
  const own = ownSize(picture);
  return own && { ...own, cell: own.width };
}

/**
 * Draws a window that is `width` by `height` dots. Without a mode it is only
 * dark. `cells`: the edges of the cells show, as with --debug. `pictures`
 * gives the game's pictures: without it, none is drawn.
 */
export function drawWindow<Drawn extends object = CanvasImageSource>(
  pen: Pen<Drawn>,
  width: number,
  height: number,
  mode: Laid | undefined,
  frame: Seen,
  cells: boolean,
  pictures: Pictures<Drawn> = () => undefined,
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
  drawLevel(pen, mode, frame, { left, top, cell }, pictures);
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

/**
 * Draws the level and the things in it: the ground, then what is on top of
 * it, then the game's own pictures, then the things in the order the frame
 * has them. Only the cells the window has are drawn, so a bigger level shows
 * its top left part.
 */
function drawLevel<Drawn extends object>(
  pen: Pen<Drawn>,
  mode: Laid,
  { level, things }: Seen,
  grid: Grid,
  pictures: Pictures<Drawn>,
) {
  if (!level && !things?.length) return;
  const sizes: Readonly<Record<string, Picture>> = mode.pictures ?? {};
  /** Draws a file's picture in a cell, counted from 1 at the top left. */
  const put = (file: string | undefined, column: number, row: number) => {
    if (file === undefined) return;
    if (column < 1 || row < 1 || column > mode.columns || row > mode.rows)
      return;
    const picture = pictures(file);
    if (!picture) return;
    const size = Object.hasOwn(sizes, file) ? sizes[file]! : asCell(picture);
    if (!size || !(size.cell > 0)) return;
    const scale = grid.cell / size.cell;
    const wide = size.width * scale;
    const high = size.height * scale;
    // One that is bigger than a cell stands on the cell's bottom edge, with
    // as much of it on either side.
    const x = grid.left + (column - 0.5) * grid.cell - wide / 2;
    const y = grid.top + row * grid.cell - high;
    // (A picture of the game's own is smoothed when it is made smaller.)
    pen.imageSmoothingEnabled = Object.hasOwn(sizes, file)
      ? size.smooth === true
      : grid.cell < size.width;
    // The first picture in the file is the one that shows. The edges are on
    // whole dots, so that cells side by side leave no gap.
    pen.drawImage(
      picture,
      0,
      0,
      size.width,
      size.height,
      Math.round(x),
      Math.round(y),
      Math.round(x + wide) - Math.round(x),
      Math.round(y + high) - Math.round(y),
    );
  };
  pen.save();
  // Nothing is drawn past the edges of the grid.
  pen.beginPath();
  pen.rect(
    grid.left,
    grid.top,
    mode.columns * grid.cell,
    mode.rows * grid.cell,
  );
  pen.clip();
  for (const rows of level ? [level.ground, level.top] : [])
    for (const [row, line] of rows.slice(0, mode.rows).entries())
      for (const [column, character] of [...String(line)]
        .slice(0, mode.columns)
        .entries())
        if (character !== EMPTY && Object.hasOwn(level!.key, character))
          put(level!.key[character], column + 1, row + 1);
  // A picture of the game's own is anywhere, of any size, and turned about
  // its middle. Its own shape says how high it is.
  // (Each is read by its fields: a list of them here would put the word
  // "file" and a colon in the page, which the command's tests keep out of it.)
  for (const image of level?.images ?? []) {
    const picture = pictures(image.file);
    const own = picture && ownSize(picture);
    if (!picture || !own || !(image.width > 0)) continue;
    const wide = image.width * grid.cell;
    const high = (wide * own.height) / own.width;
    pen.save();
    pen.translate(
      grid.left + (image.column - 0.5) * grid.cell,
      grid.top + (image.row - 0.5) * grid.cell,
    );
    pen.rotate((image.turn * Math.PI) / 180);
    // One that is made bigger keeps its sharp dots, and one that is made
    // smaller is smoothed.
    pen.imageSmoothingEnabled = wide < own.width;
    pen.drawImage(picture, -wide / 2, -high / 2, wide, high);
    pen.restore();
  }
  for (const { picture, column, row } of things ?? [])
    put(picture, column, row);
  pen.restore();
}

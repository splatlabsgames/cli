import assert from "node:assert/strict";
import { test } from "node:test";

import type { Frame, Mode } from "../../packages/game-core/src/messages";
import { drawWindow } from "../../window/src/draw";

/** A pen that keeps what it was asked to draw, and draws nothing. */
function pen() {
  const drawn: {
    file: string;
    at: number[];
    smooth: boolean;
    /** Where the pen was moved to, and how far it was turned. */
    moved?: number[];
  }[] = [];
  const clips: number[][] = [];
  let moved: number[] | undefined;
  const made = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    imageSmoothingEnabled: true,
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    save() {},
    restore() {
      moved = undefined;
    },
    clip() {},
    translate(x: number, y: number) {
      moved = [x, y];
    },
    rotate(turn: number) {
      moved!.push(Math.round((turn * 180) / Math.PI));
    },
    rect: (...at: number[]) => clips.push(at),
    drawImage: (picture: { file: string }, ...at: number[]) =>
      drawn.push({
        file: picture.file,
        at,
        smooth: made.imageSmoothingEnabled,
        ...(moved ? { moved } : {}),
      }),
  };
  return { pen: made as unknown as CanvasRenderingContext2D, drawn, clips };
}

/**
 * Every picture is there to draw, but "late" and "none". One of the
 * game's own is 64 dots by 32.
 */
const pictures = (file: string) =>
  /late|none/.test(file)
    ? undefined
    : ({
        file,
        ...(file.startsWith("images/")
          ? { naturalWidth: 64, naturalHeight: 32 }
          : {}),
      } as unknown as CanvasImageSource);

const mode: Pick<Mode, "columns" | "rows" | "tile" | "pictures"> = {
  columns: 4,
  rows: 3,
  tile: 16,
  pictures: {
    "grass.png": { width: 16, height: 16, cell: 16 },
    "tree.png": { width: 32, height: 48, cell: 16, smooth: true },
    "late.png": { width: 16, height: 16, cell: 16 },
  },
};

const frame: Pick<Frame, "background" | "level" | "things"> = {
  background: "black",
  level: {
    key: { g: "grass.png", t: "tree.png", l: "late.png", x: "none.png" },
    ground: ["g..gg", "....", "....", "g..."],
    top: ["....", ".t..", "l.x.", "...."],
  },
  things: [
    { picture: "grass.png", column: 2, row: 3 },
    { picture: "grass.png", column: 5, row: 1 },
    { picture: "grass.png", column: 0, row: 1 },
    { picture: "none.png", column: 1, row: 1 },
  ],
};

test("a level is drawn from the ground up, and only in the window's cells", () => {
  const { pen: made, drawn, clips } = pen();
  // Twice the size of the grid, and wider: the grid is in the middle.
  const grid = drawWindow(made, 168, 96, mode, frame, false, pictures);
  assert.deepEqual(grid, { left: 20, top: 0, cell: 32 });
  assert.deepEqual(clips, [[20, 0, 128, 96]]);
  assert.deepEqual(drawn, [
    // The ground: the first and fourth cells of the top row. The fifth
    // column and the fourth row are past the window's.
    { file: "grass.png", at: [0, 0, 16, 16, 20, 0, 32, 32], smooth: false },
    { file: "grass.png", at: [0, 0, 16, 16, 116, 0, 32, 32], smooth: false },
    // On top: a tree two cells wide and three high, on the bottom edge of
    // the second row's second cell, and as far to each side.
    { file: "tree.png", at: [0, 0, 32, 48, 36, -32, 64, 96], smooth: true },
    // Then the things.
    { file: "grass.png", at: [0, 0, 16, 16, 52, 64, 32, 32], smooth: false },
  ]);
});

test("a plain picture in a cell or on a thing is a cell wide", () => {
  const { pen: made, drawn } = pen();
  drawWindow(
    made,
    128,
    96,
    mode,
    {
      background: "",
      level: {
        key: { c: "images/cat.png" },
        ground: [".c..", "....", "...."],
        top: ["....", "....", "...."],
      },
      things: [{ picture: "images/cat.png", column: 3, row: 2 }],
    },
    false,
    pictures,
  );
  // Twice as wide as high, it stands on the bottom edge of its cell. It is
  // made smaller, so its edges are soft.
  assert.deepEqual(drawn, [
    {
      file: "images/cat.png",
      at: [0, 0, 64, 32, 32, 16, 32, 16],
      smooth: true,
    },
    {
      file: "images/cat.png",
      at: [0, 0, 64, 32, 64, 48, 32, 16],
      smooth: true,
    },
  ]);
});

test("the game's own pictures are over the scenery and under the things", () => {
  const { pen: made, drawn } = pen();
  const image = { column: 2, row: 1.5, width: 1, turn: 0 };
  drawWindow(
    made,
    128,
    96,
    mode,
    {
      background: "black",
      level: {
        key: { g: "grass.png" },
        ground: ["g..."],
        top: [".g.."],
        images: [
          // Half as big as it is: two cells of 32 dots across are 64.
          { ...image, file: "images/cat.png", width: 1 },
          // Twice as big, and turned. Its middle is between two rows.
          { file: "images/cat.png", column: 3.5, row: 2, width: 4, turn: 90 },
          { ...image, file: "images/late.png" },
          { ...image, file: "images/cat.png", width: 0 },
        ],
      },
      things: [{ picture: "grass.png", column: 1, row: 1 }],
    },
    false,
    pictures,
  );
  assert.deepEqual(
    drawn.map(({ file, moved, at, smooth }) => ({ file, moved, at, smooth })),
    [
      {
        file: "grass.png",
        moved: undefined,
        at: [0, 0, 16, 16, 0, 0, 32, 32],
        smooth: false,
      },
      {
        file: "grass.png",
        moved: undefined,
        at: [0, 0, 16, 16, 32, 0, 32, 32],
        smooth: false,
      },
      // The middle of column 2 and the edge under row 1.
      {
        file: "images/cat.png",
        moved: [48, 32, 0],
        at: [-16, -8, 32, 16],
        smooth: true,
      },
      {
        file: "images/cat.png",
        moved: [96, 48, 90],
        at: [-64, -32, 128, 64],
        smooth: false,
      },
      {
        file: "grass.png",
        moved: undefined,
        at: [0, 0, 16, 16, 0, 0, 32, 32],
        smooth: false,
      },
    ],
  );
});

test("without its pictures a window is drawn as before", () => {
  const { pen: made, drawn } = pen();
  assert.deepEqual(drawWindow(made, 64, 48, mode, frame, true), {
    left: 0,
    top: 0,
    cell: 16,
  });
  assert.deepEqual(drawn, []);
  assert.equal(drawWindow(made, 64, 48, undefined, frame, true), undefined);
});

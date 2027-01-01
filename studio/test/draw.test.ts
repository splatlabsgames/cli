import assert from "node:assert/strict";
import { test } from "node:test";

import type { Frame, Mode } from "../../host/src/messages";
import { drawWindow } from "../../window/src/draw";

/** A pen that keeps what it was asked to draw, and draws nothing. */
function pen() {
  const drawn: { file: string; at: number[]; smooth: boolean }[] = [];
  const clips: number[][] = [];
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
    restore() {},
    clip() {},
    rect: (...at: number[]) => clips.push(at),
    drawImage: (picture: { file: string }, ...at: number[]) =>
      drawn.push({
        file: picture.file,
        at,
        smooth: made.imageSmoothingEnabled,
      }),
  };
  return { pen: made as unknown as CanvasRenderingContext2D, drawn, clips };
}

/** Every picture is there to draw, but the ones called "late". */
const pictures = (file: string) =>
  file.includes("late")
    ? undefined
    : ({ file } as unknown as CanvasImageSource);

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

/**
 * The game's window. It draws what the splat command tells it to, which is
 * only ever data: no words of a script are run in here. It asks for nothing
 * from a network, and the line at the top of the page sees to that.
 */
import type { Frame, Mode } from "../../packages/game-core/src/messages";
import { drawWindow, type Seen } from "../../packages/web-player/src/draw";

declare global {
  interface Window {
    /** What the command calls. */
    splat: {
      start(laidOut: Mode, debug: boolean): void;
      show(now: Frame): void;
      /** One of the mode's pictures, as an address that begins "data:". */
      picture(file: string, address: string): void;
    };
    // The command made these two. It is told how big the window is inside
    // its edges, which only the page knows on every system.
    pageReady(): void;
    pageSized(width: number, height: number): void;
  }
}

const canvas = document.getElementById("screen") as HTMLCanvasElement;
const pen = canvas.getContext("2d")!;

let mode: Mode | undefined;
let frame: Seen = { background: "" };
// The game's pictures that are there to draw, by their file.
const pictures = new Map<string, HTMLImageElement>();
// With --debug: the edges of the cells.
let cells = false;

function draw() {
  const dots = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(window.innerWidth * dots));
  const height = Math.max(1, Math.round(window.innerHeight * dots));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  drawWindow(pen, width, height, mode, frame, cells, (file) =>
    pictures.get(file),
  );
}

window.splat = {
  start(laidOut, debug) {
    mode = laidOut;
    cells = debug === true;
    draw();
  },
  show(now) {
    frame = now;
    draw();
  },
  picture(file, address) {
    // The command read the file, and gives what is in it. Nothing is
    // fetched: the page's policy allows a picture from nowhere else.
    if (typeof address !== "string" || !address.startsWith("data:image/"))
      return;
    const picture = new Image();
    picture.onload = () => {
      pictures.set(String(file), picture);
      draw();
    };
    picture.src = address;
  },
};
const sized = () => window.pageSized(window.innerWidth, window.innerHeight);
window.addEventListener("resize", () => {
  draw();
  sized();
});
draw();
window.pageReady();
sized();

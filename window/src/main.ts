/**
 * The game's window. It draws what the splat command tells it to, which is
 * only ever data: no words of a script are run in here. It asks for nothing
 * from a network, and the line at the top of the page sees to that.
 */
import type { Frame, Mode } from "../../host/src/messages";
import { drawWindow } from "./draw";

declare global {
  interface Window {
    /** What the command calls. */
    splat: {
      start(laidOut: Mode, debug: boolean): void;
      show(now: Frame): void;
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
let frame: Pick<Frame, "background"> = { background: "" };
// With --debug: the edges of the cells.
let cells = false;

function draw() {
  const dots = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(window.innerWidth * dots));
  const height = Math.max(1, Math.round(window.innerHeight * dots));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  drawWindow(pen, width, height, mode, frame, cells);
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
};
const sized = () => window.pageSized(window.innerWidth, window.innerHeight);
window.addEventListener("resize", () => {
  draw();
  sized();
});
draw();
window.pageReady();
sized();

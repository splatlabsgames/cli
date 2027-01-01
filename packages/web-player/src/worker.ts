/**
 * The worker a game is played in, so that the page stays quick while the
 * game runs, and so that a game that never ends can be ended. All of it is
 * in serve.ts. It is built into one file with the core inside.
 */
import { serveGame, type ToWorker } from "./serve";

const take = serveGame((message) => postMessage(message));
addEventListener("message", (event: MessageEvent<ToWorker>) =>
  take(event.data),
);

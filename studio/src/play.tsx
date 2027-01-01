/**
 * The small window beside the editor. A text game is played in it. For a game
 * with a window of its own it has only the question that the game asks. What
 * it shows is the web player's view, so a game looks the same on a page.
 */
import "@splatlabsgames/ui/styles.css";
import { createRoot } from "react-dom/client";

import {
  after,
  NOTHING,
  type PlayEvent,
} from "../../packages/web-player/src/playing";
import "../../packages/web-player/src/styles.css";
import { GameView, Question } from "../../packages/web-player/src/view";
import { playBackend, type PlayBoot, type StudioEvent } from "./backend";
import { keepPage, refuseFiles } from "./drops";
import "./page.css";

/** The events a play window is sent (internal/studio/stage.go). */
const PLAYED = new Set(["start", "line", "clear", "ask", "answer", "end"]);
const isPlayed = (event: StudioEvent): event is StudioEvent & PlayEvent =>
  PLAYED.has(event.is) || event.is === "left-out";

// It fails only when the game is over by now, which is shown.
const answer = (text: string) => void playBackend.answer(text).catch(() => {});

const root = createRoot(document.getElementById("root")!);
let start: PlayBoot | null = null;
let playing = NOTHING;
function draw() {
  if (!start) return;
  root.render(
    <main className="splat-studio-play">
      {start.mode === "text" ? (
        <GameView
          playing={playing}
          onAnswer={answer}
          onAgain={playBackend.again}
        />
      ) : (
        <Question playing={playing} onAnswer={answer} />
      )}
    </main>,
  );
}

void playBackend.start(
  (boot) => {
    start = boot;
    draw();
  },
  (events: StudioEvent[]) => {
    playing = after(playing, events.filter(isPlayed));
    draw();
  },
);

addEventListener("dragover", refuseFiles);
addEventListener("drop", keepPage);
addEventListener("contextmenu", (event) => {
  if (!(event.target as Element).closest("input")) event.preventDefault();
});
addEventListener("keydown", (event) => {
  const isCommand = event.ctrlKey || event.metaKey;
  if (event.key === "F5" || (isCommand && event.key.toLowerCase() === "r"))
    event.preventDefault();
});

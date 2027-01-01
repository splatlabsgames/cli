/**
 * The small window beside the editor. A text game is played in it. For a game
 * with a window of its own it has only the question that the game asks.
 */
import "@splatlabsgames/ui/styles.css";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@splatlabsgames/ui";
import { createRoot } from "react-dom/client";

import { playBackend, type PlayBoot, type StudioEvent } from "./backend";
import "./page.css";
import "./play.css";
import { LongList } from "./long-list";
import { after, NOTHING, type Line, type Playing } from "./playing";
import { Words } from "./words";

/** The box for an answer. It is off while nothing is asked. */
function Answer({ isAsked }: { isAsked: boolean }) {
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (isAsked) boxRef.current!.focus();
  }, [isAsked]);
  return (
    <form
      className="splat-play-answer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isAsked) return;
        // It fails only when the game is over by now, which is shown.
        playBackend.answer(text).catch(() => {});
        setText("");
      }}
    >
      <label htmlFor="answer">Type your answer</label>
      <input
        id="answer"
        ref={boxRef}
        className="splat-text-box"
        autoComplete="off"
        spellCheck={false}
        maxLength={2000}
        // Not disabled: that would lose the focus with each answer.
        readOnly={!isAsked}
        aria-disabled={!isAsked}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" look="main" disabled={!isAsked}>
        Send
      </Button>
    </form>
  );
}

const drawLine = (line: Line) => (
  <div key={line.id} data-from={line.from}>
    {line.text ? <Words {...line} /> : "\u00a0"}
  </div>
);

function TextGame({ playing }: { playing: Playing }) {
  const { lines, gone, ask, isOver } = playing;
  const logRef = useRef<HTMLDivElement>(null);
  const againRef = useRef<HTMLDivElement>(null);
  const [isAgain, setIsAgain] = useState(false);
  useLayoutEffect(() => {
    const log = logRef.current!;
    log.scrollTop = log.scrollHeight;
  }, [lines]);
  useLayoutEffect(() => {
    if (isOver) againRef.current?.querySelector("button")?.focus();
    else setIsAgain(false);
  }, [isOver]);
  return (
    <main className="splat-play">
      <div
        ref={logRef}
        className="splat-play-lines"
        role="log"
        aria-label="The game"
        tabIndex={0}
      >
        <LongList lines={lines} gone={gone} draw={drawLine} />
      </div>
      {isOver ? (
        <div ref={againRef} className="splat-play-over">
          <Button
            look="main"
            disabled={isAgain}
            onClick={() => {
              setIsAgain(true);
              playBackend.again().catch(() => setIsAgain(false));
            }}
          >
            Play again
          </Button>
        </div>
      ) : (
        <Answer isAsked={ask !== null} />
      )}
    </main>
  );
}

function Question({ playing: { ask } }: { playing: Playing }) {
  // While the game thinks about an answer, what it asked stays.
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) setLast(ask);
  return (
    <main className="splat-play">
      <div className="splat-play-lines" role="status">
        {last?.lines.map((line, at) => (
          <div key={at}>{line.text ? <Words {...line} /> : "\u00a0"}</div>
        ))}
        {ask?.wrong ? (
          <div className="splat-play-wrong" role="alert">
            {ask.wrong}
          </div>
        ) : null}
      </div>
      <Answer isAsked={ask !== null} />
    </main>
  );
}

const root = createRoot(document.getElementById("root")!);
let start: PlayBoot | null = null;
let playing = NOTHING;
function draw() {
  if (!start) return;
  const Shown = start.mode === "text" ? TextGame : Question;
  root.render(<Shown playing={playing} />);
}

void playBackend.start(
  (boot) => {
    start = boot;
    draw();
  },
  (events: StudioEvent[]) => {
    playing = after(playing, events);
    draw();
  },
);

const refuse = (event: Event) => event.preventDefault();
addEventListener("dragover", refuse);
addEventListener("drop", refuse);
addEventListener("contextmenu", (event) => {
  if (!(event.target as Element).closest("input")) event.preventDefault();
});
addEventListener("keydown", (event) => {
  const isCommand = event.ctrlKey || event.metaKey;
  if (event.key === "F5" || (isCommand && event.key.toLowerCase() === "r"))
    event.preventDefault();
});

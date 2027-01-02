/**
 * What a player sees of a game: its lines and the box for an answer, or its
 * window with the question under it. It shows what it is given and starts
 * nothing: Splat Studio shows a game that another program runs with it, and
 * `GamePlayer` one that runs on the page.
 */
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@splatlabsgames/ui";
import type { AskChoice } from "@splatscript/game-core";

import { drawWindow, type Laid, type Pictures, type Seen } from "./draw";
import { LongList } from "./long-list";
import type { Ask, Line, Playing } from "./playing";
import { Words } from "./words";

/** Takes what the player typed. */
type OnAnswer = (text: string) => void;
/**
 * Starts the game again. When it gives a promise that fails, the button can
 * be pressed once more.
 */
type OnAgain = () => void | Promise<unknown>;

/** Whether answers are pressed with a finger here, so a keyboard is in the way. */
const isTouched = () =>
  typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/**
 * The answers there are to pick from, each a button. A press is the answer,
 * as if it was typed.
 */
function Choices({
  choices,
  isAsked,
  onAnswer,
}: {
  choices: readonly AskChoice[];
  isAsked: boolean;
  onAnswer: OnAnswer;
}) {
  return (
    <div className="splat-play-choices" role="group" aria-label="Answers">
      {choices.map((choice) => (
        <Button
          key={choice.answer}
          disabled={!isAsked}
          onClick={() => onAnswer(choice.answer)}
        >
          {/* One piece, so the button puts no gap between its colors. */}
          <span>
            <Words {...choice} />
          </span>
        </Button>
      ))}
    </div>
  );
}

/**
 * The box for an answer, and over it the answers to pick from, when there
 * are some. It is off while nothing is asked.
 */
function Answer({ ask, onAnswer }: { ask: Ask | null; onAnswer: OnAnswer }) {
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const isAsked = ask !== null;
  // While the game thinks about an answer, what there was to pick stays.
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) setLast(ask);
  const choices = (ask ?? last)?.choices;
  const isPicked = isAsked && Boolean(choices?.length);
  useLayoutEffect(() => {
    if (!isAsked) return;
    // The keyboard of a phone would come up over the answers to press.
    if (isPicked && isTouched()) boxRef.current!.blur();
    else boxRef.current!.focus();
  }, [isAsked, isPicked]);
  return (
    <form
      className="splat-play-answer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isAsked) return;
        onAnswer(text);
        setText("");
      }}
    >
      {choices?.length ? (
        <Choices choices={choices} isAsked={isAsked} onAnswer={onAnswer} />
      ) : null}
      <label htmlFor={id}>Type your answer</label>
      <input
        id={id}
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

/** The button a game that is over has. It is there only then. */
function Again({ onAgain }: { onAgain: OnAgain }) {
  const againRef = useRef<HTMLDivElement>(null);
  const [isAgain, setIsAgain] = useState(false);
  useLayoutEffect(() => {
    againRef.current?.querySelector("button")?.focus();
  }, []);
  return (
    <div ref={againRef} className="splat-play-over">
      <Button
        look="main"
        disabled={isAgain}
        onClick={() => {
          setIsAgain(true);
          Promise.resolve(onAgain()).catch(() => setIsAgain(false));
        }}
      >
        Play again
      </Button>
    </div>
  );
}

const drawLine = (line: Line) => (
  <div key={line.id} data-from={line.from}>
    {line.text ? <Words {...line} /> : "\u00a0"}
  </div>
);

/** A text game: its lines, then the box for an answer, or Play again. */
export function TextGame({
  playing,
  onAnswer,
  onAgain,
}: {
  playing: Playing;
  onAnswer: OnAnswer;
  onAgain: OnAgain;
}) {
  const { lines, gone, ask, isOver } = playing;
  const logRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const log = logRef.current!;
    log.scrollTop = log.scrollHeight;
  }, [lines]);
  // Made smaller, as by a phone's keyboard, it keeps its last lines in sight.
  useLayoutEffect(() => {
    const log = logRef.current!;
    const watcher = new ResizeObserver(() => {
      log.scrollTop = log.scrollHeight;
    });
    watcher.observe(log);
    return () => watcher.disconnect();
  }, []);
  return (
    <div className="splat-play">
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
        <Again onAgain={onAgain} />
      ) : (
        <Answer ask={ask} onAnswer={onAnswer} />
      )}
    </div>
  );
}

/** What a game asks, and the box for the answer: all that isn't its window. */
export function Question({
  playing: { ask },
  onAnswer,
}: {
  playing: Playing;
  onAnswer: OnAnswer;
}) {
  // While the game thinks about an answer, what it asked stays.
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) setLast(ask);
  return (
    <div className="splat-play">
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
      <Answer ask={ask} onAnswer={onAnswer} />
    </div>
  );
}

/** A game's window: a canvas as big as fits, in the shape of its grid. */
function Screen({
  mode,
  frame,
  picture,
}: {
  mode: Laid;
  frame: Seen;
  picture: Pictures;
}) {
  const placeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const place = placeRef.current!;
    const canvas = canvasRef.current!;
    const draw = () => {
      // The canvas has the size it is given here, and never its own, so
      // that what is drawn on it can't change the page around it.
      const across = mode.columns * mode.tile;
      const down = mode.rows * mode.tile;
      const fit = Math.min(
        place.clientWidth / across,
        place.clientHeight / down,
      );
      if (!(fit > 0)) return;
      const wide = Math.max(1, Math.floor(across * fit));
      const high = Math.max(1, Math.floor(down * fit));
      canvas.style.width = `${wide}px`;
      canvas.style.height = `${high}px`;
      const dots = window.devicePixelRatio || 1;
      const width = Math.round(wide * dots);
      const height = Math.round(high * dots);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const pen = canvas.getContext("2d");
      if (pen) drawWindow(pen, width, height, mode, frame, false, picture);
    };
    draw();
    const watcher = new ResizeObserver(draw);
    watcher.observe(place);
    return () => watcher.disconnect();
  }, [mode, frame, picture]);
  return (
    <div ref={placeRef} className="splat-play-screen">
      <canvas ref={canvasRef} role="img" aria-label="The game's window" />
    </div>
  );
}

/** A game with a window: the window, and under it what it asks. */
function WindowGame({
  playing,
  mode,
  frame,
  picture,
  onAnswer,
  onAgain,
}: {
  playing: Playing;
  mode: Laid;
  frame: Seen;
  picture: Pictures;
  onAnswer: OnAnswer;
  onAgain: OnAgain;
}) {
  return (
    <div className="splat-play-window">
      <Screen mode={mode} frame={frame} picture={picture} />
      {playing.isOver ? (
        <div className="splat-play">
          <div className="splat-play-lines" role="status">
            {playing.lastWords ? <div>{playing.lastWords}</div> : null}
            {/* How it ended, which is the last thing that was said. */}
            <div data-from="studio">{playing.lines.at(-1)?.text}</div>
          </div>
          <Again onAgain={onAgain} />
        </div>
      ) : (
        <Question playing={playing} onAnswer={onAnswer} />
      )}
    </div>
  );
}

/** What a window shows before its game has drawn anything. */
const BARE: Seen = { background: "" };
const NO_PICTURES: Pictures = () => undefined;

export type GameViewProps = {
  /** What `after` gives. */
  playing: Playing;
  /** How the game's window is laid out. Absent: it is a text game. */
  mode?: Laid;
  /** What the window shows now: the newest `frame` event's. */
  frame?: Seen;
  /**
   * The picture in a file of the game's, once it is there to draw. Give a
   * new function when a picture has come, and the window is drawn again.
   */
  picture?: Pictures;
  onAnswer: OnAnswer;
  onAgain: OnAgain;
};

/**
 * A game as the player sees it. It is as high as what it is in: give that a
 * height. It is no landmark of the page by itself: put it in the page's
 * `main`, or in a region with a name.
 */
export function GameView({
  playing,
  mode,
  frame = BARE,
  picture = NO_PICTURES,
  onAnswer,
  onAgain,
}: GameViewProps) {
  return mode ? (
    <WindowGame
      playing={playing}
      mode={mode}
      frame={frame}
      picture={picture}
      onAnswer={onAnswer}
      onAgain={onAgain}
    />
  ) : (
    <TextGame playing={playing} onAnswer={onAnswer} onAgain={onAgain} />
  );
}

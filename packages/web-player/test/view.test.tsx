/** The view, drawn to a string: what is on the page for each kind of game. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { after, NOTHING, type PlayEvent } from "../src/playing";
import { GameView, Question } from "../src/view";

const nothing = () => {};
const line = (text: string): PlayEvent => ({ is: "line", kind: "out", text });
const ask: PlayEvent = {
  is: "ask",
  prompt: "> ",
  lines: [{ text: "1. Go <b>north</b>" }],
};
const shown = (view: React.ReactElement) => renderToStaticMarkup(view);

test("a text game is its lines and the box for an answer", () => {
  const playing = after(NOTHING, [
    {
      is: "line",
      kind: "out",
      text: "Hi there",
      parts: [{ text: "Hi ", color: "red" }, { text: "there" }],
    },
    ask,
  ]);
  const page = shown(
    <GameView playing={playing} onAnswer={nothing} onAgain={nothing} />,
  );
  assert.match(page, /role="log"/);
  assert.match(page, /<span class="splat-play-red">Hi <\/span>there/);
  assert.match(page, /Type your answer/);
  assert.doesNotMatch(page, /readOnly|aria-disabled="true"/i);
  assert.doesNotMatch(page, /Play again|<canvas/);

  // Nothing is asked: the box is there, and off.
  const waiting = shown(
    <GameView
      playing={after(NOTHING, [line("Hi")])}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.match(waiting, /aria-disabled="true"/);
});

test("the answers of a list are buttons, and a press is the answer", () => {
  const picked: PlayEvent = {
    ...ask,
    choices: [
      {
        text: "Go <b>north</b>",
        parts: [{ text: "Go " }, { text: "<b>north</b>", color: "red" }],
        answer: "1",
      },
      { text: "Stop playing", answer: "q" },
    ],
  };
  const page = shown(
    <GameView
      playing={after(NOTHING, [picked])}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.match(page, /role="group" aria-label="Answers"/);
  assert.match(
    page,
    /<button type="button" class="splat-push"><span>Go <span class="splat-play-red">&lt;b&gt;north&lt;\/b&gt;<\/span><\/span><\/button>/,
  );
  assert.match(page, /<span>Stop playing<\/span><\/button>/);
  // The box is still there, for whoever would sooner type.
  assert.match(page, /Type your answer/);

  // A question that any words answer has none.
  const typed = shown(
    <GameView
      playing={after(NOTHING, [ask])}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.doesNotMatch(typed, /splat-play-choices/);

  // Under a window they are there too.
  const under = shown(
    <Question playing={after(NOTHING, [picked])} onAnswer={nothing} />,
  );
  assert.match(under, /<span>Stop playing<\/span><\/button>/);
});

test("what a game says is text, whatever is in it", () => {
  const playing = after(NOTHING, [line('<img src=x onerror="alert(1)">'), ask]);
  const page = shown(
    <GameView playing={playing} onAnswer={nothing} onAgain={nothing} />,
  );
  assert.doesNotMatch(page, /<img|<b>/);
  assert.match(page, /&lt;img src=x/);
});

test("a game that is over can be played again", () => {
  const playing = after(NOTHING, [
    line("Hi"),
    { is: "end", code: 0, words: "You win.", ended: true },
  ]);
  const page = shown(
    <GameView playing={playing} onAnswer={nothing} onAgain={nothing} />,
  );
  assert.match(page, /You win\./);
  assert.match(page, /The game is over\./);
  assert.match(page, /Play again/);
  assert.doesNotMatch(page, /Type your answer/);
});

test("a game with a window is its window, and under it what it asks", () => {
  const mode = { columns: 4, rows: 3, tile: 16 };
  const playing = after(NOTHING, [line("Not in a window's page"), ask]);
  const page = shown(
    <GameView
      playing={playing}
      mode={mode}
      frame={{ background: "black" }}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.match(page, /<canvas role="img" aria-label="The game&#x27;s window"/);
  assert.match(page, /1\. Go &lt;b&gt;north&lt;\/b&gt;/);
  assert.match(page, /Type your answer/);
  // Only what is asked is under the window, and no list of all that was said.
  assert.doesNotMatch(page, /role="log"|Not in a window/);

  const over = shown(
    <GameView
      playing={after(playing, [{ is: "end", code: 0, words: "Bye." }])}
      mode={mode}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.match(over, /<canvas/);
  assert.match(over, /Bye\..*The game is over\..*Play again/s);
  const stopped = shown(
    <GameView
      playing={after(playing, [{ is: "end", code: 0, stopped: true }])}
      mode={mode}
      onAnswer={nothing}
      onAgain={nothing}
    />,
  );
  assert.match(stopped, /Stopped\..*Play again/s);
  assert.doesNotMatch(stopped, /The game is over/);
});

test("the question alone, for a window that is somewhere else", () => {
  const playing = after(NOTHING, [{ ...ask, wrong: "Pick 1." }]);
  const page = shown(<Question playing={playing} onAnswer={nothing} />);
  assert.match(page, /role="status"/);
  assert.match(page, /role="alert">Pick 1\./);
  assert.doesNotMatch(page, /<canvas|Play again/);
});

# @splatscript/web-player

Plays a game written in [Splat Script](https://splatscript.com) on a web page:
a text game, or one with a window. It plays the game's file, which ends with
`.game`, with [`@splatscript/game-core`](https://www.npmjs.com/package/@splatscript/game-core),
so a game goes the same way as it does with the
[`splat` command](https://www.npmjs.com/package/splatscript) and in Splat
Studio. `splat export my-game` makes that file, and so does Splat Studio's
Export button.

- A game's scripts aren't JavaScript. The core reads them, and their language
  has no words for a page or a network.
- What a game says is shown as text, never as HTML.
- It fetches the game's file and nothing else. A game's pictures are drawn
  from their bytes, with no address.
- It keeps nothing by itself. What a game writes is handed to your page.

It has the `splat` command's version, and changes with it. While that starts
with `0.`, any release may change how this works.

## On a page with no build

One file, with everything inside:

```html
<div id="game" style="height: 600px"></div>
<script type="module">
  import { playGame } from "https://cdn.jsdelivr.net/npm/@splatscript/web-player/dist/standalone.js";

  playGame(document.getElementById("game"), { src: "cheese-cellar.game" });
</script>
```

The element needs a height: the player is as high as what it is in.
`playGame` adds the styles it needs to the page. What the game writes is kept
in the browser (`localStorage`), by the address of its file, so the game finds
it the next time. `playGame` gives back a function that takes the game away.

## With React

```bash
npm install @splatscript/web-player @splatlabsgames/ui react react-dom
```

```tsx
import { GamePlayer } from "@splatscript/web-player";
import "@splatlabsgames/ui/styles.css";
import "@splatscript/web-player/styles.css";

<div style={{ height: 600 }}>
  <GamePlayer
    src="/games/cheese-cellar.game"
    saved={saved}
    onSaved={(saved) => keep(saved)}
    onPlaying={(isPlaying) => setIsPlaying(isPlaying)}
    onProblem={(problems) => console.log(problems)}
  />
</div>;
```

| Property    | What it is                                                                       |
| ----------- | -------------------------------------------------------------------------------- |
| `src`       | The address of the game's file                                                   |
| `file`      | Or what is in the file, as a `Uint8Array`. Keep it the same one between renders  |
| `saved`     | What the game wrote before, by name. It is read when a game starts               |
| `onSaved`   | The game wrote something: all it has written so far. Keep it where you like      |
| `onPlaying` | `true` when a game starts, `false` when it is over                               |
| `onEnd`     | A game came to its end, with how: `ended` (won, lost or played out) or `stopped` |
| `onProblem` | The file isn't a game that can be read. The sentences are shown too              |
| `workerUrl` | See "The worker"                                                                 |

Another game is another player: give `GamePlayer` a `key` that changes with
the game.

The player runs in the browser. With server components, as in Next.js, use it
from a file that starts with `"use client"`.

The buttons and colors are [`@splatlabsgames/ui`](https://www.npmjs.com/package/@splatlabsgames/ui)'s,
so its `--splat-` variables change the player's colors too. The player is no
landmark by itself: put it in your page's `main`, or in a region with a name.

## The worker

A game runs in a Web Worker, so the page stays quick while it runs. A worker
that says nothing for 10 seconds is ended, and the player says "The game took
too long." The worker is there for that, and not as a fence: a game's scripts
can't reach the page anyway.

The package carries the worker as text, and starts it from a `blob:` address.
A page with a Content Security Policy has to allow that:

```
worker-src blob:
```

If yours can't, serve the worker's file yourself and say where it is. It is
`@splatscript/web-player/worker.js` in the package:

```tsx
<GamePlayer src="…" workerUrl="/static/splat-worker.js" />
```

## The parts

`GamePlayer` is made of parts that you can use one at a time.

```ts
import { after, browserGame, GameView, NOTHING } from "@splatscript/web-player";
import { readGameFile } from "@splatscript/game-core";

const read = readGameFile(bytes);
if ("problems" in read) throw new Error(read.problems.join(" "));

let playing = NOTHING;
const game = browserGame(read.game, {
  saved,
  onEvents(events) {
    playing = after(playing, events);
    draw();
  },
  onWindow(mode, pictures) {
    // The game has a window. `pictures` are the files it may show, whose
    // bytes are in `read.game.pictures`.
  },
  onSaved(saved) {},
});

game.answer("look at the lamp"); // what the player typed
game.stop(); // the player stops: the game ends as its scripts have it
game.again(); // from the start, with what it has written
game.end(); // at once, and nothing more is said
```

- `browserGame(game, options)` starts the worker. `onEvents` gets the game's
  events, which are the ones `splat run --json` writes, and `frame` for a game
  with a window. The core's README has them all.
- `after(playing, events)` works out what to show: the lines, what is asked,
  and whether the game is over. `{ is: "answer", text }` is an event of your
  own, for what the player typed: the game doesn't say it.
- `<GameView playing={playing} onAnswer={…} onAgain={…} />` shows it. With
  `mode`, `frame` and `picture` it shows a game's window, and under it what
  the game asks.

`GameView` starts nothing, so it can show a game that something else runs.
Splat Studio shows its games with it.

## Drawing a window yourself

`@splatscript/web-player/draw` has the drawing, with no React in it. It draws
with a canvas's 2D context, or with anything that has the same few methods:
the `Pen` type lists them. So a server can draw a game's window with a canvas
library of its own.

```ts
import { drawWindow } from "@splatscript/web-player/draw";

drawWindow(pen, width, height, mode, frame, false, (file) =>
  pictures.get(file),
);
```

`pictures` gives what the pen can draw for a file of the game's: an image or
an `ImageBitmap` on a page. Until it has one, nothing is drawn for that file.

## What it doesn't do yet

- Sound. The `splat` command plays none, so the player plays none.
- Keys and the mouse in a game's window. A game asks, and the player types.
- Going on with a game that was left. A game starts from its beginning, with
  what it wrote.

## License

MIT

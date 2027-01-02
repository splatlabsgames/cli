# @splatscript/game-core

Reads and runs a game written in [Splat Script](https://splatscript.com): a
text game, or one with a window. It says what to show, and you show it. The
[`splat` command](https://www.npmjs.com/package/splatscript) and Splat Studio
play games with it, so a game goes the same way wherever this plays it.

It has no screen of its own, and it needs nothing from Node or a browser. It
never goes on the network, and a game's scripts get no files but the game's
own.

```bash
npm install @splatscript/game-core
```

It has the `splat` command's version, and changes with it. While that starts
with `0.`, any release may change how this works.

## A game's file

A game is a folder of scripts. As one file, it is a zip of that folder whose
name ends with `.game`, with a `.splat.json` in it that says it is a game.

```ts
import { readGameFile } from "@splatscript/game-core";

const read = readGameFile(new Uint8Array(await file.arrayBuffer()));
if ("problems" in read) {
  // Sentences for the person who picked the file.
  console.log(read.problems.join("\n"));
} else {
  const { game } = read;
  console.log(game.about.name, [...game.files.keys()]);
}
```

The file may come from anyone, so `readGameFile` believes nothing in it:

- Only what a game can use is let in: scripts, `.json` and `.txt` files, PNG,
  JPEG and WebP pictures (told by their bytes, not their names), and `.addon`
  files. One file of another kind, and the game isn't read.
- Every name has to be one that all systems can have, and none leads out of
  the game's folder.
- A file is never unpacked past the size the zip gives for it, and a game can
  be 64 MB unpacked. `LIMITS` has the other limits, which are the command's.
- What starts with a dot is left out: it is the tools' own.

`game.texts` has all the words in a game, `game.pictures` every picture, and
`game.sounds` the sounds of its addons, for a site that checks what it shows
to people.

`writeGameFile(files, about)` makes the file, from a map of paths to bytes.
The same game always makes the same file. `openGame(files, about)` makes a
game from files that are in memory already, with the same checks.

The [`splat` command](https://www.npmjs.com/package/splatscript) makes the same
file of a game's folder, with `splat export my-game`, and so does Splat Studio's
Export button.

## Playing it

A session plays one game. You give it the time, and what the player types. It
gives back events, which are the ones `splat run --json` writes.

```ts
import { createSession } from "@splatscript/game-core";

const session = createSession(game, { saved: kept });
show(session.start());

const began = performance.now();
const timer = setInterval(() => {
  show(session.goOn(performance.now() - began));
  if (session.waits() === "over") clearInterval(timer);
}, 10);

// When the player has typed a line:
function typed(text: string) {
  show(session.answer(text, performance.now() - began));
}

function show(events) {
  for (const event of events) {
    if (event.is === "line") print(event.text, event.parts);
    if (event.is === "clear") clearScreen();
    if (event.is === "ask") askFor(event.prompt);
    if (event.is === "frame") draw(event.frame);
    if (event.is === "end") kept = session.saved();
  }
}
```

- `start()` gives `start` first. When the game has an error, it gives each
  `problem` and then `end`, and nothing is played.
- `goOn(clock)` takes milliseconds on a clock that only goes forward. The
  session works out how many of the game's steps are due, 200 a second, so it
  doesn't matter how often you call it. A game that falls behind goes slower,
  and doesn't rush to catch up.
- `waits()` says what it needs next: `"clock"`, `"answer"` or `"over"`. No
  time passes for a text game while the player is asked something.
- `stop()` is the player leaving. The game's window has its rule for being
  closed, and then `end` comes.
- `saved()` is what the game's scripts have written, by name. Keep it, and
  give it to the next session as `saved`, and the game goes on where it was.
  A game can keep 10 MB, and never changes its own files.

The events:

| `is`      | What it says                                                                 |
| --------- | ---------------------------------------------------------------------------- |
| `start`   | The game can be played. `window` says whether it has one                     |
| `line`    | A line to show. `kind` is `out`, `note` or `cry`, and `parts` has its colors |
| `clear`   | All that was shown is taken away                                             |
| `ask`     | The player is asked for a line. `lines` were shown, `choices` can be pressed |
| `frame`   | What the window shows from now on                                            |
| `problem` | Something wrong in a script or a file, with its line and columns             |
| `error`   | Why it can't go on                                                           |
| `end`     | The last one: its `code`, and whether it `ended` or was `stopped`            |

Every text in an event is cleaned of what could change a terminal or hide
other text. `clean` does that for words of your own.

## A window

`session.mode()` is how a game's window is laid out, or undefined for a text
game: its columns and rows, the size of a cell, and the pictures it shows.
`session.pictures()` has each of those pictures' bytes, by the name a frame
gives it. A `frame` event then says where each is. Drawing them is yours, or
[`@splatscript/web-player`](https://www.npmjs.com/package/@splatscript/web-player)'s:
it plays a game on a web page with this, and its `drawWindow` draws a frame on
any canvas.

`levelScenes(game.folder)` gives what each level shows as it opens, with no
script run: a picture of a level that nobody is playing.

## Checking it

`checkGame(game)` gives what `splat check --json` says of a game, as `problem`
events. A game with a problem whose `severity` is `error` can't be played.

## The rest

`createHost()` is the engine under a session: it answers one request at a
time, as the `splat` command asks it. `readFile`, `writeFile` and
`answerFiles` are a game's files in memory, with the command's rules for
names (`allowedName`, `readableName`, `writableName`).

## License

MIT

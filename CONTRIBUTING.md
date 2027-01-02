# Contributing

## Setup

You need [Go](https://go.dev) 1.27.5 or newer and Node 22.12 or newer.
`corepack enable` gets you the right pnpm.

```bash
pnpm install
pnpm build    # makes bin/splat and bin/splat-studio
pnpm check    # format, lint, types, and the tests of both halves
bin/splat run examples/stolen-colors
```

`go build` on its own needs `pnpm build:host`, `pnpm build:window` and
`pnpm build:studio` first: the Go programs carry files that they make.

## How it fits together

Where things are:

- [`apps/cli`](apps/cli) is the `splat` command, and [`apps/studio`](apps/studio) is
  Splat Studio. Each has its `main.go` in `cmd`.
- [`packages`](packages) has what is published to npm: the core and the web player.
- [`shared`](shared) has the Go packages that both programs are made of, and the page
  of a game's window.
- [`docs`](docs) has the plans: what was decided and why.

The command has two halves:

- [`packages/game-core`](packages/game-core) is TypeScript: the host. It reads and
  runs a script with
  [`@splatscript/language`](https://github.com/splatlabsgames/splatscript-language),
  and does nothing else. `pnpm build:host` builds it into one file, from
  `src/main.ts`.
- [`apps`](apps) and [`shared`](shared) are a Go program with that file inside
  it, and a small JavaScript engine to run it. They do everything a script can't:
  read the command, find the files, keep the time and write to the terminal.

They send each other JSON messages, which are in `packages/game-core/src/messages.ts` and
`shared/engine/messages.go`. Change both together.

### The core as a package

`packages/game-core` is also the npm package
[`@splatscript/game-core`](packages/game-core/README.md), for a page or another
program that plays a game with no Go. What `src/index.ts` exports is the package. On
top of the host it has what the Go program does for the command, so that a game goes
the same way everywhere:

- `src/clock.ts` works out how many ticks are due. The Go program sends the clock with
  each turn (`clock`) and the host counts, so the pace is worked out in one place.
- `src/events.ts` makes the `line`, `clear` and `ask` events that `splat run --json`
  writes. The Go program asks for them when it starts a game (`events`), and writes
  what comes.
- `src/files.ts` and `src/saved.ts` are the rules of `shared/files` for a game that
  is in memory: which names a file can have, and what a script can read and write.
  `src/clean.ts` is `shared/screen`'s `Clean`. The two sides are held to the same
  lists, in [`tests/rules`](tests/rules).
- `src/file.ts` and `src/zip.ts` read and write a game as one `.game` file. The file
  may come from anyone: keep the reader as strict as it is.
  `splat export` writes the same file in Go (`shared/files/gamefile.go`,
  `shared/export`), by the same rules: change the two together.
  `pnpm test:export` holds them to each other. It builds the command, exports every
  game in [`tests/game`](tests/game), and reads each file with `readGameFile`. It
  needs Go, so it isn't part of `pnpm test:host`: `pnpm check` runs it after the Go
  tests.
- `src/session.ts` is the loop of `shared/run/run.go`, for a driver that has its
  own clock. The games in [`tests`](tests) are played through it too.

The file that the Go program carries must stay free of all that reads a zip:
`src/main.ts` imports none of it. Nothing in `src` may use Node or a browser.

### The web player

[`packages/web-player`](packages/web-player) is the npm package
[`@splatscript/web-player`](packages/web-player/README.md): it plays a game on a web
page, with the core. It has two layers, and this repository uses the first itself.

- **The view** shows a game and starts nothing. `src/draw.ts` draws a game's window on
  a canvas: the command's own window draws with it (`shared/window/page/src/main.ts`, which
  imports nothing else, so its page stays small), and so do Splat Studio's editors.
  `src/playing.ts` works out what to show from a game's events, and `src/view.tsx` is
  the lines, the box for an answer and the window. Splat Studio's play window is this
  view, fed by the game that Studio runs. So change how a game looks in here, and it
  changes everywhere.
- **The driver** runs a game on a page. `src/serve.ts` is the loop: a session of the
  core's, told the time. `src/worker.ts` runs it in a Web Worker, and `src/driver.ts`
  is the page's side, which ends a worker that has said nothing for 10 seconds.
  `src/player.tsx` puts the two layers together, and `src/standalone.tsx` is the same
  as one file, for a page with no build.

What a game says is shown as text, never as HTML, and the player fetches nothing but
the game's file. The tests keep to that, and ESLint refuses `innerHTML` in it.

The worker is built into one file and the package carries its text
(`scripts/build.mjs`), so a page needs no second file. Read from its source, as in
this repository, the package has no worker in it: the example page's script builds
one. `pnpm --filter @splatscript/web-player example` shows that page, with a text
game and one with a window. Look at it after a change to the view or the driver: the
tests draw the view to a string, and start no real worker.

### Splat Studio

Splat Studio is a second program, `splat-studio`: a desktop editor for kids. It isn't
released yet. `pnpm studio` builds and starts it, and [`docs/studio.md`](docs/studio.md) has
what was decided and why.

- [`apps/studio/page`](apps/studio/page) is its page: React, CodeMirror and `@splatlabsgames/ui`. Only
  `apps/studio/page/src/backend.ts` talks to Go. The colors and indents of scripts come from
  [`splatscript-codemirror`](https://github.com/splatlabsgames/splatscript-codemirror).
- A game's window and a level's map have a view each, beside the words of their
  files: `window-editor.tsx` and `level-editor.tsx`. Both only read and rewrite the
  files, and both draw with `packages/web-player/src/draw.ts`, as the game's own window does.
- An addon has a view too, `addon-view.tsx`, which is
  [`@splatlabsgames/addons-viewer`](https://github.com/splatlabsgames/addons-viewer).
  Its pictures come from `app://studio/game/`, and its sounds from Go as `data:`
  addresses, because a web view doesn't play a sound from Go's own addresses.
- `apps/studio/backend` is the rest: where the games are kept, what the page may ask for,
  and the game that is played. `shared/window/app.go` has its windows.
- It plays and tests a game by starting itself with `--splat-child`, which is the
  `splat` command, and reads its `--json`. So a game that goes wrong can't take the
  editor with it, and the end of the pipe stops the game, also when Studio is killed.
- It also checks the open game all the time, for its Build panel, with what isn't saved
  yet (`apps/studio/backend/check.go`, `apps/studio/page/src/build.ts`). That is `splat check` in
  Studio's own process, as nothing is run.

To try it without touching your own games, give it two other folders.
`SPLAT_STUDIO_DEBUG=1` turns the web view's inspector on:

```bash
SPLAT_STUDIO_GAMES=/tmp/games SPLAT_STUDIO_CONFIG=/tmp/config pnpm studio
```

`pnpm studio:release` makes it for all six systems, in `dist/studio/`. Try a change to
`shared/window` or `apps/studio/backend` on each of them: the tests open no window.

### The two pages

[`apps/studio/page`](apps/studio/page) and [`shared/window/page`](shared/window/page) are packages of the workspace too, and are
never published. Each names what its page is made of in its own `package.json`; the
tools that build and check everything are in the root's.

They read the core and the web player from their source, and reach the files that
npm doesn't get as `@splatscript/game-core/src/…` and `@splatscript/web-player/src/…`.
Those paths are in each package's `exports` and not in its `publishConfig.exports`,
which is what is published.

## Good to know

- **The language isn't here.** What a script means, and the words of its
  problems, belong in
  [splatscript-language](https://github.com/splatlabsgames/splatscript-language).
- **The engine is given nothing.** No files, no network and no Go functions.
  What a script needs from outside, the host asks for in its answer, and the Go
  program decides. `shared/engine/engine_test.go` tries to get out.
- **One package opens the files of a game:** `shared/files`. It decides which names a
  script may use, and writes only in `.save`. A script's own file is changed by `format`,
  with `Rewrite`, and by Splat Studio, through `shared/files/studio.go`, which checks
  every path that the page sends. An addon stays one file, a zip, which only
  `shared/files/addon.go` opens: it puts one in a game, and reads a file in one. Everywhere
  else such a file has a path, as if the addon were a folder:
  `addons/hammer.addon/swing.png`. Addons and pictures can be in any folder of a game. An
  imported picture is put there by `shared/files/image.go`: in `images`, or in the folder it was
  dropped on. What a file is, is told by how its bytes begin, and never by its name.
- **What an addon is isn't here either.** `packages/game-core/src/addon.ts` asks
  [`addon-format`](https://github.com/splatlabsgames/addon-format), which Splat Labs
  writes addons with. `shared/addon` joins the two halves, for `splat import` and for
  Splat Studio, and checks the addons in a game for `splat check`. The zip may come
  from anyone, so Go believes nothing in it.
- **`splat` never has Studio in it.** `apps/studio/backend` may import `shared/cli`, and
  nothing that `apps/cli/cmd/splat` uses may import `apps/studio/backend`. `TestNotInTheCommand` looks.
- **The formatter isn't here either.** It is the language's `format`, which Splat
  Labs uses too. `packages/game-core/src/format.ts` only makes a file of what it gives.
- **What a game's files mean is worked out in `packages/game-core/src/folder.ts`,** from their
  names. Go only finds and reads them.
- **A change to what a kept game looks like** needs a higher `KEPT` in
  `packages/game-core/src/game.ts`. Then a game kept before it isn't gone on with.
- **One package knows that a game's window is a web view:** `shared/window`. Its
  page only draws. It is sent what to show as JSON, runs no words of a script, and
  asks nothing of a network. The page is made from [`shared/window/page`](shared/window/page) by
  `pnpm build:window`: `packages/web-player/src/draw.ts` has the drawing, which Splat Studio's
  window form uses too. [`docs/screen.md`](docs/screen.md) has the plan for the rest.
- **What a window draws is worked out in the host,** before the game starts:
  `packages/game-core/src/level.ts` reads a `level.json`, and `packages/game-core/src/drawn.ts` finds the
  addon or the picture that each script and level names. `packages/game-core/src/picture-path.ts` says
  which file some words are, and Studio's map asks it too (`apps/studio/page/src/map-pictures.ts`). When
  Studio renames a file, `apps/studio/page/src/renamed.ts` writes the paths that led to it anew. Go only reads the files
  (`shared/files/looks.go`), and gives the page each picture whole, as an address
  that begins `data:`. The page never gets a file's place on the disk.
- **There are two kinds of window.** `window.go` has a game's, and `app.go` a program's
  own, whose pages the program carries. Only Studio has the second. What a script wrote
  is shown on a page as text, never as HTML.
- **On Linux the menu key goes around WebKit** in a program's own window
  (`keys_linux.go`). GTK 4 would open a menu of its own for it, over the page's.
- **On Linux a page isn't told which files were dropped on it.** WebKitGTK keeps them
  from every page since 2.50.3. So `drop_linux.go` reads them from GTK 4, and the page
  only says that something was dropped, and on which folder.
- **On Linux the program ends a drop that WebKit can't.** WebKitGTK ends a drop with
  every action the other program offers, and GTK takes only one. Where several are
  offered, as on X11, the drop never ended, and the other program left its picture of
  what was dragged on the screen. `drop_linux.go` ends such a drop as a copy.
- **A page refuses the files it doesn't take** (`apps/studio/page/src/drops.ts`): on `dragover` it
  sets `dropEffect` to `none`. Only cancelling the event would take them as moved.
- **Only the window package may bring code for a network into the program**, or
  for starting other programs. The library that opens the window has both, unused.
  `TestNoNetwork` in `shared/cli` fails when it gets in by any other way.
- **A web view can be asked for a window's title and size, and no more.** Where a
  window is, whether it is minimized or maximized, and its icon are asked of the
  system's own window, in `shared/window/native_linux.go`, `native_windows.go` and
  `native_darwin.go`. They have no tests: try a change to one on that system, with a
  game like `tests/game/window-place`.
- **On Linux a game's window has a top of its own**, with its title, its buttons and
  its icon: a GTK header bar, in `native_linux.go`. GNOME draws no icon at the top of a
  window, so the window has to. It is put there before the window first shows, and GTK
  counts it in the window's height, which `above` takes off again.
- **On Linux a game's icon in the dock needs a launcher file.** GNOME shows no icon that a window
  gives itself, and Wayland lets a window give none. Both find a `.desktop` file by the
  window's class and show the icon it names. So each game's window has a class of its
  own, from its folder, and `Launcher` in `shared/files` writes
  `~/.local/share/applications/<class>.desktop` when a game has an icon, and removes it
  when it has none. It is the one file `splat` writes outside a game's folder.
- **The window's words aren't here.** They are the language's, behind its `window`
  feature. `packages/game-core/src/vocabulary.ts` says whose script the window's is, and
  `packages/game-core/src/words.ts` does what a setting asks. What happens to a window is told to the
  host in a turn (`opened`, `window`, `closing`), which starts the rules.
- **While the terminal waits for an answer, a game with a window is still gone on
  with**, and the host gives that time to the window's script alone. So `play` in
  `shared/run/run.go` shows the prompt and doesn't stop for the answer, and
  `shared/screen` writes above a prompt that is waiting.
- **A window is opened on the program's first goroutine**, which `apps/cli/cmd/splat` keeps on
  the thread it started on. The game is played on another while a window is open.
- **A test that plays a game with a window uses `--no-window`**, or it would open one
  on the computer it runs on.
- **The words for testing are the language's.** `when testing` and the rules around
  it are in [splatscript-language](https://github.com/splatlabsgames/splatscript-language), with their
  part of the specification. This command has no word of its own for testing, and gets
  none: a new one goes in the language first, and comes here with its next version.
- **`splat test` is a game that starts one rule at a time.** `shared/test` asks the
  host to `test` and not to `start`, and `packages/game-core/src/game.ts` then tells the script that
  it is `testing` where it would have started it, once for each test: its rules for
  `when testing` with one name. Around them it starts the script's four other rules for
  testing the same way, in the order the specification gives, each when the one before
  is over. `packages/game-core/src/testing.ts` finds the tests, and makes the list from the `test if`
  lines that ran while each was going. The language says who ran a
  line and not which line it was, so lines are told apart by their words. The files a
  script's tests write are kept in `shared/test`, and never reach `.save`.
- **A game is tested in one request.** `Tests` in `shared/files` finds what a path
  names: a script by itself, or the game that reads it. `test` in
  `packages/game-core/src/game.ts` then plays a new game for each script that has a test, with
  everyone on the stage and nobody started, and answers with `tested` as each is over.
  A test that was stopped ends its game without a `tested`, once its `after test` and
  the script's `after testing` have had their go. The answer has `again`, and the
  script's other tests run in the next game, which starts with `before testing` again.
- **Editors read `splat test --json`,** which is in `shared/test/report.go`. The VS Code
  extension does, and people don't update both at once: add to it, and take nothing away.
- **The same goes for `splat run --json`,** which is in `shared/run/report.go`. All that
  a plain run writes through the screen, it tells as an object. Splat Studio plays its
  games through it.
- **The host stops what a stopped test was doing**, as the next rule starts: its rule,
  those going beside it, and what it asked. The language has no word for that, and
  needs none: it is what a tool that tests does, like not answering.
- **All that a script writes goes through `screen.Clean`**, which takes out what
  could do more to a terminal than be read.
- **What a script does is tested in [`tests`](tests/README.md)**, which both
  halves run.

## A new version of the language

Raise `@splatscript/language` in `package.json`, which has the exact
version that is built in. Then run `pnpm spec:tests`, which writes the examples
from the specification that comes with that version, and `pnpm check`. If the language has a new part that can be
turned off, add it to `Features` in `shared/engine/messages.go`.

## Releasing

Write what changed under `## Unreleased` in `CHANGELOG.md`. Then run the
[Release](https://github.com/splatlabsgames/splatscript/actions/workflows/release.yml) workflow
on `main`, and pick how much to raise the version. It builds the program for six
systems, installs and plays with each one on its own system, and only then:

1. commits and tags the version,
2. publishes `@splatscript/<system>` for each system, and `splatscript`, which has
   npm install the one that fits,
3. puts the downloads on GitHub,
4. publishes `@splatscript/game-core` and then `@splatscript/web-player`, with the
   same version.

A dry run stops before the first of these. When a run fails halfway, "Re-run failed jobs"
goes on from there.

`pnpm release:build` makes the same packages and downloads in `dist`, and
`pnpm release:try` tries the ones for your system. To publish by hand, run
`pnpm publish` in each folder of `dist/npm`, with `splatscript` after the ones
for the systems.

npm lets the workflow publish only a package that is there already, and that
names the workflow as its trusted publisher. So a new package, as
`@splatscript/game-core` and `@splatscript/web-player` once were, is published by
hand the first time, from its folder in `dist/npm`. Then the workflow is named in its
settings on npmjs.com. `PACKAGES` in `scripts/release.mjs` lists the packages in
`packages`, in the order they are published.

A new version of the engine or of what is in it may need new texts in
[`licenses`](licenses), for what Go's packages don't come with a license of. All other
licenses are found by `scripts/licenses.mjs`, also those in Splat Studio's About box.

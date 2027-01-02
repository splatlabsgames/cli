# A window for games: the plan so far

A plan, as of 2026-12-30. It says what was decided, what is only proposed, what
was tried, and what is still open. The first piece is built: see "What is built".

## The aim

A game can have a desktop window, and its scripts can draw in it:

```splatscript
draw "hammer"
```

A file in the game's folder, `window.splatscript`, sets the window up. Another,
`camera.splatscript`, may set up what the window looks at.

The window is like any other on the three systems (Linux, Mac, Windows): it can
be moved, shrunk and made bigger. Kids can use their addons from Splat Labs in
it: their own pictures and sounds.

The `splat` command won't play Splat Labs games. A game made for the command is
its own thing, so the window doesn't have to draw the way Splat Labs does.

The other way round works: Splat Labs plays the command's games. `splat export`
makes one file of a game, and a kid imports that file in their Lab on Splat Labs
to play the game online, on a page they can share.

Every script here is an example. What the words are, and what they mean, belongs
in [splat-script](https://github.com/splatlabsgames/splat-script), as for the
rest of the language.

## What is built

As of 2026-12-30, on Linux only:

- **A game with a `window.splatscript` opens a window** beside the terminal,
  through Glaze. The terminal still shows what scripts say, and has the menu.
- **The window's script sets the mode:** `my columns`, `my rows`,
  `my tile size` and `my perspective`. They are read from the top of the script
  before the game starts, so each is written out, and none is in a rule. Left
  out, they are 16, 12, 32 and `"top-down"`.
- **The window shows its background.** The grid fits the window
  and keeps its shape, with bars beside it. `--debug` shows the edges of the
  cells.
- **Scripts name it `{Window}`:** `{Window} columns`, `{Window} rows`, and
  `{Window} background = "blue"` to change its background. Its words are only in
  a game
  that has the file, so an old game with a thing called `window` plays as ever.
- **The window's words are the language's.** They are in
  `@splatlabsgames/splat-script`, behind its `window` feature, and in its
  specification. The command only says whose script the window's is, turns the
  feature on for a game with the file, and does what each setting asks.
- **The window's script has rules for what happens to it:** `when I open`,
  `when I close`, `when I minimize`, `when I maximize` and `when I resize`. The
  command tells the host when the window is open, where it is once it has
  stopped changing, and that it is closed. The host starts the rules. A script
  that changes the window starts them at once, as it is read back as it was
  asked.
- **`when I close` runs however the window is closed:** the close button, `q`,
  Ctrl+C, and the game being over. The game is kept first, as it was. Then the
  host goes on for up to 5 seconds of the game's time, which the command
  doesn't wait out, until the rule is done.
- **The window's script doesn't wait for the player.** While the terminal
  waits for an answer, the command still goes on with the game, and the host
  gives that time to the window's script alone: the others rest. What it says
  is written above the prompt.
- **The window's scripts give it a title, an icon, a size, a place and a
  state:** `my title`, `my icon`, `my width`, `my height`, `my x`, `my y` and
  `my state`, which is `"normal"`, `"minimized"` or `"maximized"`. Other scripts
  write `{Window}` for `my`. All of them can be set at any time and read back.
  What is read is where the window is now, so it follows the player's dragging:
  the window is asked five times a second.
- **Closing the window leaves the game**, and it isn't kept: the next `run`
  begins again with nothing asked. A game kept before and gone on with is
  removed too. `q` and Ctrl+C still keep the game, and Ctrl+C closes the
  window.
- **`--no-window` plays without opening it.** The tests need that, and so does
  a computer with no display. Without it, such a computer is told what a window
  needs.
- **The host says what the window shows** in its answers: the mode once, and a
  frame each time what is shown changes. The tests in `tests` can say both.
  A place a script asks for is sent once, when it asks, so a script never pulls
  the window back from where the player dragged it. The command tells the host
  where the window is when that changes.

What came out otherwise than planned:

- **`my tile size = 32`, with one number.** The language can't read `32x32`
  in a setting, so a cell is square until splat-script has that form.
- **`show` does nothing, and there is no `hide`.** Glaze can't hide a window
  that is open. The window shows from the start.
- **`background`, not `ground`.** **Decided:** it is a color as CSS writes
  one, a name or a code like `"#FF0000"`, and another script sets it with
  `{Window} background = "blue"`. One that isn't a color is a problem that
  `check` tells. Until a script sets one, the window shows a dark floor.
- **A size and a place are in dots of the screen, not in cells.** **Decided:**
  `my width` and `my height` are of what the window shows, inside its edges, and
  `my x` and `my y` are of its top left corner, edges and all, from the top left
  of the screen. A width and a height written out at the top of the script are
  the size the window opens at. The grid still fits the window and keeps its
  shape.
- **An icon is a PNG file in the game's folder**, 1 MB at most, and is made
  smaller when it is big. An icon from an addon waits for addons.
- **Glaze has no word for a window's place, state or icon**, so the command asks
  the system's own window: GTK and X11 on Linux, user32 on Windows, AppKit on a
  Mac. Under Wayland no program can place its window or read where it is, so
  `my x` and `my y` do nothing there, and `my x` reads as nothing. A Mac has no
  icon for a window: the icon is the one in the Dock.
- **On Linux the top of a game's window is the command's own:** a GTK header
  bar with the icon at its left, the title, and the desktop's buttons. GNOME
  draws no icon at the top of any window, so only the window can. It has the
  class GTK gives the top it makes itself, and looks like the other windows'.
  This is with GTK 4 only, and on every desktop: one that would have drawn the
  icon itself gets GTK's top as well. GTK counts the top in a window's height,
  so the command adds it to the height a script asks for.
- **Coming back from minimized asks with the time it is now.** GNOME won't put
  a window over the one the player is using for a request older than what the
  player last did.
- **On Linux the dock's icon is shown through a launcher file.** GNOME's dock
  shows no icon that a window gives itself, which was tried with GNOME 46: it
  shows a gear. It finds a `.desktop` file by the window's class and shows the icon
  that names, and Wayland has no other way. So each game's window has a class
  of its own, `splat-` and a number made from the game's folder, and the
  command writes `~/.local/share/applications/<class>.desktop` when the game
  has an icon, and removes it when the game has none. The file stays between
  plays, as GNOME takes some seconds to see a new one: the first time, the dock
  shows a gear and then the icon. The icon is still put on the window itself
  under X11, for the desktops that read it there. A launcher file whose game's
  folder is moved or deleted is left behind: nothing removes it yet.
- **The web view keeps nothing on the disk.** It would keep cookies and a cache
  in folders called after the window's class, one more for every game.
- **Only Linux with X11, GTK 4 and GNOME has been tried.** The Windows and Mac
  code builds and has never run. Neither has the GTK 3 code, nor anything under
  Wayland or another desktop.
- **WebKit writes a line or two of its own in the terminal:** one about a
  signal as the window opens, and a warning as it closes.
- **The program is about 1.7 MB bigger.**
- **`TestNoNetwork` lets the window package bring the network's code in, and
  nothing else.** It used to say the program has no `net/http`, `crypto/tls` or
  `os/exec` in it, so that running a game has no way onto the network. Glaze
  brings all three: the first two for a helper that isn't used here, and the
  third to look for a sandbox on Linux. **Decided:** the test now fails when any
  of the three is in the program by another way than `internal/window`, or when
  that package's own files use one.

- **The window draws a level** (2026-12-31). A thing's script and the hero's
  have `my picture`, `my column`, `my row` and `my direction`, which are the
  language's words. `my picture` is the path of an addon (a `.addon` file, which
  only the command looks in) or of a picture of the game's own, from the folder
  of the script. Without it, a thing shows the file beside its script that has
  the script's name. `packages/game-core/src/picture-path.ts` has the whole rule. Without a
  column and a row, a thing is in the first empty cell of its level
  (`packages/game-core/src/places.ts`, **Decided** 2027-01-01). A
  level's `level.json` says which of them is in each cell of its ground and on top
  of it, and where the hero starts. The host reads all of it before the game
  starts (`packages/game-core/src/level.ts`, `packages/game-core/src/drawn.ts`): the mode lists every
  picture, and each frame has the level's rows and the things in the order
  they are drawn. The command reads the picture files and gives them to the
  page whole, so the page's policy lets a picture come from nowhere else.
  Nothing is downloaded. The game is still played with the menu.

- **A level shows the game's own pictures** (2027-01-01). Each is a PNG, a JPEG
  or a WebP, in any of the game's folders. One in a cell or on a thing is a cell
  wide, and its height follows its shape. And a level's
  `level.json` lists more of them in `images`, each with its path, where
  its middle is (a column and a row, which may be between cells), how many cells
  wide it is, and how far it is turned. The command gives the host the paths of
  all the game's pictures (`Folder.images`), so `splat check` says when one is
  named that isn't there (`picture/not-found`). The mode lists those the game can show
  (`Mode.images`), and a frame's level has them in the order they are drawn
  (`Scene.images`): over the scenery and under the things. The page draws each
  about its middle, with the height its own shape gives (`packages/web-player/src/draw.ts`).
  The files are read as an addon's pictures are: no links, 4 MB each, and 16 MB
  for a game. No word of the language changed.

Not built: the keyboard and the mouse, walking, pictures that move, sounds,
addons by their address, the camera, and all that a perspective changes. The window has never been run on a Mac or on
Windows, though the program builds for all six systems with cgo off.

## The window is a webview

**Decided:** the window shows a web page with a canvas, in the webview the
system already has (WebView2 on Windows, WKWebView on a Mac, WebKitGTK on
Linux). Addons are saved in web formats, so a webview draws and plays most of
them as they are.

The package tried is [Glaze](https://github.com/crgimenes/glaze) (MIT), which
needs no cgo. That matters: a release builds all six systems on one Linux
computer with `CGO_ENABLED=0` (`scripts/build-release.mjs`).

### What was tried

With Glaze v0.0.89 and Go 1.27.5, on Ubuntu:

- A small canvas program built for all six systems with cgo off. Each was about
  5 MB by itself.
- On this Linux computer the window opened, and its page was ready in 384 ms.
- Go told the canvas what to draw, and the page called Go back for key presses.
- Glaze's own screenshot showed the circles and words that Go asked for.

The Mac and Windows programs were built but never run.

### What it costs

- **Windows may break with an Edge update.** To carry no DLL, Glaze calls a part
  of WebView2 that Microsoft doesn't document. Its README says so. If that part
  changes, no window opens on Windows until a new `splat` is out.
- **Linux needs WebKitGTK.** Ubuntu has it; not every system does. Without it,
  the command has to say kindly what to install.
- **Glaze is young.** Its first version was in February 2026, and it is still
  v0.0.x. It is worked on often.
- **The Linux program is no longer static.** It needs glibc to start, so it
  won't run on Alpine.
- **The window owns the main thread.** The loop in `internal/run/run.go` has to
  run beside it. The game's folder says whether there is a window (see
  `window.splatscript` below), so the command knows before anything runs.
- **Trying a release is harder.** The Linux computers that try one have no
  display.

### Proposed: scripts stay where they are

A webview is a whole browser, with a network. So scripts keep running in
QuickJS as now, and the page only draws what Go sends it, as data. No words of a
script are ever run in the page. The engine is still given nothing.

### The other choice

[Ebitengine](https://ebitengine.org) v2.10.7 was tried the same way. It built
for all six systems with cgo off (8 to 9 MB each), and opened a window that
could be resized on Linux. It depends on nothing the system may lack, so it is
the one to go back to if the webview proves too fragile. It lost because it
would need its own drawing of text and pictures, and has no player for the
music addons.

## `window.splatscript`

**Decided:** a game's folder may have a `window.splatscript`. It is read before
`game.splatscript`, and its job is to set the window up. What it sets is the
graphics mode: how the screen is laid out, for the whole game. It says nothing
about a level.

It might read like this:

```splatscript
my perspective = "top-down"
my tile size = 32x32
my background = "green"
my columns = 32
my rows = 24

when I start
  show
end
```

As understood so far:

- **`columns` and `rows`**: the screen is a grid of cells, this many across and
  down.
- **`tile size`**: how big one cell is.
- **`background`**: the color behind everything. It is written as CSS writes a
  color: a name like `"green"`, or a code like `"#FF0000"`. (It was `ground` in
  an earlier plan, and could name a picture.)
- **`title` and `icon`**: what the window is called, and its small picture:
  `my title = "Adventure Game"`, `my icon = "icons/game_icon.png"`.
- **`width`, `height`, `x`, `y` and `state`**: how big the window is, where it
  is on the screen, and whether it is `"normal"`, `"minimized"` or
  `"maximized"`. These are the window's and not the mode's: they are in dots of
  the screen, and the player changes them too.
- **`perspective`**: where the viewer is. It decides what a row means, what is
  drawn in front of what, and what the camera does by itself (see Perspective
  below).

This is the step up from the terminal. A terminal is a grid of letters, and this
is a grid of pictures. Kids put things at a column and a row, and never think in
the dots of a screen.

It fits the folder: a game's files get their meaning from their names
(`packages/game-core/src/folder.ts`), each with its `my … = …` lines and `when` blocks. The
window is one more that scripts can name.

**Proposed:**

- **No file, no window.** A game without one plays in the terminal, as today.
  So the command knows before anything runs whether it needs the webview. It
  can say kindly what is missing, and have the window ready for the "Loading"
  stage. No script has to make the window with a step of its own.
- **The window shows without being told.** A kid who forgets `show` would get
  no window, and no word why. `hide` is there for one that wants it.
- **The settings are read first, and the `when` blocks run with the game.** If
  the window's steps could say things or change values before the game starts,
  the order would be hard to explain.
- **The grid fits the window.** The player can drag the window to any size. The
  grid is made bigger or smaller to fit, and keeps its shape. Splat Labs does
  otherwise (see Perspective below), so this one is open again.
- **The mode is set once.** Columns, rows, tile size and perspective stay as
  they are for the whole game. Only `background` may change, so a level can have
  another color.
- **Two perspectives to begin with:** from the side, and top-down. An earlier
  plan had top-down alone, taking each perspective for its own work. Splat Labs'
  code shows the two are rules over one grid (see Perspective below).

## `camera.splatscript`

**Being considered:** a `camera.splatscript`, which sets the camera up. The
camera is something scripts can name too. It might read like this:

```splatscript
when I start
  # Move the camera to the center of the screen
  my column = {Window} columns / 2
  my row = {Window} rows / 2
  follow {Hero}
end

when I move
  ...
end

when the {Hero} is hidden
  # Do something about what is in the way
  ...
end
```

What follows from having a camera:

- **There is more to see than the screen shows.** The window's columns and rows
  are how much is in view. Something else has to say how big the place is that
  the camera looks at. **Proposed:** each level says its own size. The camera's
  column and row are then the cell of the level at the middle of the view.
- **"Behind" belongs to the viewer.** **Decided:** the perspective and the
  camera together say what is drawn in front. From straight above, nothing
  hides anything. In a slanted view, a tall thing hides what stands behind it.
- **Moving the camera can't uncover the hero.** The picture is flat, so sliding
  the camera moves all of it together, and the tree still covers the hero. Only
  turning the view would uncover them, and that needs every picture drawn from
  several sides, which an addon isn't. What other games do is make the thing in
  the way see-through, or draw the hero's outline over it. Splat Labs does
  neither (see Perspective below). Being told that the hero is hidden is still
  worth having.

**Proposed:**

- **The file is optional.** Without one, the camera stays still when the level
  fits the screen, and follows the hero when it doesn't. How it follows comes
  from the perspective (below). A kid who writes one gets more: a look at the
  door before it opens, a shake.
- **The host works out all that a script can be told.** "Hidden", "moved" and
  where things are come from the grid of cells, never from the dots in the
  page. Then a game plays the same in a window of any size, and with no window
  at all, which the tests in `tests` need.
- **The page does the smoothing.** A camera that jumps a whole cell at a time
  looks jerky. Scripts go on thinking in cells, and the page glides from one to
  the next.

## Perspective

Splat Labs has four kinds of game, each with a view of its own. Its code was
read on 2026-12-29 to learn two things: what it takes to get a view, and what
the view does to the camera.

### What Splat Labs does

| Game       | From a cell to the screen                                                                | What makes the view                                                                                              | What is drawn in front                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Platformer | The cell times 64 dots, less the camera                                                  | Up and down is height. Pictures face left or right                                                               | Set layers, with the hero near the top                                                                  |
| Maze       | The same                                                                                 | Up and down is distance. A picture is about one cell                                                             | Set layers, with the hero last                                                                          |
| Adventure  | The same                                                                                 | Up and down is distance. Pictures are drawn slanted, taller than the cells they stand on, and pinned at the feet | Sorted by the bottom row. Then whatever stands lower than the hero's feet is drawn again, over the hero |
| Racing     | Real perspective: a camera in space, and a thing's size is divided by how far away it is | The arithmetic. Karts are drawn from five sides                                                                  | Sorted from far to near                                                                                 |

Three of the four put a cell on the screen the same way, with nothing slanted in
the arithmetic. To the code, the Maze and the Adventure are one view. The
Adventure's slant is all in its pictures, and in the order they are drawn.

Only Racing is another kind of thing. It has a renderer of its own, and needs
pictures from several sides.

### What the view does to the camera

In the three flat games the camera is two numbers: the left and the top of what
is in view. The engine works them out, and the drawing code only uses them.

- **Adventure:** the hero is in the middle of a view 15 cells by 11. The view
  stops at the level's edges, and a level smaller than the view sits in the
  middle. Nothing is smoothed.
- **Maze:** the same rule, kept inside one room the size of the view. When the
  hero walks out of the room, the view slides to the next one in 0.4 seconds,
  and everything waits while it does.
- **Platformer:** much more, and nearly all of it because the view is from the
  side.
  - It looks 2 cells ahead of the way the hero faces, and 1 more when they run.
  - It keeps the hero 3 cells from the sides, and 2 from the top and bottom.
  - It glides, and jumps only at the start, at a door, and when the hero comes
    back to life.
  - A level shorter than the view keeps its ground at the bottom.
  - Backgrounds scroll slower than the level. A level can scroll by itself, and
    a boss can wall the view in.
- **Racing:** the camera sits 5 cells behind the car and 1.3 above it, and turns
  with it.

When the display isn't the view's shape, the three flat games show more of the
level along one side. They add bars only when several play at once.

### The hidden hero

None of the four makes anything see-through, or draws an outline.

- The Platformer and the Maze always draw the hero after the scenery.
- The Adventure lets a tree cover about one cell of the hero.
- Its buildings are solid right up to the top of their picture, so the hero
  can't get behind one. The inside of a building is another level.

### What this means for `perspective`

**Proposed:** the perspective doesn't change how a cell reaches the screen. It
sets three rules.

1. **What a row means:** height from the side, distance from above.
2. **The order of drawing:** set layers from the side. From above, things are
   sorted by their feet.
3. **What the camera does by itself:** from the side, it looks ahead and keeps
   the ground at the bottom. From above, it keeps the hero in the middle and
   stops at the edges.

Also **proposed:**

- **A slanted view is top-down.** It needs pictures taller than a cell, pinned
  at their feet, and the sorting. Pictures of one cell then look as if seen from
  straight above, with nothing more to set.
- **No view from behind.** It is another renderer, and needs every picture from
  several sides, which an addon isn't.
- **Room by room is the camera's choice.** It works in either perspective, as
  scrolling does. So it belongs in `camera.splatscript`, not in the window's
  file.

## Addons

### What an addon is

On Splat Labs, a saved addon is a small piece of JSON that points at files:

| Kind                                                               | Saved as                                     |
| ------------------------------------------------------------------ | -------------------------------------------- |
| Sprite, terrain, object, weapon, trophy, race car, artillery piece | A WebP picture, with its frames and poses    |
| Background                                                         | WebP layers and a color                      |
| Sound effect                                                       | WAV                                          |
| Music                                                              | Ogg, with Opus inside                        |
| Screen                                                             | JSON that Splat Labs' own code animates      |
| Character, Family                                                  | Splat Script for the Adventure or Platformer |

**Proposed:** the pictures and sounds come first. Screens, Characters and
Families only mean something in Splat Labs' own games, so they are left out. An
addon from the Boss and Enemy Maker is also saved as flat frames, so it can come
along as a sprite.

### How a script names one

**Decided:** by a name in quotes, of two kinds.

- **A path**, like `my picture = "../../addons/hammer.addon"`. It starts from the
  folder of the script it is in, and a name alone is a file beside that script.
  The file is a zip of its `addon.json`, with its pictures and sounds beside it.
  (Changed on 2027-01-01. It was a name, which was looked for in `addons`.)
- **An address**, like `draw "splatlabs.games/suZZxFQL3qe"`. It starts with a
  domain, and the rest is the addon's ID. The command fetches it from there.

As Go does for its packages: a name whose first part has a dot was to be an
address, and any other local. That no longer tells them apart: a path can begin
with `..`, and `elf.png` has a dot too. It is open until addresses are built.

**Decided:** the `addon.json` in `addons/hammer.addon` may point at an address too:
`{ "addon": 1, "use": "splatlabs.games/…" }`. Then a script names that
file, which a kid can read and type, and the long address is written
once.

Every addon on Splat Labs already has an ID to use: 11 letters, digits, `_` and
`-`. It only has to be shown, with a way to copy it. A button on the addon's
page could hand over the whole small file.

### How one gets in a game

**Built (2026-12-31):** Splat Labs exports an addon as one `.addon` file: a zip of
its folder. `splat import hero.addon` and the Import button in Splat Studio check
it, and put it in `addons`, every kind of addon. A file that only points at an
address is refused, as nothing is downloaded.

**Built (2027-01-01):** it stays that one file, `addons/hero.addon`, with the same
bytes. Nothing is unpacked to the disk. A file in an addon has a path, as if the
addon were a folder: `addons/hero.addon/walk-down.png`. Only Go knows that it is a
zip, and it reads the part that is asked for. An addon that can't be read stops
only a game that shows it, and `splat check` says what is wrong with the others.

A game doesn't read the scripts in its addons. A character from Splat Labs has
words that only Splat Labs knows.

### The file format

**Decided (2026-12-30):** the addon specification
(splatscript.com/spec/addons/) says what `addon.json` holds, which files an
addon has, and what an address becomes: `splatlabs.games/<id>` is
`https://splatlabs.games/<id>/addon.json`, with its files beside it. Its `files`
table (each file's size and SHA-256) and its `revision` are what the manifest
below needs. An addon says how many of its pixels are one cell (`cell`). Music
is Ogg with Opus in version 1.

### Which domains

**Decided:**

- `splatlabs.games` and `splathub.dev` are fetched from without a question.
- Any other domain is allowed, so others can keep addons of their own. The
  command asks once before the first download from it ("This game wants pictures
  and sounds from example.com"), and remembers the answer.

### Only published addons

**Decided, for now:** an addon that isn't published can't be fetched. So the
command needs no sign-in, every file from Splat Labs has passed its review, and
a game still works when it is shared with a friend.

To try an addon before publishing it, a kid can download its files from the
site, where they are signed in already, and use it as a local addon.

### When they are fetched

**Decided:** when `splat run` first plays the game. The command finds every
addon the scripts name, and downloads them in a "Loading" stage of the game. It
keeps a manifest of what it has, to update addons later and not do work twice.

**Proposed:**

- **The host finds the names.** It already answers `Need` with the libraries a
  script wants before it starts (`packages/game-core/src/messages.ts`). Addons go in the same
  answer, and Go does the downloading.
- **Names are written out.** The words for addons take `{text}`, which is words
  in quotes, and never `{value}`. Then every name is known before the game
  starts, and nothing is downloaded in the middle of it.
- **The manifest has** each addon's address, its revision (Splat Labs numbers
  them already), and each file's size and hash. The addon file itself gives the
  last two (`revision`, `files`).
- **The files go in the game's folder**, in a folder of the command's own beside
  `.save`. They aren't cleared by `--new`. The game then plays with no network,
  and goes whole to a friend. The command never rewrites a file the kid wrote.
- **Updates are asked for.** The command looks when a name is new, and
  otherwise only when told to. A look that fails never stops a game that has its
  files.
- **A way to use only what is here**, with no network, for `splat check` and
  the tests in `tests`.

### What is let in

**Proposed.** These are files from the internet, handed to a webview, and a game
from someone else chooses the address. So, for every domain, the two trusted
ones too:

- HTTPS only.
- No addresses inside the home network, by number or by a domain that points
  there.
- No redirect to another host.
- An addon's files come from the same domain as its JSON.
- A limit on size, and only the kinds of file an addon has.
- Files are named here, from the address. Never from what the server sends.
- The first fetch is pinned by its hash. A domain can't change an addon under a
  game unless an update is asked for.
- Local names go through `internal/files`, as the names of imports do, so
  `"../hammer"` gets nowhere.

## Keys and the mouse

**Decided:** scripts can hear the keyboard and the mouse, in the game window
first. Nothing of it is for the terminal or for Splat Labs yet.

### The mouse

```splatscript
when the mouse button is clicked
  log trigger x
  log trigger y
end

when the right mouse button is clicked
  log trigger column
  log trigger row
end

when the mouse moves
  log trigger x
  log trigger y
end
```

**Decided:**

- **`trigger x` and `trigger y` are pixels in the window.** This is the one
  place a script is told the dots of the screen. Everything else it is told
  still comes from the grid of cells (see `camera.splatscript`).
- **A click brings the cell too:** `trigger column` and `trigger row`. A script
  that draws its own buttons uses the pixels, and one that wants to know which
  cell was clicked doesn't have to work it out.
- **Game and level scripts hear the plain click.** They aren't things on the
  screen, so "I was clicked" means nothing to them. They get where the click
  was.
- **`when the mouse moves` starts once a tick at most,** with where the mouse is
  now.
- **A button let go has a rule too,** `when the mouse button is released`, so a
  script can tell a drag.

### The keyboard

```splatscript
when a key is pressed
  log trigger key
  # logs for example "Enter" or "g" or "Ctrl+g"
end
```

**Decided:**

- **`when a key is pressed`** starts on any key, and `trigger key` is its name:
  `"Enter"`, `"g"`, or `"Ctrl+g"` when keys are held together.
- **There are no rules for one key.** A script that wants only Enter checks
  `trigger key` inside `when a key is pressed`.
- **A key let go and a key held down:** `when a key is released`, with the same
  `trigger key`, and a check, `if the "Left" key is down`. A press starts its
  rule once, so moving for as long as a key is held needs the check.
- **Key names are a set list.** Letters and digits are themselves. The others
  have names: `Enter`, `Space`, `Escape`, `Up`, `Down`, `Left`, `Right` and so
  on. Capitals don't matter in the check.
- **Keys held together are written in one order:** `Ctrl+Shift+g`.
- **A key held down starts its rule once,** not again and again as the keyboard
  repeats it.

### Who hears them

**Decided:** every script with the rule hears it, as with a trigger. A thing in
a level runs one rule at a time, so a key press cuts off what it was doing. These
rules belong mostly in game, level and hero scripts.

## Still open

1. **Does Splat Hub review what it keeps?** No question is asked for
   `splatlabs.games` because its files pass review. If Splat Hub has no review,
   trusting it the same way is another promise.
2. **An addon that is taken down.** A game that fetched it has its own copy, and
   keeps working. That is right when its maker unpublishes it, and likely wrong
   when a moderator takes it down. The look for updates may need to answer "this
   one is gone". **Answered by the addon specification:** 404 is "no such
   addon" and 410 is "taken down". On 410 the command should stop using its
   copy.
3. **Music on a Mac.** Music is Ogg with Opus. By one report that wasn't
   confirmed, a Mac's webview plays Ogg only from about macOS 15.4. The command
   can't convert sound, so Splat Labs may need to give music in a format every
   system plays.
4. **The 60 letters of `{text}`.** An address at Splat Labs is 27 letters. A
   long domain with a deep path could run out. An address can be 200 letters. A
   pointer file keeps a long one out of scripts.
5. **What others have to serve.** A short written contract: which address a name
   becomes, the JSON it answers with, the kinds and sizes of file.
   **Answered:** chapter 2 of the addon specification.
6. **Where the answer about a domain is kept**, and whether a grown-up can set
   it.
7. **The words.** `draw`, the window's and the camera's settings, and the rest,
   in splat-script: also new forms like `32x32` and `{Window} columns`. A new
   part that can be turned off goes in `Features` in
   `internal/engine/messages.go`.
8. **Windows and Mac.** Run the window there before building on it, and its
   title, icon, size, place and state, which have only run on Linux. On
   Windows, see whether a width in dots means the same when the screen is
   scaled.
9. **The window file's name.** Its settings describe a screen as much as a
   window. `screen.splatscript` may fit better, though `internal/screen` is the
   terminal's package already.
10. **Pictures that aren't one cell.** An addon has its own size, and a boss may
    want four cells. And whether a thing can be between two cells as it moves. A
    slanted view needs pictures taller than a cell, pinned at their feet. An
    addon's `cell` says how many of its pixels are one cell. Where a bigger
    picture sits is still open.
11. **Which perspectives there are, and their words.** Two are proposed: from
    the side, and top-down. What each one changes is under Perspective.
12. **Where a level says how big it is**, if there is a camera.
13. **What happens when the hero is hidden:** see-through, an outline, or left
    to the script. Splat Labs does none of these.
14. **A window that isn't the grid's shape.** Bars at the sides, or more of the
    level in view, as Splat Labs does. Showing more only works when the level is
    bigger than the view. It also means the columns and rows in view change with
    the window, which goes against "The mode is set once".
15. **How much of the Platformer's camera comes for free.** Looking ahead and
    gliding are what make a view from the side feel right. They are also the
    most work of anything here.
16. **The test that keeps the network out. Decided:** `TestNoNetwork` in
    `internal/cli` allows those packages only where the window package brings
    them, so nothing else of ours can. The other ways were to keep a copy of
    Glaze without its helper, or to run the window as a program of its own.
    This one was the least work. It also turns a promise the build kept into
    one that the test and the window package's code keep together: the code
    for a network is in the program, and nothing uses it.
17. **Keys and the mouse, the rest.** What the column and row are when the
    mouse is over a bar beside the grid. How a key held with Shift is named
    (`Shift+g` or `G`), and the full list of key names. Whether a script can
    read the window's size in pixels, which it needs to make sense of x and y in
    a window that can be dragged to any size. Whether a thing's own script gets
    `when I am clicked`.

# A window for games: the plan so far

A plan, as of 2026-12-29. Nothing here is built. It says what was decided, what
is only proposed, what was tried, and what is still open.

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

Every script here is an example. What the words are, and what they mean, belongs
in [splat-script](https://github.com/splatlabsgames/splat-script), as for the
rest of the language.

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
my ground = "grass"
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
- **`ground`**: what a cell shows when nothing is drawn in it.
- **`perspective`**: where the viewer is. It decides what a row means, what is
  drawn in front of what, and what the camera does by itself (see Perspective
  below).

This is the step up from the terminal. A terminal is a grid of letters, and this
is a grid of pictures. Kids put things at a column and a row, and never think in
the dots of a screen.

It fits the folder: a game's files get their meaning from their names
(`host/src/folder.ts`), each with its `my … = …` lines and `when` blocks. The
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
  they are for the whole game. Only `ground` may change, so a level can have
  another floor.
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

- **A local name**, like `draw "hammer"`. It means the file
  `addons/hammer.json` in the game's folder.
- **An address**, like `draw "splatlabs.games/suZZxFQL3qe"`. It starts with a
  domain, and the rest is the addon's ID. The command fetches it from there.

As Go does for its packages: a name whose first part has a dot is an address,
and any other is local.

**Decided:** `addons/hammer.json` may point at an address too. Then a script
says `draw "hammer"`, which a kid can read and type, and the long address is
written once. So the file has one shape with two uses: it points at files beside
it, or at an address whose JSON points at its own files.

Every addon on Splat Labs already has an ID to use: 11 letters, digits, `_` and
`-`. It only has to be shown, with a way to copy it. A button on the addon's
page could hand over the whole small file.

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
  script wants before it starts (`host/src/messages.ts`). Addons go in the same
  answer, and Go does the downloading.
- **Names are written out.** The words for addons take `{text}`, which is words
  in quotes, and never `{value}`. Then every name is known before the game
  starts, and nothing is downloaded in the middle of it.
- **The manifest has** each addon's address, its revision (Splat Labs numbers
  them already), and each file's size and hash.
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
   one is gone".
3. **Music on a Mac.** Music is Ogg with Opus. By one report that wasn't
   confirmed, a Mac's webview plays Ogg only from about macOS 15.4. The command
   can't convert sound, so Splat Labs may need to give music in a format every
   system plays.
4. **The 60 letters of `{text}`.** An address at Splat Labs is 27 letters. A
   long domain with a deep path could run out.
5. **What others have to serve.** A short written contract: which address a name
   becomes, the JSON it answers with, the kinds and sizes of file.
6. **Where the answer about a domain is kept**, and whether a grown-up can set
   it.
7. **The words.** `draw`, the window's and the camera's settings, and the rest,
   in splat-script: also new forms like `32x32` and `{Window} columns`. A new
   part that can be turned off goes in `Features` in
   `internal/engine/messages.go`.
8. **Windows and Mac.** Run the window there before building on it.
9. **The window file's name.** Its settings describe a screen more than a
   window: "my ground" reads oddly for a window. `screen.splatscript` may fit
   better, though `internal/screen` is the terminal's package already.
10. **Pictures that aren't one cell.** An addon has its own size, and a boss may
    want four cells. And whether a thing can be between two cells as it moves. A
    slanted view needs pictures taller than a cell, pinned at their feet.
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
16. **Keys and the mouse, the rest.** What the column and row are when the
    mouse is over a bar beside the grid. How a key held with Shift is named
    (`Shift+g` or `G`), and the full list of key names. Whether a script can
    read the window's size in pixels, which it needs to make sense of x and y in
    a window that can be dragged to any size. Whether a thing's own script gets
    `when I am clicked`.

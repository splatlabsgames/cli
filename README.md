# splat

Runs games written in [Splat Script](https://splatscript.com) in a terminal.

## Install

With [Node](https://nodejs.org) 18 or newer:

```bash
npm install --global splatscript
```

The package is called `splatscript`, and the command it gives you is `splat`.

Or download it from [the releases](https://github.com/splatlabsgames/splatscript/releases).
It is one file that needs nothing else, for Linux, Mac and Windows, on x64 and arm64.
Unpack it and put `splat` in a folder that is in your `PATH`.

The downloads aren't signed yet, so a Mac or Windows may stop one from starting. One
from npm isn't stopped.

- **Mac:** `xattr -d com.apple.quarantine splat` lets it start.
- **Windows:** choose "More info", then "Run anyway".

Each release has a `checksums.txt` to compare a download with.

## Use

```bash
splat run my-game               Plays the game in a folder
splat run hello.splatscript     Runs one script
splat check my-game             Lists the problems, and runs nothing
splat test my-game              Runs the tests in every script of a folder
splat test maths.splatscript    Runs the tests in one script
splat words                     Lists the words for a terminal and a game
splat format my-game            Formats every script in a folder
splat import hero.addon         Puts an addon from Splat Labs in the game
splat export my-game            Makes one file of the game, to play it online
```

Without a name, `run`, `check` and `export` use the game in the folder you are in,
and `test` and `format` do every script in it. `import` always uses that game.

## A game

```text
my-game/
  game.splatscript              {Game}: what happens first
  hero.splatscript              {Hero}: the player
  window.splatscript            {Window}: the game's window, if it has one
  treasure.splatscript          import "treasure"
  dialog.json
  families/
    goblins.splatscript         {goblins}: what every goblin does
  addons/
    goblin.addon                an addon from Splat Labs, for a picture
  images/
    tree.png                    a picture of the game's own, for a level
  levels/
    first/
      level.splatscript         {first}
      level.json                what the level looks like in the window
      enemy1.splatscript        {enemy1}
      enemy1.png                what it looks like, unless its script says
    second/
      level.splatscript         {second}
      enemy1.splatscript        {enemy1}, another one
```

Where a file is says what it is, so nothing lists them. A `-` or `_` in a name is a
space: `lamp-post.splatscript` is `{lamp post}`. All of these can be left out, but a
game with more than one level needs a `game.splatscript` that says which to play.

```splatscript
when the game starts
  say "The Gray King has stolen every color."
  play the {first}
end
```

They start in this order:

1. The game: `when the game starts`
2. The hero: `when I join`
3. The level, once one is played: `when the level starts`
4. The things in it, by name: `when I start`
5. The game and the level: `when any {Heroes} enters`

When nothing is going on any more, the player picks what to do from a menu. It is
made from what the scripts in the level can hear. A level the hero leaves stops
where it is, and goes on when the hero is back.

No time passes while the player is asked something.

### Its words

| Written                                             | Does                                                        |
| --------------------------------------------------- | ----------------------------------------------------------- |
| `say "Hello!"`                                      | Shows it                                                    |
| `say "Hello!", "green"`                             | Shows it in a color                                         |
| `@x = the answer to "Fish?" with yes, no`           | Lets the player pick one                                    |
| `@x = the typed answer to "Your name?"`             | Lets the player type anything                               |
| `cry "It broke"`, `cry "It broke", "red"`           | Writes it to stderr, where `say` writes to stdout           |
| `terminal clear`                                    | Takes away what was shown. `clear the screen` does the same |
| `terminal cursor column = 5`                        | Moves the cursor to that column of its row                  |
| `terminal cursor row = 5`                           | Moves the cursor to that row, in its column                 |
| `@row = terminal cursor row`                        | Where the cursor is. Also `terminal cursor column`          |
| `play the {second}`, `play @next`                   | Goes to that level                                          |
| `{Game}'s level`, `{Levels}`                        | The level being played, and all of them                     |
| `I lead to the {second}`                            | A level's way out, in the menu                              |
| `lock the {second}`, `unlock the {second}`          | Takes a level's way out of every menu, and back             |
| `if the {second} is locked`                         | Also `is unlocked`                                          |
| `my name = "Rosa"`                                  | What a thing or a level is called                           |
| `my color = "blue"`                                 | The color of what a thing or a level says                   |
| `when the {Hero} talks to me`                       | Puts "Talk to" in the menu                                  |
| `when the {Hero} looks at me`                       | Puts "Look at" in the menu                                  |
| `hide me`, `hide the {barrel}`                      | Takes a thing out of the menu                               |
| `bring me back`, `bring back the {barrel}`          | Puts it in again                                            |
| `if the {barrel} is hidden`, `if I am hidden`       | Asks whether it is out                                      |
| `my family = {goblins}`                             | Puts a thing in a family                                    |
| `my health = 5`                                     | Puts "Attack" in the menu, for a thing                      |
| `my attack damage = 2`                              | How much its attacks take. It is 1 at first                 |
| `attack the {Hero}`                                 | Hits back                                                   |
| `when I get hurt`, `when I am beaten`               | Hears how a fight goes                                      |
| `when {boss} is beaten`                             | The same, about another                                     |
| `{Game} give 5 coins to the {Hero}`                 | Also `"Map"` for a thing to carry, and `take … from`        |
| `if the {Hero} has at least 3 coins`                | Asks what the hero has                                      |
| `the number of "Map" in the {Hero}'s bag`           | Counts one thing                                            |
| `{Game} is won with "…"`, `{Game} is lost with "…"` | Ends the game                                               |

The colors are red, yellow, green, blue, purple, cyan, gray and rainbow, and "normal"
is none. `say @words, @color` takes both from variables.

`my color` is for everything a thing or a level says, and for a thing's name in the
menu. A rule can change it. A color after `say` is used instead of it.

The player's terminal decides how each color looks. There are none when what is shown
goes to a file, or with `NO_COLOR` set, so the words should make sense without them.

The cursor is where the terminal writes next. Columns and rows count from 1 at the top
left of the terminal's window, and a number past an edge stops at the edge. After
`terminal clear` it is at column 1 of row 1. `say` writes from the cursor and then goes
to the start of the next row, so a line written on the last row moves everything up by
one. `terminal cursor row = terminal cursor row + 2` works, as does any math.

`splat` asks the terminal itself where the cursor is, so what a script reads is right
after the player has typed, and after a line too long for the terminal. When what is
shown goes to a file there is no cursor: the steps that move it do nothing, and reading
it gives nothing.

A hidden thing still hears what happens and can still be told things. It only isn't in
the menu, so the hero can't talk to it, look at it or attack it. `play` still goes to a
locked level: a lock only takes the way there out of the menus.

The hero has 10 health unless its script says otherwise. With none left, the game
is lost.

A script sets only its own `my health` and `my attack damage`. For a sword or a meal,
give `hero.splatscript` a function, and let any other script tell the hero to do it:

```splatscript
learn to take the sword
  my attack damage = 3
end
```

```splatscript
when the {Hero} looks at me
  {Hero} take the sword
end
```

Every rule has a sender. One that the game starts by itself, like `when I start` or
`when the {Hero} talks to me`, is sent by the game: `{sender}` is the `{Game}` in it,
and `sender name` is the game's name. In a script that is run alone, `sender name` is
"The game", and `{sender}` points at nothing.

### Families

A family is a script that many things share. It goes in the `families` folder, and its
file's name is its ID: `families/goblins.splatscript` is `{goblins}`.

```splatscript
my color = "green"
my health = 2

when the {Hero} talks to me
  say "Grr."
end

learn to cheer
  say "Hooray for goblins!"
end
```

A thing joins with one line at the top of its own script. That can be all of it:

```splatscript
my family = {goblins}
```

The family's settings, rules, functions and `my @variables` are then the thing's own, and
each thing in it has its own copy of the variables. What the thing's own script says
wins: its own `my health`, a rule for the same event, a function with the same name. In
such a rule, `parent` runs the family's rule too.

```splatscript
my family = {goblins}
my name = "the Chief"
my health = 5

when the {Hero} talks to me
  parent
  say "I am the chief."
end
```

`parent` with a rule's first line runs another of the family's rules, and with a
function's name it runs the family's own, where the thing has one with that name too:

```splatscript
when the {Hero} talks to me
  parent when I get hurt
  parent cheer
end
```

A thing names its own family as `{Family}`, after `is in`, and the others in it as
`{Siblings}`:

```splatscript
if {grunt} is in {Family}
repeat for @other in {Siblings}
```

These are for a thing in a level. In the game's script, the hero's or a level's, and in
a script that is run alone, they are errors.

Any script can use the family's ID for all of its things in the level being played:

```splatscript
all {goblins} cheer
if {grunt} is in {goblins}
@one = a random one of {goblins}
repeat for @goblin in {goblins}
```

A thing is in one family, and a family isn't in a family. Once a thing is beaten, `all`,
`a random one of` and `repeat` leave it out. `check` says so when a thing names a family
that has no script.

### A window

A game with a `window.splatscript` has a window of its own, beside the terminal. The
player can move it and drag it to any size. A game without that file has none, and
plays as ever.

```splatscript
my columns = 20
my rows = 12
my tile size = 32
my perspective = "top-down"
my background = "green"

when I start
  say "The window has opened."
end
```

The window's screen is a grid of cells: `my columns` across and `my rows` down, each
`my tile size` dots big. The grid is made bigger or smaller to fit the window, and
keeps its shape. `my perspective` is where the viewer is, `"top-down"` or `"side"`.
These four are read before the game starts, so they are written out at the top of the
script, and stay as they are. A script that leaves them out gets 16 columns, 12 rows,
tiles of 32 and `"top-down"`.

`my background` is the color behind everything the window shows. It is written as CSS
writes a color: a name, like `"green"` or `"light blue"`, or a code, like `"#FF0000"`.
It can change while the game is played, and another script changes it with
`{Window} background = "#FF0000"`.

The window's script can also say what the window is called, which picture it has, and
where it is:

```splatscript
my title = "Adventure Game"
my icon = "icons/game_icon.png"
my width = 800
my height = 480
my x = 100
my y = 50
my state = "maximized"
```

| Setting                 | What it is                                                          |
| ----------------------- | ------------------------------------------------------------------- |
| `my title`              | What the top of the window says. Until it is set, the folder's name |
| `my icon`               | The window's small picture: a PNG file in the game's folder         |
| `my width`, `my height` | How big the window is inside its edges, in dots of the screen       |
| `my x`, `my y`          | How far its top left corner is from the screen's, in dots           |
| `my state`              | `"normal"`, `"minimized"` or `"maximized"`                          |

All of these can change while the game is played, and can be read: `@wide = my width`.
Another script writes `{Window}` for `my`: `{Window} title = "Level 2"`,
`{Window} width = {Window} width / 2`. What a script reads is where the window is now,
so when the player drags it, `my x` and `my width` change too. `my x` is nothing until
the system says where the window is.

Not every system does all of it. Under Wayland on Linux a program can't say where its
window goes or read where it is, so `my x` and `my y` do nothing there. On a Mac the icon
is the one in the Dock.

On Linux the icon shows at the top of the window, left of its title, and in the dock and
where you switch between windows. A desktop like Ubuntu's draws no icon at the top of a
window, so `splat` draws the top of a game's window itself, to look like the others. For
the dock, the desktop finds the icon through a launcher file, so `splat` writes one for
the game in your home folder:
`~/.local/share/applications/splat-….desktop`. It stays there for the next time the game
is played, and it can be deleted. The first time a game with an icon is played, the
desktop takes a few seconds to show the icon.

The window shows its background, and [the level and the things in it](#pictures-in-the-window).
The keyboard and the mouse are still to come.

The window's script starts before the game's, with `when I start`. Other scripts name
it `{Window}`: `{Window} columns` and `{Window} rows` are its numbers, which don't
change. In a game with a window, nothing else can be called `window`.

The window's script also has a rule for each thing that happens to the window:

```splatscript
when I open
  say "Hello!"
end

when I resize
  @wide = my width
  @tall = my height
  say "Now I am @wide by @tall."
end

when I minimize
  say "Put away."
end

when I maximize
  say "As big as the screen."
end

when I close
  say "Goodbye!"
end
```

| Rule              | Starts when                                                     |
| ----------------- | --------------------------------------------------------------- |
| `when I open`     | The window comes onto the screen, each time the game is run     |
| `when I resize`   | The window gets wider, narrower, taller or shorter              |
| `when I minimize` | The window is put away                                          |
| `when I maximize` | The window is made as big as the screen. It is resized then too |
| `when I close`    | The window is closed                                            |

- A rule starts whoever did it: the player, with the mouse, or a script, with
  `{Window} width = 640` or `{Window} state = "minimized"`.
- `when I resize` starts once the window has stopped changing, with its new size. Moving
  the window starts no rule, and neither does going back to `"normal"`.
- `when I open` starts again when a kept game is gone on with. `when I start` doesn't.
- `when I close` starts however the window is closed: with its close button, with `q`,
  with Ctrl+C, and when the game is won, lost or played out. The window is gone by then.
  The rule has 5 seconds of the game's time, which pass at once: `wait 2 seconds` in it
  doesn't hold the terminal up. Nothing can be asked of the player in it. What it changes
  in the game isn't kept for the next time, and a file it writes with `save` is.
  It doesn't start after `exit`, which ends everything at once.
- The window's script doesn't wait for the player. While the menu or a question waits for
  an answer, time stands still for every other script, and goes on for the window's: its
  rules start when the window is dragged, and its timers run. The other scripts rest
  then, so what it tells them to do in that time isn't done.
- With `--no-window` no window opens or closes, so `when I open` and `when I close`
  don't start. The others start when a script changes the window.

All of the window's words are Splat Script's own, and the
[specification](https://splatscript.com/spec/) has them in its chapter on windows.

Closing the window leaves the game. It isn't kept, so the next `run` begins again.
`--debug` shows the edges of the cells. `--no-window` plays the game without opening the
window, for a computer with no display.

On Linux the window needs WebKitGTK, which Ubuntu has as `libwebkit2gtk-4.1-0`.
Windows and a Mac come with what it needs.

### Pictures in the window

The window draws the level that is played, and the things in it. Its pictures are files
in the game's folder, of two kinds: a picture of your own, which is a PNG, a JPEG or a
WebP, and an addon from Splat Labs, which is an `.addon` file. They can be in any folder
of the game.

The easiest way is to put the picture beside the script, with the same name: then
`gnome.png` is what `gnome.splatscript` looks like, and `hero.png` the hero. Or the
script says which picture it is, and where the thing is:

```splatscript
my name = "a goblin"
my picture = "../../images/goblin.png"
my column = 4
my row = 3
my direction = "left"
```

| Setting               | What it is                                                  |
| --------------------- | ----------------------------------------------------------- |
| `my picture`          | The path of its picture, from the folder its script is in   |
| `my column`, `my row` | The cell it is in. Column 1 and row 1 are the top left cell |
| `my direction`        | The way it faces: `"left"`, `"right"`, `"up"` or `"down"`   |

So in `levels/den/gnome.splatscript`:

| Written                               | The file                                                    |
| ------------------------------------- | ----------------------------------------------------------- |
| `my picture = "elf"`                  | `levels/den/elf.addon`, or `levels/den/elf.png`             |
| `my picture = "elf.png"`              | `levels/den/elf.png`                                        |
| `my picture = "../../images/foo.png"` | `images/foo.png`                                            |
| Nothing                               | `levels/den/gnome.addon`, or `levels/den/gnome.png`, if any |

A name alone is only looked for in that one folder. It can leave out its ending, and then
`.addon`, `.png`, `.jpg`, `.jpeg` and `.webp` are tried, in that order. A path to another
folder needs the ending. Capitals don't count. `my picture` can have 64 letters, and an
`@` in a file's name is written `\@`. In the
script of a family the path starts from `families`, for every thing in it.

Every script in a level's folder is on the level. A thing whose script doesn't say where
it is is in the first empty cell, counted from the top left, a row at a time. An empty
cell has nobody in it, isn't where the hero starts, and has nothing `on top` of the
ground. Its `my column` and `my row` are that cell's, for its rules to read and change.
The things without a cell of their own take them in the order of their names, so such a
thing can be in another cell once something else takes or leaves one. Write `my column`
and `my row` to keep it where it is. With only one of them, it is in the first empty cell
of that column or row.

The hero's script has the same four. A thing with a picture is drawn, unless it is
hidden, and the hero once they have a picture and a cell. With a direction it shows the addon's
picture for walking that way, where the addon has one. A picture stands still: nothing
in the window moves by itself yet.

All four can change in a rule, and be read: `my column = my column + 1`. Another script
can read them, as `{goblin}'s column`, and can't change them. `my picture` is always
written out in quotes, as the game finds every picture before it starts.

What is under the things is in the level's `level.json`, beside its
`level.splatscript`:

<!-- prettier-ignore -->
```json
{
  "level": 1,
  "key": { "g": "../../addons/grass.addon", "t": "tree.png" },
  "ground": [
    "gggg",
    "gggg",
    "gggg"
  ],
  "on top": [
    "..t.",
    "....",
    "t..."
  ],
  "hero": { "column": 2, "row": 3 }
}
```

Every character in a row is one cell, and the top row is first. `key` says which
picture or addon each character is, by its path from the level's folder, and `.` is a
cell with nothing in it. `ground` is drawn first, then
`on top`, then the things from the top row down, and the hero. `hero` is the cell the
hero is put in when they enter the level. A level can have from 1 to 200 cells across
and down. One that is bigger than the window shows its top left part, as nothing moves
the view yet.

A picture is made to fit the cells. One of your own is one cell wide, and its height
follows its shape. An addon says how many of its dots are one cell. A picture that is
taller than a cell, like a tree, stands on the bottom edge of its cell.

A level can also show a picture of your own anywhere, of any size. `level.json` lists
those after `hero`:

<!-- prettier-ignore -->
```json
  "images": [
    { "file": "../../images/cloud.png", "column": 3.5, "row": 2, "width": 2, "turn": 30 }
  ]
```

`file` is the picture's path from the level's folder, and can't be an addon. `column` and `row` say where its middle is:
`3` is the middle of column 3, and `3.5` is the edge between columns 3 and 4. `width`
is how many cells wide it is, from 0.1 to 200, and its height follows the picture's own
shape. `turn` is how far it is turned, in degrees clockwise, and can be left out. The
images are drawn over `ground` and `on top`, and under the things and the hero, in the
order they are listed: the last one is on top. A level can have 200 of them.

A picture that is drawn is a PNG, a JPEG or a WebP file, of 4 MB at most, and a game
can show 16 MB of them.

`splat check` says when a script or a `level.json` names a picture or an addon the game
doesn't have, when a `level.json` is written wrong, and when a thing or an image is
placed outside its level. Nothing is downloaded: an addon that only says where it is kept can't be drawn.
It also checks every addon in the game. What is wrong with one is a warning, unless
something in the game shows it.

The game is still played with the menu in the terminal. The keyboard and the mouse
don't do anything in the window yet.

### Stopping and going on

`q` in the menu stops, and so does Ctrl+C anywhere. The game is kept as it is, and
the next `run` offers to go on from there. That works only while its scripts stay
the same. After a change, it offers to begin again. Saying no to going on removes the
kept game there and then.

Closing a game's window is different: that leaves the game, and nothing is kept. A game
kept before, and gone on with, is removed too.

In a game with a window, the window is closed first, and its `when I close` rule runs
before the game is kept. The game is kept as it was before the rule.

### Options

- `--new` begins again, without what the game kept and wrote. It asks first.
- `--debug` shows what the scripts `log` and `dump`, and remarks about their steps, like
  dividing by 0. Players don't see those.
- `--level second` begins at that level, to try it out. The game and the hero still
  start first. It neither uses nor changes the kept game.
- `--seed 7` gives the same chances each time.
- `--no-window` plays a game that has a window without opening it.
- `--disable import,files,exit` turns parts of the language off.

## One script

A script by itself can use `say`, with colors too, ask questions, and has the whole
language, with `import`, files and `exit`.

```splatscript
when I start
  say "Hello!"
  wait 1 second
  exit "Goodbye!"
end
```

It is over when it says `exit`, or when nothing is running and no timer is still
to come. `--seed` and `--disable` work here too.

## Testing

A script can have tests of itself: rules that begin with `when testing`. They are
part of Splat Script, and no game starts them. `splat test` does, and `splat run`
never.

```splatscript
learn double with @n
  give back @n * 2
end

when testing
  test "doubles 20" if (double with 20) == 40
  test if (double with 0) == 0
end
```

```bash
splat test maths.splatscript
```

```
maths.splatscript
  passed  maths

1 test: 1 passed
```

Each `test if` line is a check. The test passes when every check in its rule ran and
was true. When it fails, each check is listed, with the line it is on:

```
maths.splatscript
  failed  maths
            passed       doubles 20
            failed       @x == 41 (line 13)
            not checked  never reached (line 15)

1 test: 1 failed
```

- **`not checked`** is a check in the test's rule that was never reached, like one
  under an `if` that was false. It fails the test.
- **A check in another rule, or in a function, counts when the test gets there.** One
  that it never got to is listed as `skipped`, and fails nothing.
- **The script doesn't start.** `when I start` doesn't run in a test. After that the
  script works as it always does: a test can call its functions, broadcast a message, wait.
- **No clock.** `wait 2 seconds` takes no time to watch. A test is over when nothing is
  going on any more. One still going after 10 seconds of its own time is stopped, and
  has failed.
- **One rule at a time, as always.** A timer or a `when` rule that starts while the
  test is going takes over from it. Then the test has failed, and says so. A rule for a
  message doesn't: the test goes on when it is done. One that starts while the test
  waits for that rule takes over from both, and the test says that too.
- **Nobody answers.** A test that asks a question has failed. A rule or function that
  asks is tested with [a spy](#a-spy-on-a-rule), which answers for the player.
- **What the script says isn't shown.** `--debug` shows it, with what it logs.
- **Nothing is kept.** A test can read the files beside the script, and what it wrote
  itself. What it writes is gone when the script's tests are over, and it never reads
  or changes `.save`.
- **The same chances each time**, unless `--seed` gives another number.

### More than one test

A test can have a name, in quotes after `when testing`. Each name is a test of its own,
so a script can have as many as it needs:

```splatscript
my @coins = 0

learn pay with @n
  @coins = @coins + @n
end

when testing "starts with no coins"
  test if @coins == 0
end

when testing "a payment adds up"
  pay with 2
  pay with 3
  test if @coins == 5
end
```

```
purse.splatscript
  passed  starts with no coins
  passed  a payment adds up

2 tests: 2 passed
```

- **A test without a name is called by its script's name.** A script can have one of
  those beside the ones with names.
- **They run in the order they are written, in one game.** What a test changes is still
  changed for the next one, and what it wrote to a file is still there.
- **A test that was stopped leaves that game behind.** That is one that took too long,
  asked a question, had another rule take over from it, or ended the game. The tests
  after it begin again, with the script as it is written and no files from before.
- **A check counts for the test that ran it.** One in a function counts for each test
  that calls it, and is `skipped` only when none did.
- **Two tests can't have the same name**, like any two rules with the same first line:
  only the first is used, and `splat check` says so. In a game's, a hero's or a level's
  script, where rules run side by side, the two are one test.
- **A name is its words.** A `@variable` in one isn't filled in.

### Before and after a test

Four more rules go around a script's tests. They are Splat Script's too, and
`splat test` starts them in the order the language gives:

| Rule             | Starts                               |
| ---------------- | ------------------------------------ |
| `before testing` | Once, before the script's first test |
| `before test`    | Before each test                     |
| `after test`     | After each test                      |
| `after testing`  | Once, after the script's last test   |

```splatscript
my @coins = 0

before test
  @coins = 10
end

when testing "a payment takes coins"
  @coins = @coins - 3
  test if @coins == 7
end

when testing "starts with ten again"
  test if @coins == 10
end
```

```
purse.splatscript
  passed  a payment takes coins
  passed  starts with ten again

2 tests: 2 passed
```

- **Each is over before the next starts.** Like a test, one goes on until nothing is
  going on any more, and is stopped after 10 seconds of its own time.
- **`before test` and `after test` are part of the test.** A check in one counts for
  the test, and one that failed or was never reached fails it. A test whose
  `before test` didn't get done isn't started, and has failed.
- **`after test` and `after testing` start whatever happened,** also after a test that
  failed or was stopped. What the script was still doing is stopped first. Only after
  `exit` they don't, as no script does anything after that.
- **`before testing` and `after testing` are listed when one failed:** a check in it
  failed or was never reached, or it was stopped. It is no test, so it is counted by
  itself:

  ```
  purse.splatscript
    failed  before testing
              failed       has a purse (line 4)
    passed  a payment takes coins
    passed  starts with ten again

  2 tests: 2 passed, and 1 rule around them failed
  ```

- **No test starts when `before testing` didn't get done.** Each has failed, and says
  so. `after testing` starts all the same.
- **A test that was stopped still leaves its game behind.** Its `after test` and the
  script's `after testing` start in that game first. The tests after it begin again in
  a new one, where `before testing` starts once more, and `after testing` at its end.
- **In a game, only the rules of the script that is tested start.** The game's
  `before test` is for the game's own tests, and not for the hero's. A thing has its
  family's four rules, but for those it has itself.
- **A script with no test** has none of them started.

`local` keeps what the tests set up apart from the script's own variables. In these
five rules, a variable that one of them makes `local` is theirs together:

```splatscript
my @coins = 3

before test
  local @coins = 10
end

when testing "a payment takes coins"
  @coins = @coins - 3
  test if @coins == 7
end

when testing "starts with ten again"
  test if @coins == 10
end
```

- **All five rules read and set it,** and it is kept from one to the next. What a test
  should not get from the one before is set again in `before test`, as here.
- **No other rule sees it, and no function.** They have the script's own `@coins`,
  which is 3 all along.
- **It is gone with its game.** After a test that was stopped, the tests begin again
  without it.
- **In any other rule, `local` makes a variable that rule's own,** until the rule ends,
  as it does in a function.

### A spy on a rule

A test can start one of the script's other rules, and ask how it went. `spy on`, with
the rule's first line after it, makes the spy. `do` starts the rule:

```splatscript
my @coins = 0

when I start
  @coins = 10
  test "starts with ten" if @coins == 10
end

when testing "the start fills the purse"
  @spy = spy on when I start
  do @spy
  test if @spy.happy
  test if the number of @spy.tests == 1
  test if @coins == 10
end
```

```
purse.splatscript
  passed  the start fills the purse

1 test: 1 passed
```

- **The rule runs for real,** and the test waits until it is over. What it changes is
  changed.
- **The spy says how it went.** `@spy.happy` is whether the rule came to its end, and
  `@spy.error` is why it didn't: `"Timed out"`, `"Stopped"` or `"No such rule"`.
  `@spy.tests` has each check the rule came to, with its `happy`, `words` and `line`.
- **The rule's own checks count for the test,** like those of any rule a test gets to.
- **A rule that goes on too long is stopped,** after 10 seconds of the game's time, or
  after what the test sets: `@spy.timeout = 3`. Then `@spy.error` is `"Timed out"`, and
  the test goes on. That fails nothing by itself: the test checks what it expects.
- **The time a test waits for a spy isn't the test's.** Its own 10 seconds don't run
  while the rule that is spied on does.
- **Another rule can still take over.** One that starts while the test waits takes over
  from the rule that is spied on and from the test. The test has failed, and says so.
- **`do @spy with 3` gives the rule values.** It gets them as what a message brought:
  `message 1st value`, or `message @count` for one given by name,
  `do @spy with @count = 3`.
- **Only in the five rules for testing.** Anywhere else a spy is an error, which
  `splat check` shows.

### A spy's answers

A rule that asks the player something is tested with a spy too. The test gives the
spy its `answers`, and each question the rule asks takes the next one:

```splatscript
when I start
  @name = the typed answer to "What is your name?"
  @drink = the answer to "Tea or coffee, @name?" with "tea", "coffee"
  say "@drink for @name"
end

when testing "the start asks for a name and a drink"
  @spy = spy on when I start
  @spy.answers = ["Sean", "coffee"]
  do @spy
  test if @spy.happy
  test if @drink == "coffee"
  test if @spy.asked.2 == "Tea or coffee, Sean?"
  test if the number of @spy.answers == 0
end
```

```
drinks.splatscript
  passed  the start asks for a name and a drink

1 test: 1 passed
```

- **An answer is what the player would type,** and is taken the same way: for a list
  to pick from, one of its lines, enough of one, or its number.
- **Nobody is asked,** and the question takes no time.
- **`@spy.asked` has each question it asked,** as words, in order.
- **An answer leaves `@spy.answers` when it is used.** What is left after the rule is
  still there, so a test can check that all were used.
- **With no answer left the rule is stopped,** and `@spy.error` is `"No answer"`. An
  answer that can't be taken stops it too: `"Wrong answer"`.
- **They are also for the functions the rule uses,** and for a rule it sets off with a
  broadcast.
- **A question the test asks itself still fails the test.** Only a spy answers.

### A spy on a function

`spy on` with a function's name makes a spy on that function. `do` starts it with
the values after `with`, and the spy has what it gave back in `gave`:

```splatscript
learn to double with @count
  give back @count * 2
end

learn to ask for a name
  local @typed = the typed answer to "What is your name?"
  give back @typed
end

when testing "double doubles"
  @spy = spy on double
  do @spy with 4
  test if @spy.gave == 8
end

when testing "ask for a name gives the name back"
  @spy = spy on ask for a name
  @spy.answers = ["Sean"]
  do @spy
  test if @spy.gave == "Sean"
end
```

```
functions.splatscript
  passed  double doubles
  passed  ask for a name gives the name back

2 tests: 2 passed
```

- **The name is the function's alone.** Its values come with `do`, in order or by
  name: `do @spy with @count = 4`.
- **Such a spy has the function's name in `@spy.learned`,** where a spy on a rule has
  `@spy.rule`.
- **It runs as a rule that is spied on does:** for real, with the same `timeout`,
  `happy`, `error`, `tests`, `answers` and `asked`.
- **Values the function doesn't take start nothing.** Then `@spy.error` is
  `"Wrong values"`.

`splat test` ends with code 1 when a test failed, or one of the rules around them, and
0 when all passed or there are none.

### A folder

```bash
splat test                      Tests every script in the folder you are in
splat test my-game              Tests every script in that folder
splat test hero.splatscript     Tests one script
splat test --line 5 hero.splatscript    Runs only its test that begins on line 5
```

A folder is done with the folders in it, in the order of the files' names. Only the
scripts with a `when testing` rule are run, and each is listed with its tests:

```
game.splatscript
  passed  game

hero.splatscript
  failed  hero
            failed       doubles (line 10)

levels/cellar/rat.splatscript
  passed  rat

3 tests: 2 passed, 1 failed
```

A script with errors can't be tested. Its problems are shown, it is named at the end,
and the command ends with code 1. In a folder, a script that has errors and no test is
left alone: `splat check` is for that.

### In a game

A script that is one of a game's is tested with its game around it, so the hero's
script can name `{Game}`, and a thing can tell the `{Hero}` to do something. That is so
for a script in a game's folder or in any folder in it, also when it is named by
itself: `splat test levels/cellar/rat.splatscript`. Any other script is tested by
itself.

- **Each script has a game of its own,** begun afresh. What one script's tests change or
  write, the next script's don't see.
- **The game doesn't start.** The window, the game and the hero are there, with their
  settings, but no `when the game starts`, `when I join` or `when I start` has run.
- **A level's script, or a thing's, is tested with the hero in that level.** The level
  and its things are there, and haven't started either. For any other script, no level
  is being played.
- **After that it is a game.** A test can `play the {cellar}`, and then that level and
  its things start as they always do. Nobody picks from a menu.
- **A check that another script runs counts for the test** that made it run, like one
  in a function the test tells the hero to do. When it fails, its line says which file
  it is in.
- **A library can have a test.** It is put in the game for that, and can name what the
  game has.
- **A family's tests are each of its things' tests,** after the thing's own. A thing's
  test stands for its family's with the same name, and one without a name for the
  family's without one. `splat test families/goblins.splatscript` tests each of the
  goblins.
- **A game that is won or lost under a test** stops it. Then the test has failed, and
  says so, unless it was done.
- **No window is opened.** A window's script is there all the same, and can be tested.

### For an editor

`splat test --json` writes the results for another program to read. Each line is one
object, written as soon as it is known, and its `is` says what it is:

| `is`      | What it tells                                                                          |
| --------- | -------------------------------------------------------------------------------------- |
| `tested`  | How the `tests` of one script went, and the `skipped` checks                           |
| `problem` | An error in a script, which then isn't tested                                          |
| `line`    | What a script says or logs, with `--debug`                                             |
| `end`     | How many tests `passed` and `failed`. It is last, unless the command had to be stopped |

```json
{"is":"tested","file":"hero.splatscript","tests":[{"name":"hero","file":"hero.splatscript","line":8,"passed":false,"checks":[{"text":"doubles","went":"failed","file":"hero.splatscript","line":10}]}],"skipped":[]}
{"is":"end","passed":0,"failed":1,"around":0,"notTested":[]}
```

- A `file` is written from the folder you are in. Lines and columns count from 1.
- A test's `line` is its `when testing`, which `--line` takes. Its `file` is another than
  the script's when the test is its family's.
- A check `went` "passed", "failed", "unchecked" or "skipped". One in a library's
  function has no `line`.
- `why` says what else went wrong in a test, and `around` that it isn't a test but
  `before testing` or `after testing`, which are listed only when they failed.

`splat run --json` plays a game, or runs a script, for another program that shows it.
It writes objects too, and nothing else:

| `is`      | What it tells                                                                    |
| --------- | -------------------------------------------------------------------------------- |
| `start`   | It can be played: whether it is a `game`, and whether it has a `window`          |
| `line`    | A line to show. Its `parts` are there when any of it has a color                 |
| `clear`   | What was shown is taken away                                                     |
| `ask`     | It waits for an answer to these `lines`. `wrong` is why the last one wouldn't do |
| `problem` | An error in a script, which then doesn't start                                   |
| `error`   | Why the command can't go on                                                      |
| `end`     | How it ended. It is always last                                                  |

```json
{"is":"ask","prompt":"> ","lines":[{"text":"1. Talk to the cat"},{"text":"q. Stop playing"}],"wrong":"Type a number from 1 to 1."}
{"is":"end","code":0,"words":"The cheese is safe.","ended":true}
```

- Each line on stdin is an answer. **The end of stdin stops the game** once every line
  was used, whatever the game is doing.
- A line's `kind` is "out" for what a script says, "cry" for what it wants on stderr,
  and "note" for what it logs and what is remarked about it. The `lines` of an `ask`
  came before it as `line` objects too.
- An `ask` whose answer is one of a list has `choices` too: each one's `text`, and the
  `answer` to write on stdin for it. A window can show them as buttons.
- `ended` is a game that was won, lost or played out, and `stopped` one that was still
  going: the player typed `q` or closed its window, or it was stopped.
- Such a game is never kept, and one that you stopped before is left as it is. So
  `--new` can't be used with it.

`splat words --json` writes the words in "Its words" as a vocabulary for
[`@splatscript/language`](https://github.com/splatlabsgames/splatscript-language), so an
editor can check scripts made for this command. A few lines about the hero's coins and
bag need code to be read, like `{Game} give 3 coins to the {Hero}`, and look wrong
without it.

## Formatting

```bash
splat format                    Formats every script in the folder you are in
splat format my-game            Formats every script in that folder
splat format hero.splatscript   Formats one script
splat format --check            Changes nothing, and says which it would change
```

`format` lays a script out the standard way, as the Format button in Splat Labs
does: two spaces for each level, one space between words, a blank line between
rules and after a `wait`, and a long step's parts one to a line. Only the lines
move. The words stay as they are, so a script with mistakes in it is formatted too.

A folder is done with the folders in it, and it doesn't have to be a game's. What
starts with a dot is left alone, like `.save`, and so is a link. Several scripts and
folders can be named at once. A script that is formatted already isn't written
again, and one that was written with Windows line endings keeps them.

`--check` ends with code 1 when a script isn't formatted, which suits a test that
runs by itself.

## Addons

```bash
splat import hero.addon             Puts the addon in the game you are in
splat import hero.addon --replace   Puts it in the place of the one that is there
```

Splat Labs can export an addon, like a hero you drew, as a file that ends with
`.addon`. `import` puts it in `addons`, in the game of the folder you are in, or of the
nearest folder above that has one. You can move it to another folder of the game, or copy
it there yourself. The addon stays one file, like `addons/hero.addon`: a zip,
with its `addon.json` and its pictures, sounds and scripts in it.

The addon is checked first. When something is wrong with it, `import` says what, ends
with code 1, and writes nothing. So it does when the game has an addon of that name,
unless you add `--replace`, and then the old one is gone.

**A game can draw an addon's pictures**, in [its window](#pictures-in-the-window). That
is all it can do with one yet: its sounds and scripts are in the file for when it can
do more. A script in an addon is no part of the game, and `run`, `check`, `test` and
`format` don't read it.

## One file of a game

```bash
splat export                        Makes one file of the game you are in
splat export my-game                Makes my-game.game, beside the folder
splat export my-game -o pond.game   Gives the file that name, or puts it there
splat export my-game --replace      Writes over a file that is there, and doesn't ask
```

`export` makes one file of a game's folder, whose name ends with `.game`. It is what
plays a game online: the web player,
[`@splatscript/web-player`](packages/web-player/README.md), plays it on a web page.

The game is checked first, as `check` does. When it has an error, `export` lists the
problems, ends with code 1, and makes no file. A warning doesn't stop it.

The file is named after the folder and goes beside it. `-o` gives another name or
another folder, and `.game` is added to a name that doesn't end with it. When there is
a file of that name already, `export` asks before it writes over it. Where nobody can
answer, like a test that runs by itself, it ends with code 1 and writes nothing, unless
`--replace` is there.

**What goes in the file** is what a game can use: its scripts, its `.json` and `.txt`
files, its PNG, JPEG and WebP pictures, its addons, and its folders, the ones with
nothing in them too.

- What starts with a dot stays behind, like `.save`. So a game's file never has what
  somebody wrote while playing.
- A file of another kind stays behind, like `notes.docx`, and so does a link, and a
  file whose name not every system can have. `export` names them: `Left out: notes.docx.`
- A file of a kind a game uses has to be one the game can use. When a picture isn't a
  picture, a `.json` file isn't plain text, an addon is broken, or a file is too big,
  `export` says which file and why, and makes no file of the game.

A game can be 64 MB in all, with no more files than a game can have.

The file is a zip. It starts with a `.splat.json` that says it is a game, with the
folder's name and the command's version:

```json
{ "game": 1, "name": "my-game", "splat": "0.12.1" }
```

The rest is in the order a disk is walked in, and no file has a date. So the same game
gives the same file, byte for byte, whenever and wherever it is exported.
[`@splatscript/game-core`](packages/game-core/README.md) reads it, and believes nothing
in it.

## What the command writes

What a script shows goes to stdout. What it writes with `cry`, its problems, and
remarks about its steps, go to stderr. The command ends with one of these codes, or the one the script
gives to `exit`:

| Code | What it means                                                                                  |
| ---- | ---------------------------------------------------------------------------------------------- |
| 0    | It went well.                                                                                  |
| 1    | The script has errors, or had to be stopped. Or `format --check` found some, or a test failed. |
| 2    | The command was written wrong.                                                                 |
| 130  | Ctrl+C stopped it.                                                                             |

A code under 0 comes out as 255, as it does for every program on Linux and a Mac.

## Files

```splatscript
when I start
  @count = the json of "count.json"
  @count = @count + 1
  write the json of @count to "count.json"
  say "You have played @count times"
end
```

A script can read `.json` and `.txt` files in its own folder and the folders in it.
What it writes goes in a folder called `.save` there, and nowhere else, so playing
never changes the game's own files. Reading a JSON file looks in `.save` first. To
start again from nothing, use `--new`, which removes that folder. When you change
a file that the game has its own copy of there, `run` tells you.

`splat check` warns of a file that isn't there, or that is written with other
capitals.

A JSON file's `true` and `false` are `yes` and `no` in a script, and its `null` is
`nothing`. So a script checks `@game.done == yes`, never `== true`. A script can also
write a list and a record itself, in the same shape as the file:

```splatscript
when I start
  @game = {{ done: no, pets: ["cat", "dog"] }}
  write the json of @game to "game.json"
end
```

## What a script can't do

- It can't read any other kind of file, apart from the `.splatscript` files it
  imports, or one outside its folder. That goes for links, and for names that start
  with a dot.
- It can write only `.json` files, and `.save` can hold 10 MB in all.
- It can't use the network or run other programs.
- It may use 64 MB of memory, and 10 seconds of work at a time.

## Try it

```bash
git clone git@github.com:splatlabsgames/splatscript.git
splat run splatscript/examples/stolen-colors
```

[`examples/stolen-colors`](examples/stolen-colors) is a whole game, with four levels to
put the color back in. [`examples/cheese-cellar`](examples/cheese-cellar) is a small one
with a shop, a fight and two ways to lose. Change a script and play it again.

## Splat Studio

Splat Studio is a desktop editor for kids who write Splat Script games: make a game,
write its scripts, press Run and play. It is in this repo and **isn't released yet**.
[CONTRIBUTING.md](CONTRIBUTING.md) says how to build and start it, and how all of this
works.

## License

[MIT](LICENSE). The program has other software in it, and each release has a
`THIRD_PARTY_LICENSES.txt` that lists it.

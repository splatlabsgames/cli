# Changelog

What is new in each version of the `splat` command. While the version starts
with `0.`, any release may change how it works.

## Unreleased

## 0.15.0 (2027-01-02)

- **`@splatscript/game-core` uses the language by its new name, `@splatscript/language`.**
  It was `@splatlabsgames/splat-script`, which gets no more versions. An app that has
  the language beside the core should install `@splatscript/language` and change its
  imports, or it ends up with two copies of the language. The language is the same.
- The `splat` command and Splat Studio work as before. Studio's editor uses
  `@splatscript/codemirror`, the new name of `@splatlabsgames/codemirror-lang-splat-script`.

## 0.14.0 (2027-01-02)

- A question whose answer is one of a list can be answered with a press. A game's menu
  and `the answer to "…" with …` now show each answer as a button, over the box for
  typing, in Splat Studio's play window and in `@splatscript/web-player`. On a phone
  the keyboard stays away while there are buttons to press.
- `@splatscript/web-player`: a text game keeps its newest lines in sight when the
  player is made smaller, as by a phone's keyboard.
- `splat run --json` and `@splatscript/game-core`: an `ask` has `choices` when its
  answer is one of a list. Each has its `text` and the `answer` to send for it.

## 0.13.0 (2027-01-02)

- New: `splat export my-game` makes one file of a game, `my-game.game`, to play it
  online with `@splatscript/web-player`. The game is checked first, and a game with an
  error gives no file. What a game can't use stays behind and is named, and so does
  what was written while playing (`.save`). `-o` says where the file goes, and
  `--replace` writes over one that is there without asking. The README has the rest.
- Splat Studio has an **Export** button in its header, after Import, which does the
  same with the system's dialog for saving. A game's errors show in the Terminal.
- `@splatscript/web-player`: `GamePlayer` takes `onEnd`, which says how a game came
  to its end: `ended` when it was won, lost or played out, `stopped` when the player
  stopped it.
- `@splatscript/game-core`: `readGameFile` finds the folders around a folder with
  nothing in it, when no file is in them either.

## 0.12.1 (2027-01-01)

- New: `@splatscript/web-player`, an npm package that plays a game on a web page,
  a text game or one with a window. It is a React component (`GamePlayer`), and one
  file for a page with no build (`playGame`). The game runs in a worker, with
  `@splatscript/game-core`. Its README has how to use it.
- Splat Studio's play window shows a game with the web player's view, so a game looks
  the same in Studio and on a page. Nothing in it looks different.
- `drawWindow`, which draws a game's window, is in the web player
  (`@splatscript/web-player/draw`). It draws with any canvas's 2D context, and a
  picture can be a bitmap.

## 0.12.0 (2027-01-01)

- A game's window draws its level. A thing says what it looks like and where it is
  with four new settings, which the hero has too: `my picture`, `my column`, `my row`,
  and `my direction`.
  Column 1 and row 1 are the top left cell. They can change in a rule, and another
  script can read them: `{goblin}'s column`.
- `my picture` is the path of a PNG, a JPEG or a WebP picture, or of an addon from Splat
  Labs. It starts from the folder the script is in: `"elf"` is `elf.addon` or `elf.png`
  beside the script, and `"../../images/elf.png"` is one in `images`. They can be in any
  folder of the game.
- A script with no `my picture` has the picture beside it with its name: `gnome.png` is
  what `gnome.splatscript` looks like.
- Every script in a level's folder is on the level. A thing whose script has no `my column`
  and `my row` is in the first empty cell, counted from the top left.
- A level can have a `level.json` beside its script. It says which picture or addon is in
  each cell of the ground, which is on top of that, and where the hero is put when they
  enter. The README has what it looks like.
- `splat check` says when a script or a `level.json` names a picture or an addon the
  game doesn't have, when a `level.json` is written wrong, and when a thing is outside its level.
- A `level.json` can also list `images`: pictures of the game's own, by their paths from
  the level's folder. Each says where its middle is, how many cells wide it
  is, and how far it is turned. They are drawn over the scenery and under the things.
  `splat check` says when one names a picture the game doesn't have, or is outside its
  level.
- A picture that is drawn can be a JPEG file, as well as a PNG or a WebP.
- The game is still played with the menu. Nothing walks yet, a picture stands still,
  and a level that is bigger than the window shows its top left part.
- It runs Splat Script 0.16.1, which has the four settings.
- `splat import hero.addon` puts an addon that Splat Labs exported in the game you are
  in. It stays one file, like `addons/hero.addon`. It is checked first, and when
  something is wrong with it, nothing is written. `--replace` puts it in the place of
  the one with the same name.
- `splat check` checks every addon in a game, as one can also be copied there by hand.
  What is wrong with one that the game doesn't show is a warning.
- `splat run --json` plays a game for another program to show, like an editor: what is said, what the player is asked, and how it ended, each as an object on a line. The answers are lines on stdin, and the end of stdin stops the game.

- A new npm package, `@splatscript/game-core`, has the part of the command that reads
  and runs a game, for a page or another program that plays one. It plays text games and
  games with a window, and says what to show as the events that `splat run --json`
  writes. Its README has how to use it.
- A game can be one file, whose name ends with `.game`: a zip of its folder. The package
  reads and writes one. The command doesn't yet.
- `splat run --json` writes the same lines as before. They are now made in one place for
  the command and the package, so the two can't differ.

## 0.11.0 (2027-01-01)

- It runs Splat Script 0.16.0, which has new words about messages. `trigger "alarm"` is now
  `broadcast "alarm"`, `trigger @spy` is `do @spy`, `trigger my family` is `parent`, what
  a message brought is `message 1st value` and `message @count`, who sent it is
  `sender name` and `sender id`, and `stop triggering` is `stop the message`. The old
  words are no longer read. `splat-script-migrate`, which comes with the language,
  rewrites a script.

- `parent when I get hurt` runs another of the family's rules, by its first line, and
  `parent cheer` runs the family's own `cheer` where the thing has one too. `{Family}` is
  a thing's own family after `is in`, and `{Siblings}` is the list of the others in it.
  Only a thing in a level can be in a family, so these are errors in the game's script,
  the hero's and a level's, and in a script that is run alone.

- `do when I start` starts one of a script's own rules, by its first line, and waits
  until it is over.

- Every rule has a sender. A rule that the game starts by itself, like `when I start`,
  is sent by the game: `{sender}` is the `{Game}` there. A script that is run alone has
  the name "The game" for it.

- A spy gives its values to any rule. `do @spy with 3` on a `when I start` starts it, and
  the rule reads them as `message 1st value`. Before, only a `when "alarm"` took them.

- Nothing in a game's folder can be named `sender`, `message target`, `family` or
  `siblings`, which scripts use already. A name that starts with `trigger` is fine now.

- The same seed gives other chances than it did.

## 0.10.0 (2026-12-31)

- `splat test --json` writes the results for another program to read, like an editor: each test with its file and line, and how each check went.
- `splat test --line 5 hero.splatscript` runs only the test that begins on that line.
- `splat words` lists the words this command adds to the language, and `splat words --json` writes them as a vocabulary, so an editor can check scripts made for it.

## 0.9.0 (2026-12-31)

- It runs Splat Script 0.15.0, in which a spy answers for the player. A test gives a
  spy its answers, `@spy.answers = ["Sean", "coffee"]`, and each question that the
  spy's rule asks takes the next one, just as a typed answer is taken. Nobody is asked.
  `@spy.asked` has the questions it asked, and what is left in `@spy.answers` wasn't
  used. With no answer left the rule is stopped and `@spy.error` is `"No answer"`, and
  an answer that can't be taken gives `"Wrong answer"`. A question that a test asks
  itself still fails the test.

- A spy can be on a function: `@spy = spy on double`, by the function's name. Then
  `trigger @spy with 4` starts it with those values, and `@spy.gave` is what it gave
  back. Such a spy has the name in `@spy.learned`.

- `trigger @spy` takes values after `with`, in order or by name. A function gets them
  as a call gives them, and a `when "alarm"` gets them as what a trigger brought.
  Values that can't be given start nothing, and `@spy.error` is `"Wrong values"`.

## 0.8.0 (2026-12-31)

- It runs Splat Script 0.14.0, which has spies. In a rule for testing,
  `@spy = spy on when I start` makes a spy on one of the script's other rules, and
  `trigger @spy` starts that rule and waits until it is over. Then the spy says how it
  went: `@spy.happy` is whether the rule came to its end, `@spy.error` is why it didn't
  (`"Timed out"`, `"Stopped"` or `"No such rule"`), and `@spy.tests` has each check the
  rule came to. A rule still going after `@spy.timeout` seconds is stopped: 10, until
  the test sets it.

- The time a test waits for a rule it spies on doesn't count toward the 10 seconds a
  test may take. The spy says how long that rule has, so a rule that goes on for good
  is stopped by its spy, and the test goes on and can check that it was.

- A test says why it failed when another rule took over from a rule it was waiting for:
  one it had started with a trigger or a spy. Such a rule takes over from the test too.
  Before, the list showed only that the test's later checks were never reached.

## 0.7.0 (2026-12-31)

- It runs Splat Script 0.13.0, which has `dump`. `dump @room` writes what a value holds
  the way a script writes it: words in their quotes, a list in square brackets and a
  record in two curly brackets, and a long one with a value to a line. It is shown where
  `log` is: when one script is run, and for a game with `--debug`. This command needed
  no change to run it.

- `local` goes in a rule, as of Splat Script 0.12.0. `local @count = 0`
  makes `@count` the rule's own until the rule ends. In the five rules for testing, a
  variable that one of them makes `local` is all five's, and is kept from one to the
  next: `before test` can set up what a test needs without changing a variable of the
  script's or the game's.

- A test can have a name, so a script can have several: `when testing "a meal heals"`.
  `splat test` lists each by its name, and one without a name by its script's, as
  before. A script's tests run in the order they are written, in one game, so what one
  changes is still changed for the next. After a test that was stopped, or that ended
  the game, the rest begin in a new one. A thing now has its family's tests besides its
  own, but for those with a name that one of its own has.

- `splat test` starts the four rules that go around a script's tests, in the order the
  language gives: `before testing` once before the first test, `before test` and
  `after test` around each, and `after testing` once after the last. A check in
  `before test` or `after test` counts for the test. `before testing` and
  `after testing` are listed when one failed, and counted apart from the tests. The two
  rules for after start whatever happened, also after a test that was stopped. In a
  game, only the rules of the script that is tested start.

- It runs Splat Script 0.11.0, in which `when testing` is a word of the language's own.
  It was a word of this command's before, so only `splat` knew it. A script with a test
  is written and tested as it was. A library that has a test no longer gets the warning
  that only its functions come in.

## 0.6.0 (2026-12-31)

- `splat test maths.splatscript` runs the test a script has of itself: a rule that
  begins with `when testing`, which nothing else starts. Each `test if` line in it is a
  check. The test passes when every one ran and was true, and the command ends with
  code 1 when it didn't. A test doesn't start the script, shows nothing the script says
  without `--debug`, answers no questions, and keeps none of the files it writes.

- `splat test my-game`, or `splat test` in a folder, tests every script there that has
  a `when testing` rule, and counts them. A script of a game is tested with its game
  around it, in a game of its own that doesn't start: the hero's script can name
  `{Game}`, a thing is tested with the hero in its level, and a test can play a level.
  That is so for one script of a game too, like `splat test hero.splatscript`.

- A game can have a window. With a `window.splatscript` in its folder, `splat run` opens
  a window beside the terminal, which the player can move and drag to any size. The
  script sets how its screen is laid out: `my columns`, `my rows`, `my tile size` and
  `my perspective` at the top, and `my background`, which can change while the game is
  played. It is a color as CSS writes one: a name like `"green"`, or a code like
  `"#FF0000"`. Other scripts name the window `{Window}`, and change its background with
  `{Window} background = "blue"`. So far the window shows its background and
  nothing else. Closing it leaves the game without keeping it, and `--no-window` plays
  without opening it.

- A window's scripts give it a title and an icon, `my title = "Adventure Game"` and
  `my icon = "icons/game_icon.png"`, and say how big it is, where it is and how:
  `my width`, `my height`, `my x`, `my y`, and `my state`, which is `"normal"`,
  `"minimized"` or `"maximized"`. They can be read as well as set, and change when the
  player moves the window. Other scripts write `{Window}` for `my`. Under Wayland on
  Linux, a window's place isn't a program's to set, so `my x` and `my y` do nothing
  there. On Linux the icon is at the top of the window, left of its title, which `splat`
  draws itself there. A desktop shows the icon in its dock through a launcher file, so
  `splat` writes one for the game in `~/.local/share/applications`, and leaves it there
  for the next time.

- The window's script has a rule for what happens to the window: `when I open`,
  `when I close`, `when I minimize`, `when I maximize` and `when I resize`. Each starts
  whoever did it, the player or a script. `when I close` starts however the window is
  closed: with its close button, with `q`, with Ctrl+C, and when the game is over. It has
  5 seconds of the game's time, and the game is kept as it was before it. `when I open`
  starts each time the game is run, also when a kept game is gone on with.

- The window's script doesn't wait for the player. While the menu or a question waits for
  an answer, its rules still start and its timers still run, and what it says is written
  above the prompt. The other scripts rest until the answer comes, as before.

- The window's words are Splat Script's own now, from `@splatlabsgames/splat-script`, and
  are in its specification. The problems `check` finds with them have the language's
  codes, like `window.no-color` and `window.at-top`.

- In a game with a `window.splatscript`, that script is the window's and no longer a
  library to import, and nothing else in the game can be called `window`.

- It runs Splat Script 0.10.0, which has the window's words. A list is written in
  square brackets, `@pets = ["cat", "dog"]`, and can hold yes and no, other lists and
  records. A whole record is written in two curly brackets,
  `@baker = {{ name: "Alice", age: 23 }}`. Both can go on over several lines. A list
  written with bare commas, `@pets = "cat", "dog"`, still runs.

- On Linux, a game with a window needs WebKitGTK. The Linux program no longer runs on a
  system without glibc, like Alpine.

- Saying no to going on with a game removes the kept game there and then. Before, it
  stayed until the new game was stopped or won, so a program that was stopped with no
  warning asked about it again.

## 0.5.0 (2026-12-30)

- It runs Splat Script 0.9.0. Words between `"""` marks can go on over several lines and
  hold plain `"` marks: `say """`, then the lines, then `"""`. It also has `the timestamp`
  and `the minute`, and functions for dates and times: `date parts`, `make date`,
  `add time`, `time between`, `format date`, `read date` and `format duration`. A
  number a variable keeps now goes up to 9000000000, so that it can hold a timestamp.
- `cry "It broke"` writes to stderr, where `say` writes to stdout. A color can go after
  the words, as with `say`, and a thing's own `my color` is used too. Colors on stderr
  go by whether stderr is a terminal.
- `terminal clear` takes away what was shown. It is another way to write
  `clear the screen`, which still works.
- `terminal cursor column = 5` and `terminal cursor row = 5` move the terminal's cursor,
  and `terminal cursor column` and `terminal cursor row` read where it is, anywhere a
  value goes. They count from 1 at the top left. `splat` asks the terminal for it, so it
  is right after the player types too. When what is shown goes to a file, moving does
  nothing and reading gives nothing.
- `splat format` lays scripts out the standard way, as the Format button in Splat Labs
  does: the indents, the spaces between words, and the blank lines. Without a name it
  formats every script in the folder you are in and the folders in it.
  `splat format hero.splatscript` formats one, and more than one script or folder can be
  named. Only the lines move, so a script with mistakes in it is formatted too.
  `--check` changes nothing: it says which scripts aren't formatted, and ends with code 1
  when there are any.

## 0.4.1 (2026-12-30)

- A game no longer stops for a minute, with no menu, when a script tells a beaten thing to
  do something, like `{rat} squeak` or `all {rats} bite` after one of the rats is beaten.
  A beaten thing does nothing it is told, and nobody waits for it now.

## 0.4.0 (2026-12-29)

- Families. A script in a new `families` folder, like `families/goblins.splatscript`, is
  shared by every thing that says `my family = {goblins}` at the top of its own script:
  its settings, rules, functions and `my @variables`. The thing's own script wins, and
  `trigger my family` runs the family's rule from the thing's own. `all {goblins} cheer`,
  `if {grunt} is in {goblins}`, `a random one of {goblins}` and
  `repeat for @goblin in {goblins}` work on the things of a family in the level being
  played.

- A script in a folder called `families` is now a family, and no longer a library to
  import.

- `check` says so when `play` is written with the ID of something that isn't a level, like
  `play the {lever}`. It was a remark while the game ran before. It now finds a step with
  the wrong kind of ID inside a function too.

- It runs Splat Script 0.8.0, which has functions for words: `split`, `join`, `slice`,
  `letter`, `find`, `trim`, `pad left`, `pad right`, `format`, `copies`, `contains`,
  `starts with` and `ends with`. Their values follow the name with commas, like
  `split @line, ","`. A function that gives yes or no can be a check on its own, like
  `if contains @answer, "lamp"`. A function of a script's own can no longer have one of
  those names.

## 0.3.0 (2026-12-29)

- `hide me` and `hide the {barrel}` take a thing out of the menu, and `bring me back`
  and `bring back the {barrel}` put it in again. `if the {barrel} is hidden` asks.

- `lock the {vault}` takes the way to a level out of every menu, and `unlock the {vault}`
  puts it back. `if the {vault} is locked` and `is unlocked` ask. `play` still goes to a
  locked level.

- `check` says so when one of these is written with the wrong kind of ID, like
  `lock the {lever}`.

- The Stolen Colors example uses them: an emptied barrel leaves the menu, and the castle
  gate unlocks the yard.

- It runs Splat Script 0.7.0, which has `the names in @prices` and `the values in @prices`
  for a record. A function of a script's own can no longer have a name that starts with
  `names in` or `values in`.

## 0.2.0 (2026-12-29)

- The command is now called `splat`, as in `splat run my-game`. It was `splatscript`.
  The npm package is still `splatscript`, and the old name still works when it is
  installed from npm. A download has only the new one.

## 0.1.0 (2026-12-29)

- The first version that runs scripts. `splatscript run` plays one script, or a whole
  game in a folder: with levels, a menu made from what its scripts can hear, a hero with
  health, coins and a bag, fights, and colors. `splatscript check` lists the problems in
  one.

- A game is kept when the player stops, and `run` offers to go on from there.

- Scripts can import others, read and write JSON files, read text files, and end the game
  with `exit`. `--disable` turns any of these off.

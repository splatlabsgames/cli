# Changelog

What is new in each version of the `splat` command. While the version starts
with `0.`, any release may change how it works.

## Unreleased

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

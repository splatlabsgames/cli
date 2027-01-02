# Shared tests

What a script does in a terminal. The Go program in [`shared`](../shared) runs these
with the engine it carries, and [`packages/game-core`](../packages/game-core) runs them in Node, where the games are also played from a game's file, as a page plays them. Another way to run Splat Script can be held to them too.

A folder with a `test.json` in it is a test. Its script is `main.splatscript`,
and any others are libraries it can import. A folder without a `main.splatscript` is
a whole game. Other `.json` and `.txt` files are for it to read. The files in an
`.addon` are stored as they are, and not made smaller (`zip -0`), so that the host needs
nothing that reads zips. `test.json` has:

- `about`: what it is a test of.
- `folder`: the game it plays, when that is somewhere else, like in `examples`.
- `seconds`: how long it runs, if it isn't over sooner. There are 200 ticks in
  a second.
- `disable`: parts of the language that are turned off, like `["import"]`.
- `seed`: what its chances come from. It is 1 when it isn't there.
- `answers`: what the player types, in order, for questions and the menu. The test
  is over when it asks and there are none left. No time passes while it asks, but
  for `thinks`.
- `level`: the level to begin a game at.
- `debug`: whether a game shows what its scripts log.
- `test`: true when it is run as `splat test` runs it, and not played: only the
  `when testing` rules are started, one test after the other, with the script's
  `before testing`, `before test`, `after test` and `after testing` around them. In a game, each script
  that has one is tested in a game of its own, in the order of their files' names.
- `only`: the scripts of a game to test, by their files' names without the ending,
  like `["levels/cellar/rat"]`. Without it, all that have a test are tested.
- `tested`: how that went, for each script that was tested, in that order. Its `tests`
  each have the `script`, a `name` (its own, or else its script's), the `line` its rule begins on (and in `from` its family's script, when it is in that one), whether it `passed`, and its `checks`: the `text`
  of a `test if` line, its `line`, and whether it `is` `passed`, `failed` or
  `unchecked`. A check in a library's function has line 0, and one in another script of
  the game has its `script`. A test that failed for another reason says `why`. A
  `before testing` or `after testing` that failed is among them, with `around`.
  `skipped` has the checks under other rules that no test got to. A script or a
  game with no test has one, with no `tests` in it. When there is no `tested`, it wasn't
  tested.
- `problems`: what checking it finds, in order, as the script, line and problem:
  `"main:2 error lex.open-quote"`. A problem with a file or folder has its path, and
  line 0. With an error it doesn't run.
- `prints`: the lines it writes, in order. One with `seconds` is written at just
  that time. Clearing the screen is the line `(the screen is cleared)`, and moving the
  cursor is `(the cursor goes to column 5)` or `(the cursor goes to row 5)`. What has a
  color is written `<red>Hello!</red>`.
- `cries`: the lines it writes to stderr with `cry`. They are written the same way.
- `cursor`: where the terminal's cursor is as the script starts, and how big the terminal
  is: its `column`, `row`, `columns` and `rows`. It is told once, and after that the
  script's own lines and moves say where it is. Without it there is no terminal, and
  reading the cursor gives nothing.
- `notes`: the remarks about its steps, like dividing by 0. They are written the
  same way.
- `saved`: the files it writes, by name, and what is in each at the end.
- `window`: how a game's window is laid out: its `columns`, `rows`, `tile` and
  `perspective`, and the `width` and `height` it opens at. When there is no `window`,
  the game has none.
- `frames`: what the window shows, each time that changes: its `background`, a color
  as CSS writes it, its `title` and its `icon`, the name of a file.
- `places`: where the scripts ask for the window to be, each time one does: any of
  `x`, `y`, `width`, `height` and `state`.
- `happens`: what happens to the game's window, and when. No window is opened in a
  test, so this stands in for one. Each has `at`, in seconds, and one of: `opened`, the
  window is on the screen now; `window`, where it says it is now, with the same parts
  as a place; and `closing`, the player closes it. A window that has opened is closed
  when the game stops, however it does: it is over, the player stops, or the answers
  run out. Then the test goes on until the window's rule for that is done.
- `thinks`: how long the player takes to type each answer, in seconds. Only the
  window's script has that time. It is 0 when it isn't there.
- `over`: how it ends: its `code`, and the `words` it gave to `exit`, or that a game
  was won or lost with. `ended` is true for a game that was won, lost or played out,
  and so can't be gone on with. When there is no `over`, the script is still going,
  or never started.

The ones in `spec` are the examples of the
[specification](https://splatscript.com/spec/) that make sense in a terminal.
Don't change them here: `pnpm spec:tests` writes them, from the pages that come
with the [language](https://github.com/splatlabsgames/splatscript-language) in
`package.json`.

The ones in `rules` are not scripts. They are lists that the Go program and
`packages/game-core` must both agree with: `names.json` has which names a game's
file can have, and which a script can read and write, and `clean.json` has what is
taken out of words before they are shown.

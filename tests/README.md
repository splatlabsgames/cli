# Shared tests

What a script does in a terminal. The Go program in [`internal`](../internal) runs these
with the engine it carries, and [`host`](../host) runs them in Node. Another way to run Splat Script can be held to them too.

A folder with a `test.json` in it is a test. Its script is `main.splatscript`,
and any others are libraries it can import. A folder without a `main.splatscript` is
a whole game. Other `.json` and `.txt` files are for it to read. `test.json` has:

- `about`: what it is a test of.
- `folder`: the game it plays, when that is somewhere else, like in `examples`.
- `seconds`: how long it runs, if it isn't over sooner. There are 200 ticks in
  a second.
- `disable`: parts of the language that are turned off, like `["import"]`.
- `seed`: what its chances come from. It is 1 when it isn't there.
- `answers`: what the player types, in order, for questions and the menu. The test
  is over when it asks and there are none left. No time passes while it asks.
- `level`: the level to begin a game at.
- `debug`: whether a game shows what its scripts log.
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
- `over`: how it ends: its `code`, and the `words` it gave to `exit`, or that a game
  was won or lost with. `ended` is true for a game that was won, lost or played out,
  and so can't be gone on with. When there is no `over`, the script is still going,
  or never started.

The ones in `spec` are the examples of the
[specification](https://splatscript.com/spec/) that make sense in a terminal.
Don't change them here: `pnpm spec:tests ../splat-script` writes them, from a
clone of [splat-script](https://github.com/splatlabsgames/splat-script).

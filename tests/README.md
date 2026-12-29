# Shared tests

What a script does in a terminal. The Go program in [`internal`](../internal) runs these
with the engine it carries, and [`host`](../host) runs them in Node. Another way to run Splat Script can be held to them too.

A folder with a `test.json` in it is a test. Its script is `main.splatscript`,
and any others are libraries it can import. Other `.json` and `.txt` files are for it
to read. `test.json` has:

- `about`: what it is a test of.
- `seconds`: how long it runs, if it isn't over sooner. There are 200 ticks in
  a second.
- `disable`: parts of the language that are turned off, like `["import"]`.
- `seed`: what its chances come from. It is 1 when it isn't there.
- `problems`: what checking it finds, in order, as the script, line and problem:
  `"main:2 error lex.open-quote"`. With an error it doesn't run.
- `prints`: the lines it writes, in order. One with `seconds` is written at just
  that time.
- `notes`: the remarks about its steps, like dividing by 0. They are written the
  same way.
- `saved`: the files it writes, by name, and what is in each at the end.
- `over`: how it ends: its `code`, and the `words` it gave to `exit`. When it
  isn't there, the script is still going, or never started.

The ones in `spec` are the examples of the
[specification](https://splatscript.com/spec/) that make sense in a terminal.
Don't change them here: `pnpm spec:tests ../splat-script` writes them, from a
clone of [splat-script](https://github.com/splatlabsgames/splat-script).

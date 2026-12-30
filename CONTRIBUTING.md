# Contributing

## Setup

You need [Go](https://go.dev) 1.25 or newer and Node 22.12 or newer.
`corepack enable` gets you the right pnpm.

```bash
pnpm install
pnpm build    # makes bin/splat
pnpm check    # format, lint, types, and the tests of both halves
bin/splat run examples/stolen-colors
```

`go build` on its own needs `pnpm build:host` first: the Go program carries a
file that it makes.

## How it fits together

The command has two halves:

- [`host`](host) is TypeScript. It reads and runs a script with
  [`@splatlabsgames/splat-script`](https://github.com/splatlabsgames/splat-script),
  and does nothing else. It is built into one file.
- [`cmd`](cmd) and [`internal`](internal) are a Go program with that file inside
  it, and a small JavaScript engine to run it. They do everything a script can't:
  read the command, find the files, keep the time and write to the terminal.

They send each other JSON messages, which are in `host/src/messages.ts` and
`internal/engine/messages.go`. Change both together.

## Good to know

- **The language isn't here.** What a script means, and the words of its
  problems, belong in
  [splat-script](https://github.com/splatlabsgames/splat-script).
- **The engine is given nothing.** No files, no network and no Go functions.
  What a script needs from outside, the host asks for in its answer, and the Go
  program decides. `internal/engine/engine_test.go` tries to get out.
- **One package opens files:** `internal/files`. It decides which names a script
  may use, and writes only in `.save`. A script's own file is changed by `format`
  alone, with `Rewrite`.
- **The formatter isn't here either.** It is the language's `format`, which Splat
  Labs uses too. `host/src/format.ts` only makes a file of what it gives.
- **What a game's files mean is worked out in `host/src/folder.ts`,** from their
  names. Go only finds and reads them.
- **A change to what a kept game looks like** needs a higher `KEPT` in
  `host/src/game.ts`. Then a game kept before it isn't gone on with.
- **All that a script writes goes through `screen.Clean`**, which takes out what
  could do more to a terminal than be read.
- **What a script does is tested in [`tests`](tests/README.md)**, which both
  halves run.

## A new version of the language

Raise `@splatlabsgames/splat-script` in `package.json`, which has the exact
version that is built in. Then run `pnpm spec:tests ../splat-script` with a clone
of that version, and `pnpm check`. If the language has a new part that can be
turned off, add it to `Features` in `internal/engine/messages.go`.

## Releasing

Write what changed under `## Unreleased` in `CHANGELOG.md`. Then run the
[Release](https://github.com/splatlabsgames/cli/actions/workflows/release.yml) workflow
on `main`, and pick how much to raise the version. It builds the program for six
systems, installs and plays with each one on its own system, and only then:

1. commits and tags the version,
2. publishes `@splatscript/<system>` for each system, and `splatscript`, which has
   npm install the one that fits,
3. puts the downloads on GitHub.

A dry run stops before the first of these. When a run fails halfway, "Re-run failed jobs"
goes on from there.

`pnpm release:build` makes the same packages and downloads in `dist`, and
`pnpm release:try` tries the ones for your system. To publish by hand, run
`pnpm publish` in each folder of `dist/npm`, with `splatscript` last.

A new version of the engine or of what is in it may need new texts in
[`licenses`](licenses), for what Go's packages don't come with a license of.

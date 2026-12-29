# splatscript

Runs games written in [Splat Script](https://splatscript.com) in a terminal. It
isn't released yet, and runs one script at a time for now, with the libraries it
imports.

```bash
splatscript run hello.splatscript     Runs a script
splatscript check hello.splatscript   Lists its problems, and runs nothing
```

A script here has the whole language, `import` and `exit` with it, and two words
of the terminal's own: `when I start` and `say`.

```splatscript
when I start
  say "Hello!"
  wait 1 second
  exit "Goodbye!"
end
```

It is over when it says `exit`, or when nothing is running and no timer is still
to come. `--disable import,exit` turns parts of the language off, and `--seed 7`
gives the same chances each time.

What a script writes goes to stdout. Its problems, and remarks about its steps,
go to stderr. The command ends with one of these codes, or the one the script
gives to `exit`:

| Code | What it means                                |
| ---- | -------------------------------------------- |
| 0    | It went well.                                |
| 1    | The script has errors, or had to be stopped. |
| 2    | The command was written wrong.               |

A code under 0 comes out as 255, as it does for every program on Linux and a Mac.

A script can read only `.splatscript` files in its own folder and the folders in
it, and only by importing them. It can't write files, use the network or run
other programs. It may use 64 MB of memory, and 10 seconds of work at a time.

## Try it

There is nothing to download yet. With Go, Node and pnpm:

```bash
pnpm install
pnpm build
bin/splatscript run tests/terminal/say/main.splatscript
```

[CONTRIBUTING.md](CONTRIBUTING.md) says how it works.

## License

[MIT](LICENSE)

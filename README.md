# splatscript

Runs games written in [Splat Script](https://splatscript.com) in a terminal. It
isn't released yet, and runs one script at a time for now, with the libraries it
imports.

```bash
splatscript run hello.splatscript     Runs a script
splatscript check hello.splatscript   Lists its problems, and runs nothing
```

A script here has the whole language, with `import`, files and `exit`, and two words
of the terminal's own: `when I start` and `say`.

```splatscript
when I start
  say "Hello!"
  wait 1 second
  exit "Goodbye!"
end
```

It is over when it says `exit`, or when nothing is running and no timer is still
to come. `--disable import,files,exit` turns parts of the language off, and `--seed 7`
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
start again from nothing, delete that folder.

`splatscript check` warns of a file that isn't there, or that is written with other
capitals.

## What a script can't do

- It can't read any other kind of file, apart from the `.splatscript` files it
  imports, or one outside its folder. That goes for links, and for names that start
  with a dot.
- It can write only `.json` files, and `.save` can hold 10 MB in all.
- It can't use the network or run other programs.
- It may use 64 MB of memory, and 10 seconds of work at a time.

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

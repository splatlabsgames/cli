# splatscript

Runs games written in [Splat Script](https://splatscript.com), a small language
for games that reads like plain words, in your terminal.

```bash
npm install --global splatscript
splat run hello.splatscript
```

The command is called `splat`.

Or without installing it: `npx splatscript run hello.splatscript`.

```splatscript
when I start
  @name = the typed answer to "What's your name?"
  say "Hello, @name!", "green"
end
```

A folder can be a whole game, with levels, things to talk to, fights and a bag:

```bash
splat run my-game       # plays it
splat check my-game     # lists the problems, and runs nothing
```

- [How to make a game, and all of its words](https://github.com/splatlabsgames/splatscript#readme)
- [Learn the language](https://splatscript.com)
- [Downloads that don't need npm](https://github.com/splatlabsgames/splatscript/releases)

It works on Linux, Mac and Windows, on x64 and arm64.

## License

MIT. The program has other software in it, which `THIRD_PARTY_LICENSES.txt` lists.

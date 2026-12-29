# Changelog

What is new in each version of the `splatscript` command. While the version starts
with `0.`, any release may change how it works.

## Unreleased

## 0.1.0 (2026-12-29)

- The first version that runs scripts. `splatscript run` plays one script, or a whole
  game in a folder: with levels, a menu made from what its scripts can hear, a hero with
  health, coins and a bag, fights, and colors. `splatscript check` lists the problems in
  one.

- A game is kept when the player stops, and `run` offers to go on from there.

- Scripts can import others, read and write JSON files, read text files, and end the game
  with `exit`. `--disable` turns any of these off.

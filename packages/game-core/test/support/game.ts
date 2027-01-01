/** A game's folder on the disk as a game in memory, for the tests. */
import fs from "node:fs";
import path from "node:path";

import { openGame, type OpenGame } from "../../src/file";

export type OnDisk = {
  files: Map<string, Uint8Array>;
  /** The folders with nothing in them. */
  folders: string[];
};

/**
 * Every file in a folder, by its path with "/". A test's own test.json, and
 * what starts with a dot, are no part of the game.
 */
export function gameFilesIn(folder: string): OnDisk {
  const files = new Map<string, Uint8Array>();
  const folders: string[] = [];
  const walk = (inside: string) => {
    const entries = fs
      .readdirSync(path.join(folder, inside), { withFileTypes: true })
      .filter(({ name }) => !name.startsWith("."));
    if (inside && !entries.length) folders.push(inside);
    for (const entry of entries) {
      const own = inside ? `${inside}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(own);
      else if (own !== "test.json")
        files.set(own, new Uint8Array(fs.readFileSync(path.join(folder, own))));
    }
  };
  walk("");
  return { files, folders };
}

/** The game in a folder, which is one. */
export function gameIn(folder: string): OpenGame {
  const { files, folders } = gameFilesIn(folder);
  const read = openGame(
    files,
    { name: path.basename(folder), splat: "test" },
    folders,
  );
  if ("problems" in read) throw new Error(read.problems.join("\n"));
  return read.game;
}

/**
 * The files a game's scripts read and write, for whoever plays a game that
 * isn't on a disk: a page, or a test. A game never changes its own files.
 * What it writes is kept apart (`Saved`), and read before its own. The Go
 * program does the same on a disk (internal/files/data.go), with the same
 * words for what goes wrong.
 */
import { blocks, LIMITS, readableName, wordsIn, writableName } from "./files";
import type { FileAnswer, FileAsk } from "./messages";
import { sizeOf } from "./utf8";

/** A game's own files, by their paths from its folder, with "/". */
export type OwnFiles = ReadonlyMap<string, Uint8Array>;
/** What a game has written, by the names its scripts gave. */
export type Saved = Record<string, string>;

/** What is in each folder, by its path ("" is the top): true for a folder. */
type Index = ReadonlyMap<string, ReadonlyMap<string, boolean>>;

function indexOf(paths: Iterable<string>): Index {
  const index = new Map<string, Map<string, boolean>>([["", new Map()]]);
  for (const path of [...paths].sort()) {
    const parts = path.split("/");
    let folder = "";
    parts.forEach((part, at) => {
      const isFolder = at < parts.length - 1;
      const entries = index.get(folder)!;
      if (isFolder || !entries.has(part)) entries.set(part, isFolder);
      folder = folder ? `${folder}/${part}` : part;
      if (isFolder && !index.has(folder)) index.set(folder, new Map());
    });
  }
  return index;
}

/** A game's own files never change, so each is looked through once. */
const known = new WeakMap<OwnFiles, Index>();
function ownIndex(own: OwnFiles): Index {
  let index = known.get(own);
  if (!index) known.set(own, (index = indexOf(own.keys())));
  return index;
}

type Found = { there: boolean; missing: number; problem?: string };

/**
 * Whether a file is there by just this name, and how many of the folders it
 * is in are missing. A name that differs only in its capitals from one that
 * is there is a problem, as Windows and Macs would take the two for one file.
 */
function find(index: Index, name: string): Found {
  const parts = name.split("/");
  let folder = "";
  for (const [at, part] of parts.entries()) {
    const path = (entry: string) => (folder ? `${folder}/${entry}` : entry);
    let found = false;
    let problem: string | undefined;
    for (const [entry, isFolder] of index.get(folder) ?? []) {
      if (entry === part) {
        found = true;
        const last = at === parts.length - 1;
        if (!last && !isFolder)
          return {
            there: false,
            missing: 0,
            problem: `${JSON.stringify(path(part))} isn't a folder`,
          };
        if (last && isFolder)
          return { there: false, missing: 0, problem: "it isn't a file" };
      } else if (entry.toLowerCase() === part.toLowerCase())
        problem = `${JSON.stringify(path(entry))} is there, with other capitals`;
    }
    if (!found)
      return { there: false, missing: parts.length - 1 - at, problem };
    folder = path(part);
  }
  return { there: true, missing: 0 };
}

type WasRead = Pick<FileAnswer, "text" | "problem">;
const NONE: WasRead = { text: null };

/**
 * What is in a game's JSON or text file: what the game wrote itself, or else
 * the one it came with. Its text is null when there is none.
 */
export function readFile(name: string, own: OwnFiles, saved: Saved): WasRead {
  if (!readableName(name))
    return { text: null, problem: "a script can't have it" };
  if (name.endsWith(".json")) {
    const found = find(indexOf(Object.keys(saved)), name);
    if (found.problem) return { text: null, problem: found.problem };
    if (found.there) return { text: saved[name]! };
  }
  const found = find(ownIndex(own), name);
  if (found.problem) return { text: null, problem: found.problem };
  if (!found.there) return NONE;
  const data = own.get(name)!;
  if (data.length > LIMITS.data)
    return { text: null, problem: "it is too big for a script" };
  const text = wordsIn(data);
  return text === undefined
    ? { text: null, problem: "it isn't plain text. Save it as UTF-8" }
    : { text };
}

/**
 * Keeps a game's JSON file, in `saved`. It gives why it can't, when it
 * can't: then nothing has changed.
 */
export function writeFile(
  name: string,
  text: string,
  saved: Saved,
): string | undefined {
  if (!writableName(name)) return "a script can't write it";
  const names = Object.keys(saved);
  const index = indexOf(names);
  const found = find(index, name);
  if (found.problem) return found.problem;
  // A folder counts as a block, as on most disks. Without it a game could
  // make files with nothing in them for ever.
  const folders = [...index.keys()].filter((folder) => folder !== "").length;
  const used = names
    .filter((each) => each !== name)
    .reduce((all, each) => all + blocks(sizeOf(saved[each]!)), 0);
  const all =
    used + (folders + found.missing) * LIMITS.block + blocks(sizeOf(text));
  if (all > LIMITS.saved)
    return `what a game keeps can be ${LIMITS.saved >> 20} MB in all, and this is past it`;
  saved[name] = text;
  return undefined;
}

/** Finds or keeps the files a game asked for. What it writes goes in `saved`. */
export const answerFiles = (
  asks: readonly FileAsk[],
  own: OwnFiles,
  saved: Saved,
): FileAnswer[] =>
  asks.map(({ token, name, text }) => {
    if (text === undefined) return { token, ...readFile(name, own, saved) };
    const problem = writeFile(name, text, saved);
    return { token, text: null, ...(problem ? { problem } : {}) };
  });

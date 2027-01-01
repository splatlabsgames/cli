/**
 * A game as one file: a zip of its folder, whose name ends with ".game". It
 * is how a game gets from the computer it was made on to a page that plays
 * it. This reads one into memory, as the Go program reads a folder from a
 * disk (internal/files), and writes one.
 *
 * The file may come from anyone, so nothing in it is believed: not its names,
 * and not the sizes that it lists. And it holds nothing but what a game can
 * use, so a site that keeps one keeps only words, pictures and sounds, each of
 * which it can check.
 */
import { zipSync, type Zippable } from "fflate";

import { clean } from "./clean";
import {
  ADDON_FILE,
  ADDON_MANIFEST,
  allowedName,
  isAddonName,
  isPictureName,
  LEVEL_MAP,
  LEVELS,
  LIMITS,
  pictureKind,
  SCRIPT_ENDING,
  wordsIn,
} from "./files";
import type { Folder, Mode, ScriptFile } from "./messages";
import type { OwnFiles } from "./saved";
import { bytesIn, textIn } from "./utf8";
import { listZip } from "./zip";

/** What a game's file ends with. */
export const GAME_ENDING = ".game";
/**
 * The file in it that says what it is. A game's own file can't be called
 * this: what starts with a dot is the tools'.
 */
export const GAME_ABOUT = ".splat.json";
/** How a game's file is laid out: raised when that changes. */
export const GAME_FORMAT = 1;
/** The most a game's file can hold, and all its addons together, unpacked. */
export const GAME_BYTES = 64 << 20;

/** What its `.splat.json` says. */
export type GameAbout = {
  /** What the game is called: its folder's name, where it was made. */
  name: string;
  /** The version of the splat command that wrote it. */
  splat: string;
};

/** Some of a game's words, for a site that checks what it shows. */
export type GameText = {
  /** The file they are in. One in an addon: "addons/elf.addon/addon.json". */
  path: string;
  kind: "script" | "data";
  text: string;
};

/** A game that was read, and is all in memory. */
export type OpenGame = {
  about: GameAbout;
  /** Every file in it, by its path from the game's folder, with "/". */
  files: OwnFiles;
  /** What a request to check or start it takes (messages.ts). */
  folder: Folder;
  /**
   * Every picture it has, by the name a window's mode gives it: its own
   * ("images/tree.png"), and those in its addons
   * ("addons/elf.addon/walk.png").
   */
  pictures: ReadonlyMap<string, Uint8Array>;
  /** Every sound in its addons, named the same way. */
  sounds: ReadonlyMap<string, Uint8Array>;
  /** All the words in it: scripts, data files, levels, and its addons' own. */
  texts: readonly GameText[];
};

export type GameRead = { game: OpenGame } | { problems: string[] };

/** Why a game can't be read: said to the person, and nothing is made. */
class Wrong extends Error {}

const NOT_A_GAME =
  "This isn't a game file. Make one with Export in Splat Studio.";
const NOT_OPEN =
  "This game file can't be opened. It may be broken: export it again.";
const TOO_BIG = `This game is too big. A game's file can hold ${GAME_BYTES >> 20} MB.`;

/**
 * Whether a part of a path is the tools', and no part of the game. A path
 * that leads out of the game isn't hidden: it is wrong.
 */
const isHidden = (name: string) =>
  name
    .split("/")
    .some((part) => part.startsWith(".") && part !== "." && part !== "..");

/**
 * A zip's files by name, with its folders (their names end with "/"), all
 * unpacked. `left` is how much may still be unpacked, of all there is.
 */
function unpack(
  zip: Uint8Array,
  limits: { entries: number; file: number },
  left: { bytes: number },
  wrong: { open: string; big: string },
  keeps: (name: string) => boolean,
): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  try {
    const listed = listZip(zip).filter(({ name }) => keeps(name));
    if (listed.length > limits.entries) throw new Wrong(wrong.big);
    for (const { name, size, read } of listed) {
      // Counted before it is unpacked: it is never bigger than it says.
      left.bytes -= size;
      if (size > limits.file || left.bytes < 0) throw new Wrong(wrong.big);
      if (files.has(name)) throw new Wrong(wrong.open);
      files.set(name, read());
    }
  } catch (error) {
    throw error instanceof Wrong ? error : new Wrong(wrong.open);
  }
  return files;
}

/** Compares two names as Go sorts them: by their letters' numbers. */
function byLetters(one: string, other: string): number {
  const [a, b] = [[...one], [...other]];
  for (let at = 0; at < a.length && at < b.length; at += 1) {
    const differs = a[at]!.codePointAt(0)! - b[at]!.codePointAt(0)!;
    if (differs) return differs;
  }
  return a.length - b.length;
}

/** The order a folder is walked in: each folder before what is in it. */
function walked(one: string, other: string): number {
  const [a, b] = [one.split("/"), other.split("/")];
  for (let at = 0; at < a.length && at < b.length; at += 1) {
    const differs = byLetters(a[at]!, b[at]!);
    if (differs) return differs;
  }
  return a.length - b.length;
}

/** An addon in a game: what is in its addon.json, and its other files. */
type Addon = { words: string; files: Map<string, Uint8Array> };

/**
 * Reads an addon that is in a game, as internal/files/addon.go does. It
 * throws why it can't be, in a sentence.
 */
function readAddon(zip: Uint8Array, left: { bytes: number }): Addon {
  if (zip.length > LIMITS.addonZip) throw new Wrong("That addon is too big.");
  const packed = unpack(
    zip,
    { entries: LIMITS.addonFiles + 1, file: LIMITS.addonFile },
    left,
    {
      open: "That addon file can't be opened. It may be broken: export it again.",
      big: "That addon is too big.",
    },
    // Its folders, the copies a Mac adds, and hidden files are no part of it.
    (name) =>
      !name.endsWith("/") &&
      !name.startsWith("__MACOSX/") &&
      !(name.startsWith(".") && !name.startsWith("..")) &&
      !(name.includes("/.") && !name.includes("/..")),
  );
  const noManifest = new Wrong(
    "That file has no addon.json in it, so it isn't an addon.",
  );
  const names = [...packed.keys()];
  // One folder around all of it is what zipping a folder gives.
  const top =
    names.includes(ADDON_MANIFEST) || !names.length
      ? ""
      : `${names[0]!.split("/")[0]}/`;
  const files = new Map<string, Uint8Array>();
  let size = 0;
  for (const [name, data] of packed) {
    if (!name.startsWith(top)) throw noManifest;
    const own = name.slice(top.length);
    if (own.includes("/"))
      throw new Wrong(
        "An addon's files sit beside its addon.json, not in folders.",
      );
    if (own !== ADDON_MANIFEST && !(ADDON_FILE.test(own) && allowedName(own)))
      throw new Wrong(
        `The addon has a file called ${JSON.stringify(own)}, which isn't a name that an addon's file can have.`,
      );
    if (files.has(own))
      throw new Wrong(`The addon has two files called ${own}.`);
    if (own === ADDON_MANIFEST && data.length > LIMITS.addonManifest)
      throw new Wrong("That addon is too big.");
    if (own !== ADDON_MANIFEST && (size += data.length) > LIMITS.addonBytes)
      throw new Wrong("That addon is too big.");
    files.set(own, data);
  }
  const manifest = files.get(ADDON_MANIFEST);
  if (!manifest) throw noManifest;
  const words = textIn(manifest);
  if (words === undefined)
    throw new Wrong("The addon's addon.json isn't plain text.");
  files.delete(ADDON_MANIFEST);
  return { words, files };
}

/** Whether these bytes are a sound an addon can have: a WAV or an Ogg. */
function isSound(data: Uint8Array): boolean {
  const at = (from: number, letters: string) =>
    [...letters].every(
      (letter, by) => data[from + by] === letter.charCodeAt(0),
    );
  return (at(0, "RIFF") && at(8, "WAVE")) || at(0, "OggS");
}

/**
 * Makes a game of files that are in memory. `folders` are the ones with
 * nothing in them: the others are known by their files.
 */
export function openGame(
  files: OwnFiles,
  about: GameAbout,
  folders: readonly string[] = [],
): GameRead {
  try {
    return { game: opened(files, about, folders) };
  } catch (error) {
    if (error instanceof Wrong) return { problems: error.message.split("\n") };
    throw error;
  }
}

function opened(
  files: OwnFiles,
  about: GameAbout,
  empty: readonly string[],
): OpenGame {
  const cantUse = (name: string, why: string) =>
    new Wrong(`${name} can't be used: ${why}.`);
  /** Every file and folder, in the order a disk's are walked in. */
  const isFolder = new Map<string, boolean>();
  // (The folders around one with nothing in it may have no file either.)
  for (const name of empty) {
    const parts = name.split("/");
    parts.forEach((_, at) =>
      isFolder.set(parts.slice(0, at + 1).join("/"), true),
    );
  }
  for (const name of files.keys()) {
    const parts = name.split("/");
    parts.slice(0, -1).forEach((_, at) => {
      const folder = parts.slice(0, at + 1).join("/");
      if (isFolder.get(folder) === false) throw new Wrong(NOT_OPEN);
      isFolder.set(folder, true);
    });
    if (isFolder.has(name)) throw new Wrong(NOT_OPEN);
    isFolder.set(name, false);
  }
  const entries = [...isFolder.keys()].sort(walked);
  if (entries.length > LIMITS.entries)
    throw new Wrong(
      `There are more than ${LIMITS.entries} files in this game. Is it the folder of one game?`,
    );
  if (
    !entries.some(
      (name) =>
        !name.includes("/") &&
        [`game${SCRIPT_ENDING}`, LEVELS].includes(name.toLowerCase()),
    )
  )
    throw new Wrong(
      `There is no game in this file. A game has a game${SCRIPT_ENDING} in it, or a folder called ${LEVELS}.`,
    );

  const scripts: ScriptFile[] = [];
  const found: string[] = [];
  const images: string[] = [];
  const maps: Record<string, string> = {};
  const addons: Record<string, string> = {};
  const pictures = new Map<string, Uint8Array>();
  const sounds = new Map<string, Uint8Array>();
  const texts: GameText[] = [];
  const unused: string[] = [];
  /** Names that are one file on Windows and Macs. */
  const taken = new Map<string, string>();
  const left = { bytes: GAME_BYTES };
  let sources = 0;
  let looks = 0;
  const tooMany = (words: string) => {
    if ((looks += words.length) > LIMITS.looks)
      throw new Wrong(
        `The ${LEVEL_MAP} and ${ADDON_MANIFEST} files in this game are too big: a game can have ${LIMITS.looks >> 20} MB of them.`,
      );
  };
  /** A file's words, which are plain text and not too many. */
  const wordsOf = (name: string, most: number, big: string) => {
    const data = files.get(name)!;
    if (data.length > most) throw cantUse(name, big);
    const words = wordsIn(data);
    if (words === undefined)
      throw cantUse(name, "it isn't plain text. Save it as UTF-8");
    return words;
  };

  for (const name of entries) {
    if (!allowedName(name))
      throw cantUse(name, "some systems can't have a file with that name");
    const other = taken.get(name.toLowerCase());
    if (other !== undefined)
      throw cantUse(
        name,
        `only its capitals differ from ${other.slice(other.lastIndexOf("/") + 1)}`,
      );
    taken.set(name.toLowerCase(), name);
    if (isFolder.get(name)) {
      found.push(name);
      continue;
    }
    if (name.endsWith(SCRIPT_ENDING)) {
      const source = wordsOf(name, LIMITS.script, "it is too big for a script");
      sources += files.get(name)!.length;
      if (scripts.length === LIMITS.scripts || sources > LIMITS.sources)
        throw new Wrong(
          `The scripts in this game are too many: a game can have ${LIMITS.scripts}, and ${LIMITS.sources >> 20} MB of them.`,
        );
      scripts.push({ name: name.slice(0, -SCRIPT_ENDING.length), source });
      texts.push({ path: name, kind: "script", text: source });
    } else if (name.endsWith(".json") || name.endsWith(".txt")) {
      const parts = name.split("/");
      const isMap =
        parts.length === 3 && parts[0] === LEVELS && parts[2] === LEVEL_MAP;
      const words = isMap
        ? wordsOf(name, LIMITS.script, "it is too big: it can be 1 MB")
        : wordsOf(name, LIMITS.data, "it is too big: it can be 4 MB");
      if (isMap) {
        tooMany(words);
        maps[`${LEVELS}/${parts[1]}`] = words;
      }
      texts.push({ path: name, kind: "data", text: words });
    } else if (isPictureName(name)) {
      const data = files.get(name)!;
      if (data.length > LIMITS.picture)
        throw cantUse(name, "it is too big. A picture can be 4 MB");
      if (!pictureKind(data))
        throw cantUse(name, "it isn't a PNG, a JPEG or a WebP picture");
      images.push(name);
      pictures.set(name, data);
    } else if (isAddonName(name)) {
      if (Object.keys(addons).length === LIMITS.addons)
        throw new Wrong(
          `The addons in this game are too many: a game can have ${LIMITS.addons}.`,
        );
      let addon: Addon;
      try {
        addon = readAddon(files.get(name)!, left);
      } catch (error) {
        if (!(error instanceof Wrong)) throw error;
        throw new Wrong(`${name} can't be used. ${error.message}`);
      }
      tooMany(addon.words);
      addons[name] = addon.words;
      texts.push({
        path: `${name}/${ADDON_MANIFEST}`,
        kind: "data",
        text: addon.words,
      });
      for (const [own, data] of addon.files) {
        const path = `${name}/${own}`;
        const words = wordsIn(data);
        if (pictureKind(data)) pictures.set(path, data);
        else if (isSound(data)) sounds.set(path, data);
        else if (words !== undefined)
          texts.push({
            path,
            kind: own.endsWith(SCRIPT_ENDING) ? "script" : "data",
            text: words,
          });
        else unused.push(path);
      }
    } else unused.push(name);
  }
  if (unused.length)
    throw new Wrong(
      unused.map((name) => `A game can't use the file ${name}.`).join("\n"),
    );
  return {
    about,
    files,
    folder: {
      scripts,
      folders: found,
      ...(Object.keys(maps).length ? { maps } : {}),
      ...(Object.keys(addons).length ? { addons } : {}),
      ...(images.length ? { images } : {}),
    },
    pictures,
    sounds,
    texts,
  };
}

/** What a `.splat.json` says, or why it isn't one. */
function readAbout(data: Uint8Array | undefined): GameAbout {
  let said: unknown;
  try {
    said = JSON.parse(textIn(data ?? new Uint8Array()) ?? "");
  } catch {
    throw new Wrong(NOT_A_GAME);
  }
  const { game, name, splat } = (said ?? {}) as Record<string, unknown>;
  if (typeof game !== "number" || typeof name !== "string")
    throw new Wrong(NOT_A_GAME);
  if (game > GAME_FORMAT)
    throw new Wrong(
      "This game file is from a newer Splat Studio. Update the program that opens it.",
    );
  return {
    name: clean(name).replace(/\n/g, " ").trim().slice(0, 100) || "game",
    splat: typeof splat === "string" ? clean(splat).slice(0, 40) : "",
  };
}

/** Reads a game's file: all of it, or what is wrong with it. */
export function readGameFile(bytes: Uint8Array): GameRead {
  try {
    const packed = unpack(
      bytes,
      // (Its own file and the folders a zip lists come on top.)
      { entries: 2 * LIMITS.entries + 1, file: GAME_BYTES },
      { bytes: GAME_BYTES },
      { open: NOT_OPEN, big: TOO_BIG },
      (name) => !name.startsWith("__MACOSX/"),
    );
    const names = [...packed.keys()];
    // One folder around all of it is what zipping a folder by hand gives.
    const first = names[0]?.split("/")[0] ?? "";
    const top =
      !packed.has(GAME_ABOUT) &&
      first !== "" &&
      names.every((name) => name.startsWith(`${first}/`))
        ? `${first}/`
        : "";
    const about = readAbout(packed.get(`${top}${GAME_ABOUT}`));
    const files = new Map<string, Uint8Array>();
    const folders: string[] = [];
    for (const [name, data] of packed) {
      const own = name.slice(top.length);
      // What starts with a dot is the tools': what a game wrote when it was
      // played is among it, and never comes along.
      if (own === "" || isHidden(own)) continue;
      if (own.endsWith("/")) folders.push(own.slice(0, -1));
      else files.set(own, data);
    }
    return { game: opened(files, about, folders) };
  } catch (error) {
    if (error instanceof Wrong) return { problems: error.message.split("\n") };
    throw error;
  }
}

/** A day that every zip can say, so the same game makes the same file. */
const NO_DAY = new Date(1980, 0, 1);

/**
 * Writes a game's file from its files, by their paths. `folders` are the
 * ones to keep that have nothing in them. It checks nothing: read what it
 * wrote to know that it is a game.
 */
export function writeGameFile(
  files: OwnFiles,
  about: GameAbout,
  folders: readonly string[] = [],
): Uint8Array {
  const zip: Zippable = {
    [GAME_ABOUT]: [
      bytesIn(`${JSON.stringify({ game: GAME_FORMAT, ...about })}\n`),
      { mtime: NO_DAY },
    ],
  };
  const paths = [
    ...[...files.keys()].map((path) => ({ path, data: files.get(path)! })),
    ...folders.map((path) => ({ path: `${path}/`, data: new Uint8Array() })),
  ].sort((one, other) => walked(one.path, other.path));
  for (const { path, data } of paths)
    zip[path] = [
      data,
      {
        mtime: NO_DAY,
        // A picture and an addon are small already.
        level: isPictureName(path) || isAddonName(path) ? 0 : 6,
      },
    ];
  return zipSync(zip);
}

/** A picture for a window to show, and what a page is told it is. */
export type Drawing = { data: Uint8Array; kind: string };

/**
 * The pictures a game's window shows, which its mode names. `wrong` says why
 * each of the others can't be shown, in words for the player.
 */
export function drawnPictures(
  game: OpenGame,
  mode: Pick<Mode, "pictures" | "images">,
): { pictures: Map<string, Drawing>; wrong: string[] } {
  const pictures = new Map<string, Drawing>();
  const wrong: string[] = [];
  let size = 0;
  // The game's own pictures come after the addons', in the mode's order.
  const names = [
    ...Object.keys(mode.pictures ?? {}).sort(byLetters),
    ...(mode.images ?? []),
  ];
  for (const name of names) {
    const data = game.pictures.get(name);
    const why = !data
      ? "there is no such file"
      : size + data.length > LIMITS.drawn
        ? `the game's pictures are too big together. It can show ${LIMITS.drawn >> 20} MB of them`
        : undefined;
    if (why !== undefined || !data) {
      wrong.push(`The picture ${name} can't be shown: ${why}.`);
      continue;
    }
    size += data.length;
    pictures.set(name, { data, kind: pictureKind(data) });
  }
  return { pictures, wrong };
}

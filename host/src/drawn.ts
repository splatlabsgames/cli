/**
 * What a game's window draws: the pictures of the addons its scripts and its
 * levels name, and each level's level.json. All of it is read before the game
 * starts, so a window has every picture from its first frame.
 */
import {
  isAddonPointer,
  readAddon,
  type Addon,
  type PicturesBlock,
} from "@splatlabsgames/addon-format";
import {
  scriptWindowPictures,
  scriptWindowPlaced,
  type ParsedScript,
  type ScriptWindowDirection,
} from "@splatlabsgames/splat-script";

import type { Level, Member, Plan } from "./folder";
import { readLevel, type LevelMap } from "./level";
import type { Picture, Problem } from "./messages";

/** The name of an addon that a game can draw, by its file, if it is one. */
export const addonName = (file: string) =>
  /^addons\/([^/]+)\.addon$/i.exec(file)?.[1];
/** The folder of a game that its own pictures are in. */
export const IMAGES = "images";
/** What a level's looks are in, beside its script. */
export const LEVEL_FILE = "level.json";

/** What an addon looks like in a window. */
export type Look = {
  /** The picture it shows, by its file in the game's folder. */
  still: string;
  /** The picture for a way it faces, where it has one. */
  facing: Partial<Record<ScriptWindowDirection, string>>;
};

export type Drawn = {
  /** Every picture the window needs, by its file (Mode.pictures). */
  pictures: Record<string, Picture>;
  /** The game's own pictures that its levels show, by file (Mode.images). */
  images: string[];
  /** By the key of a picture's name (nameKey). */
  looks: ReadonlyMap<string, Look>;
  /** The level.json of each level that has a good one, by the level's ref. */
  maps: ReadonlyMap<string, LevelMap>;
  problems: Problem[];
};

/**
 * A name as it is looked up: "Long Beam" and "long-beam" are the addon
 * long-beam.addon.
 */
export const nameKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-");

/** The pictures an addon has to draw, if its kind has any of this form. */
function picturesOf(addon: Addon): PicturesBlock | undefined {
  if (addon.kind === "character") return addon.sprite;
  return "poses" in addon ? addon : undefined;
}

const list = (words: readonly string[]) =>
  words.join(", ").replace(/, ([^,]*)$/, " and $1");

/** Where a script sets a picture by this name: its line, and where on it. */
function lineOf(source: string, name: string) {
  const lines = source.split(/\r?\n/);
  for (const [at, line] of lines.entries()) {
    const found = /^\s*my\s+picture\s*=\s*"([^"]*)"/i.exec(line);
    if (found && found[1]!.trim() === name)
      return { line: at + 1, start: 0, end: line.length };
  }
  return { line: 0, start: 0, end: 0 };
}

/**
 * What an addon looks like in a window, and how big its pictures are: or why
 * it can't be drawn. `file` is the addon's own, `text` its addon.json, and
 * `name` what it was called by whoever asks.
 */
export function addonLook(
  file: string,
  text: string,
  name: string,
): { look: Look; pictures: Record<string, Picture> } | string {
  const { addon, problems: wrong } = readAddon(text);
  const error = wrong.find(({ kind }) => kind === "error");
  if (!addon || error)
    return `The addon "${name}" can't be used. ${error?.message ?? wrong[0]?.message ?? "Its addon.json can't be read."}`;
  if (isAddonPointer(addon))
    return `The addon "${name}" only says where it is kept, and addons can't be downloaded yet.`;
  const block = picturesOf(addon);
  const first = block?.poses[0];
  if (!block || !first)
    return `The addon "${name}" is a ${addon.kind}, which has no picture to draw.`;
  const size: Picture = {
    width: block.width,
    height: block.height,
    cell: block.cell ?? block.width,
    ...(block.smooth ? { smooth: true as const } : {}),
  };
  // A file in an addon has a path, as if the addon were a folder.
  const fileOf = (own: string) => `${file}/${own}`;
  const look: Look = { still: fileOf(first.file), facing: {} };
  const pictures = { [look.still]: size };
  for (const direction of ["left", "right", "up", "down"] as const) {
    const pose = block.poses.find((each) => each.as === `walk ${direction}`);
    if (!pose) continue;
    look.facing[direction] = fileOf(pose.file);
    pictures[look.facing[direction]] = size;
  }
  return { look, pictures };
}

/**
 * Reads what the game's window will draw. `parsed` gives a member's script
 * as its owner's.
 */
export function readDrawn(
  plan: Plan,
  parsed: (member: Member) => ParsedScript,
): Drawn {
  const problems: Problem[] = [];
  const pictures: Record<string, Picture> = {};
  const looks = new Map<string, Look>();
  const maps = new Map<string, LevelMap>();
  const images = new Set<string>();
  const names = [...plan.addons.keys(), ...plan.broken.keys()]
    .flatMap((file) => {
      const name = addonName(file);
      return name === undefined ? [] : [{ name, file }];
    })
    .sort((one, other) => (one.name < other.name ? -1 : 1));
  const files = new Map(names.map(({ name, file }) => [nameKey(name), file]));
  /** Why a name has no look: said once for each place that names it. */
  const refused = new Map<string, string>();

  /** The look of the addon a name is, or why it has none. */
  const lookOf = (name: string): Look | string => {
    const key = nameKey(name);
    const known = looks.get(key) ?? refused.get(key);
    if (known) return known;
    const why = (message: string) => {
      refused.set(key, message);
      return message;
    };
    const file = files.get(key);
    if (file === undefined)
      return why(
        names.length
          ? `The game has no addon called "${name}". It has ${list(names.map(({ name }) => name))}.`
          : `The game has no addon called "${name}". It has none yet: "splat import" puts one in.`,
      );
    const broken = plan.broken.get(file);
    if (broken !== undefined)
      return why(`The addon "${name}" can't be used. ${broken}`);
    const read = addonLook(file, plan.addons.get(file)!, name);
    if (typeof read === "string") return why(read);
    const { look } = read;
    Object.assign(pictures, read.pictures);
    looks.set(key, look);
    return look;
  };

  const wrong = (
    at: Pick<Problem, "script" | "path" | "line" | "start" | "end">,
    severity: Problem["severity"],
    code: string,
    message: string,
  ) => problems.push({ ...at, severity, code, message });
  const inFile = (path: string) => ({
    script: "",
    path,
    line: 0,
    start: 0,
    end: 0,
  });

  // The scripts of what a window shows: the hero's, and each thing's.
  const shown = (member: Member, level?: Level) => {
    if (member.file === undefined) return;
    const read = parsed(member);
    for (const name of scriptWindowPictures(read)) {
      const look = lookOf(name);
      if (typeof look === "string")
        wrong(
          { script: member.file, ...lineOf(member.source, name) },
          "error",
          "picture/no-addon",
          look,
        );
    }
    const map = level && maps.get(level.ref);
    const { column, row } = scriptWindowPlaced(read);
    if (
      map &&
      ((column !== undefined && column > map.columns) ||
        (row !== undefined && row > map.rows))
    )
      wrong(
        { script: member.file, line: 0, start: 0, end: 0 },
        "warning",
        "picture/outside",
        `This is at column ${column ?? "?"}, row ${row ?? "?"}, and its level has ${map.columns} columns and ${map.rows} rows. So it won't be seen.`,
      );
  };

  for (const level of plan.levels) {
    if (level.map === undefined) continue;
    const path = `${level.folder}/${LEVEL_FILE}`;
    const read = readLevel(level.map);
    for (const { severity, code, message } of read.problems)
      wrong(inFile(path), severity, code, message);
    if (!read.level) continue;
    let fits = true;
    for (const name of new Set(Object.values(read.level.key))) {
      const look = lookOf(name);
      if (typeof look !== "string") continue;
      wrong(inFile(path), "error", "level/no-addon", look);
      fits = false;
    }
    const own = [...plan.images].sort();
    for (const file of new Set(
      (read.level.images ?? []).map(({ file }) => file),
    )) {
      if (plan.images.has(file)) continue;
      wrong(
        inFile(path),
        "error",
        "level/no-image",
        own.length
          ? `The game has no image called "${file}". Its images folder has ${list(own)}.`
          : `The game has no image called "${file}". A picture goes in the game's images folder.`,
      );
      fits = false;
    }
    if (!fits) continue;
    maps.set(level.ref, read.level);
    for (const { file } of read.level.images ?? [])
      images.add(`${IMAGES}/${file}`);
  }
  shown(plan.hero);
  for (const level of plan.levels)
    for (const thing of level.things) shown(thing, level);
  return { pictures, images: [...images].sort(), looks, maps, problems };
}

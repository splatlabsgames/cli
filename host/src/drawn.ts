/**
 * What a game's window draws: the addons and the pictures that its scripts and
 * its levels name, and each level's level.json. All of it is read before the
 * game starts, so a window has every picture from its first frame.
 */
import {
  isAddonPointer,
  readAddon,
  type Addon,
  type PicturesBlock,
} from "@splatlabsgames/addon-format";
import {
  scriptIdKey,
  scriptWindowPictures,
  scriptWindowPlaced,
  scriptWords,
  type ParsedScript,
  type ScriptWindowDirection,
} from "@splatlabsgames/splat-script";

import type { Level, Member, Plan } from "./folder";
import { emptyLevel, readLevel, type Cell, type LevelMap } from "./level";
import type { Picture, Problem, Scene } from "./messages";
import {
  folderOf,
  gameFiles,
  isAddonFile,
  nameOf,
  ownPicture,
  pathFrom,
  pictureFile,
  type NoFile,
} from "./picture-path";
import { cellsOf, saidOf, type Said } from "./places";

/** What a level's looks are in, beside its script. */
export const LEVEL_FILE = "level.json";

/** What an addon or a picture looks like in a window. */
export type Look = {
  /** The picture it shows, by its file in the game's folder. */
  still: string;
  /** The picture for a way it faces, where it has one. */
  facing: Partial<Record<ScriptWindowDirection, string>>;
};

/** What the hero or a thing can look like. */
export type Looks = {
  /** Until its script sets a picture: what is beside it, with its name. */
  own?: Look;
  /** By the words its script, or its family's, gives for its picture. */
  named: ReadonlyMap<string, Look>;
};

/** A level that has a good level.json. */
export type DrawnLevel = {
  scene: Scene;
  /** Where the hero comes in, if it says. */
  hero?: Cell;
};

export type Drawn = {
  /** Every picture of an addon that the window needs (Mode.pictures). */
  pictures: Record<string, Picture>;
  /** The game's own pictures that it needs, by file (Mode.images). */
  images: string[];
  /** What the hero and each thing with a script looks like, by its ref. */
  looks: ReadonlyMap<string, Looks>;
  /** By the level's ref. */
  levels: ReadonlyMap<string, DrawnLevel>;
  /**
   * The cell of each thing whose script leaves out its column or its row, by
   * its ref: where it is when the hero enters its level.
   */
  cells: ReadonlyMap<string, Cell>;
  problems: Problem[];
};

/** What a plain picture looks like: the same whichever way it faces. */
export const pictureLook = (file: string): Look => ({
  still: file,
  facing: {},
});

/** The pictures an addon has to draw, if its kind has any of this form. */
function picturesOf(addon: Addon): PicturesBlock | undefined {
  if (addon.kind === "character") return addon.sprite;
  return "poses" in addon ? addon : undefined;
}

/** Where a script sets a picture by this name: its line, and where on it. */
function lineOf(source: string, name: string) {
  const lines = source.split(/\r?\n/);
  for (const [at, line] of lines.entries()) {
    const found = /^\s*my\s+picture\s*=\s*"([^"]*)"/i.exec(line);
    if (found && found[1]!.trim().replaceAll("\\@", "@") === scriptWords(name))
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

/** What a script says of where its thing is. */
function saidIn(read: ParsedScript): Said {
  const { column, row } = scriptWindowPlaced(read);
  const lines = new Set(read.setup.map(({ word }) => word));
  const isFixed =
    (column === undefined && lines.has("window_my_column")) ||
    (row === undefined && lines.has("window_my_row"));
  return {
    ...(column === undefined ? {} : { column }),
    ...(row === undefined ? {} : { row }),
    isFixed,
  };
}

/**
 * Reads what the game's window will draw. `parsed` gives the script of a
 * member, or of a family, as its owner's. `grid` is how many cells the window
 * has: a level with no level.json is as big as that.
 */
export function readDrawn(
  plan: Plan,
  parsed: (script: Pick<Member, "kind" | "source">) => ParsedScript,
  grid: { columns: number; rows: number },
): Drawn {
  const problems: Problem[] = [];
  const pictures: Record<string, Picture> = {};
  const images = new Set<string>();
  const looks = new Map<string, Looks>();
  const levels = new Map<string, DrawnLevel>();
  const sizes = new Map<string, LevelMap>();
  const places = new Map<string, Said>();
  const files = gameFiles([
    ...plan.addons.keys(),
    ...plan.broken.keys(),
    ...plan.images,
  ]);
  /** The look of each addon that has one, by its file. */
  const known = new Map<string, Look>();

  /** What a file looks like, or why it can't be drawn. */
  const lookOf = (file: string, words: string): Look | string => {
    if (!isAddonFile(file)) {
      images.add(file);
      return pictureLook(file);
    }
    const had = known.get(file);
    if (had) return had;
    const broken = plan.broken.get(file);
    if (broken !== undefined)
      return `The addon "${words}" can't be used. ${broken}`;
    const read = addonLook(file, plan.addons.get(file)!, words);
    if (typeof read === "string") return read;
    Object.assign(pictures, read.pictures);
    known.set(file, read.look);
    return read.look;
  };
  /** What some words written in a folder look like, or what is wrong. */
  const named = (words: string, folder: string): Look | NoFile => {
    const file = pictureFile(words, folder, files);
    if (typeof file !== "string") return file;
    const look = lookOf(file, words);
    return typeof look === "string"
      ? { code: "picture/cant-draw", message: look }
      : look;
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

  /** The looks of what a script, by its file, writes for its picture. */
  const writtenIn = (file: string, source: string, read: ParsedScript) => {
    const found = new Map<string, Look>();
    for (const words of scriptWindowPictures(read)) {
      const look = named(words, folderOf(file));
      if ("code" in look)
        wrong(
          { script: file, ...lineOf(source, words) },
          "error",
          look.code,
          look.message,
        );
      else found.set(words, look);
    }
    return found;
  };
  // The scripts of what a window shows: the hero's, and each thing's.
  const shown = (member: Member, level?: Level) => {
    const { file } = member;
    if (file === undefined) return;
    const read = parsed(member);
    const own = writtenIn(file, member.source, read);
    const its =
      member.family === undefined
        ? undefined
        : familyLooks.get(scriptIdKey(member.family));
    for (const [words, { still }] of its?.looks ?? []) {
      const mine = own.get(words)?.still;
      if (mine === undefined || mine === still) continue;
      // What the game is told of a picture is only its words.
      const path = pathFrom(
        folderOf(file),
        pictureFile(words, folderOf(file), files) as string,
      );
      wrong(
        { script: file, ...lineOf(member.source, words) },
        "error",
        "picture/two-files",
        `"${words}" is one picture here and another in ${its!.file}, as each starts from its own folder. Write this one as "${path === words ? `./${path}` : path}".`,
      );
    }
    const looked: Looks = { named: new Map([...(its?.looks ?? []), ...own]) };
    const { picture = its?.picture } = scriptWindowPlaced(read);
    const said = saidOf(saidIn(read), its?.said);
    const { column, row } = said;
    if (level) places.set(member.ref, said);
    const beside = picture === undefined ? ownPicture(file, files) : undefined;
    if (beside !== undefined) {
      const look = lookOf(beside, nameOf(beside));
      if (typeof look !== "string") looked.own = look;
      // No script asked for it, so it may be there for something else.
      else
        wrong(
          { script: file, line: 0, start: 0, end: 0 },
          "warning",
          "picture/cant-draw",
          `${nameOf(beside)} is beside this script and has its name, and can't be its picture. ${look}`,
        );
    }
    looks.set(member.ref, looked);
    const size = level && sizes.get(level.ref);
    if (
      size &&
      ((column !== undefined && column > size.columns) ||
        (row !== undefined && row > size.rows))
    )
      wrong(
        { script: file, line: 0, start: 0, end: 0 },
        "warning",
        "picture/outside",
        `This is at column ${column ?? "?"}, row ${row ?? "?"}, and its level has ${size.columns} columns and ${size.rows} rows. So it won't be seen.`,
      );
  };

  for (const level of plan.levels) {
    if (level.map === undefined) continue;
    const path = `${level.folder}/${LEVEL_FILE}`;
    const { level: map, problems: found } = readLevel(level.map);
    for (const { severity, code, message } of found)
      wrong(inFile(path), severity, code, message);
    if (!map) continue;
    /** The file each of its words is, or nothing once that was told. */
    const shows = new Map<string, string>();
    const used = [
      ...Object.values(map.key),
      ...(map.images ?? []).map(({ file }) => file),
    ];
    for (const words of new Set(used)) {
      const look = named(words, level.folder);
      if ("code" in look) wrong(inFile(path), "error", look.code, look.message);
      else shows.set(words, look.still);
    }
    if (used.some((words) => !shows.has(words))) continue;
    sizes.set(level.ref, map);
    levels.set(level.ref, {
      scene: {
        key: Object.fromEntries(
          Object.entries(map.key).map(([cell, words]) => [
            cell,
            shows.get(words)!,
          ]),
        ),
        ground: map.ground,
        top: map.top,
        ...(map.images?.length
          ? {
              images: map.images.map((image) => ({
                ...image,
                file: shows.get(image.file)!,
              })),
            }
          : {}),
      },
      ...(map.hero ? { hero: map.hero } : {}),
    });
  }
  // A family's paths start from its own folder, and its members have them too.
  const familyLooks = new Map(
    plan.families.map(({ id, file, source }) => {
      const read = parsed({ kind: "thing", source });
      const { picture } = scriptWindowPlaced(read);
      const looks = writtenIn(file, source, read);
      return [scriptIdKey(id), { file, looks, picture, said: saidIn(read) }];
    }),
  );
  shown(plan.hero);
  const cells = new Map<string, Cell>();
  for (const level of plan.levels) {
    for (const thing of level.things) shown(thing, level);
    const things = level.things.filter(({ ref }) => places.has(ref));
    const map = sizes.get(level.ref) ?? emptyLevel(grid.columns, grid.rows);
    const found = cellsOf(
      map,
      things.map(({ ref }) => places.get(ref)!),
    );
    for (const [at, { ref }] of things.entries()) {
      const { column, row } = places.get(ref)!;
      const isSaid = column !== undefined && row !== undefined;
      if (found[at] && !isSaid) cells.set(ref, found[at]);
    }
  }
  return {
    pictures,
    images: [...images].sort(),
    looks,
    levels,
    cells,
    problems,
  };
}

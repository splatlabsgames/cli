/**
 * What the files in a game's folder mean: which is the game's script, the
 * hero's, the window's, a level's or a thing's, and what the rest are for. It goes by
 * their names alone, so anything that can list a folder can use it.
 */
import {
  cleanScriptId,
  SCRIPT_TAKEN_IDS,
  scriptIdKey,
} from "@splatlabsgames/splat-script";

import type { Folder, Problem } from "./messages";
import type { Kind } from "./vocabulary";

/** One that a script can name, and that has a script of its own. */
export type Member = {
  kind: Exclude<Kind, "script">;
  /**
   * What the game knows it by. Two levels can each have an {enemy1}, so a
   * thing's has its level in front: "first/enemy1".
   */
  ref: string;
  /** Its ID, as its files have it: "lamp post" for lamp-post. */
  id: string;
  /** Its file's name, as an import would have it. Absent: it has none. */
  file?: string;
  source: string;
  /**
   * A thing's family, by its ID, once its script is read (the folder alone
   * doesn't say: it is the script's "my family = {goblins}").
   */
  family?: string;
};

/** A script its members share: families/goblins.splatscript is {goblins}. */
export type Family = { id: string; file: string; source: string };

export type Level = Member & {
  things: Member[];
  /** Its folder in the game's: "levels/cellar". */
  folder: string;
  /** What is in its level.json, when it has one. */
  map?: string;
};

export type Plan = {
  game: Member;
  hero: Member;
  /** The game's window, when it has a window.splatscript: it has none without. */
  window?: Member;
  /** By name. */
  levels: Level[];
  /** By name. */
  families: Family[];
  /** The scripts others can import, by the name they import them by. */
  libraries: ReadonlyMap<string, string>;
  /** What is in each addon's addon.json, by its folder in `addons`. */
  addons: ReadonlyMap<string, string>;
  /** The names of the pictures in the game's `images` folder. */
  images: ReadonlySet<string>;
  /** What is wrong with the folder itself. */
  problems: Problem[];
};

const GAME = "game";
const HERO = "hero";
const WINDOW = "window";
const LEVELS = "levels";
const LEVEL = "level";
const FAMILIES = "families";
/**
 * The addons of the game, each a folder. Their scripts are written for the
 * game that the addon is for, so they are none of this game's.
 */
const ADDONS = "addons";

/**
 * IDs that mean something already, in every script: the terminal's own, and
 * the language's (`{sender}`, `{Family}` and the others).
 */
const TAKEN = new Set([
  "game",
  "hero",
  "heroes",
  "heros",
  "levels",
  "me",
  ...SCRIPT_TAKEN_IDS,
]);
/** And one more in a game with a window. */
const WINDOWED = new Set([...TAKEN, WINDOW]);

/** A file's name as an ID: a "-" or "_" is a space. */
const idOf = (name: string) => cleanScriptId(name.replace(/[-_]/g, " "));

const byName = (one: { id: string }, other: { id: string }) =>
  scriptIdKey(one.id) < scriptIdKey(other.id) ? -1 : 1;

/** Whether a file is an addon's, by its path in the game's folder. */
export const isInAddons = (path: string) => path.startsWith(`${ADDONS}/`);

export function planFolder({
  scripts: found,
  folders,
  maps = {},
  addons = {},
  images = [],
}: Folder): Plan {
  // Whoever lists the folder may do it in any order.
  const scripts = found
    .filter(({ name }) => !isInAddons(name))
    .sort((one, other) => (one.name < other.name ? -1 : 1));
  const problems: Problem[] = [];
  const wrong = (
    path: string,
    code: string,
    message: string,
    severity: Problem["severity"] = "error",
  ) =>
    problems.push({
      script: "",
      path,
      line: 0,
      start: 0,
      end: 0,
      severity,
      code: `terminal/${code}`,
      message,
    });
  const ending = ".splatscript";
  const files = new Map(scripts.map(({ name, source }) => [name, source]));
  const reserved = files.has(WINDOW) ? WINDOWED : TAKEN;

  /** Takes an ID for what is at a path, or says why it can't have it. */
  const named = (
    path: string,
    name: string,
    taken: Map<string, string>,
  ): string => {
    const id = idOf(name);
    const key = scriptIdKey(id);
    const other = taken.get(key);
    if (reserved.has(key) || !key)
      wrong(
        path,
        "taken-name",
        `{${id}} is a name scripts already use for something else. Give it another.`,
      );
    else if (other !== undefined)
      wrong(
        path,
        "same-name",
        `${other} is called {${id}} too. Give one of them another name.`,
      );
    else taken.set(key, path);
    return id;
  };

  const levels: Level[] = [];
  const levelNames = new Map<string, string>();
  /** The folders in `levels`, also those with nothing in them. */
  const levelFolders = new Set(
    [...folders, ...scripts.map(({ name }) => name.replace(/\/[^/]*$/, ""))]
      .map((path) => path.split("/"))
      .filter(([first, second]) => first === LEVELS && second !== undefined)
      .map(([, second]) => second!),
  );
  for (const folder of [...levelFolders].sort()) {
    const path = `${LEVELS}/${folder}`;
    const id = named(path, folder, levelNames);
    const file = `${path}/${LEVEL}`;
    levels.push({
      kind: "level",
      ref: id,
      id,
      ...(files.has(file) ? { file } : {}),
      source: files.get(file) ?? "",
      things: [],
      folder: path,
      ...(Object.hasOwn(maps, path) ? { map: maps[path]! } : {}),
    });
    const things = levels.at(-1)!.things;
    const names = new Map<string, string>();
    for (const { name, source } of scripts) {
      const parts = name.split("/");
      if (parts[0] !== LEVELS || parts[1] !== folder || name === file) continue;
      if (parts.length !== 3) {
        wrong(
          name + ending,
          "too-deep",
          `A level's scripts go right in its folder, ${path}.`,
        );
        continue;
      }
      if (parts[2]!.toLowerCase() === LEVEL) {
        wrong(
          name + ending,
          "capitals",
          `The level's own script is called ${LEVEL}${ending}, in small letters.`,
        );
        continue;
      }
      const thing = named(name + ending, parts[2]!, names);
      things.push({
        kind: "thing",
        ref: `${id}/${thing}`,
        id: thing,
        file: name,
        source,
      });
    }
    things.sort(byName);
  }
  levels.sort(byName);

  // A family's name is one for the whole game, as a level's is.
  const families: Family[] = [];
  const familyNames = new Map<string, string>();
  for (const { name, source } of scripts) {
    const [first, ...rest] = name.split("/");
    if (first !== FAMILIES || !rest.length) continue;
    if (rest.length !== 1) {
      wrong(
        name + ending,
        "too-deep",
        `A family's script goes right in the ${FAMILIES} folder.`,
      );
      continue;
    }
    const id = named(name + ending, rest[0]!, familyNames);
    const level = levelNames.get(scriptIdKey(id));
    if (level !== undefined)
      wrong(
        name + ending,
        "same-name",
        `${level} is a level called {${id}}. Give one of them another name.`,
      );
    families.push({ id, file: name, source });
  }
  families.sort(byName);

  for (const { things } of levels)
    for (const { id, file } of things) {
      const level = levelNames.get(scriptIdKey(id));
      const family = familyNames.get(scriptIdKey(id));
      if (level !== undefined)
        wrong(
          file + ending,
          "same-name",
          `${level} is a level called {${id}}. Give one of them another name.`,
        );
      else if (family !== undefined)
        wrong(
          file + ending,
          "same-name",
          `${family} is a family called {${id}}. Give one of them another name.`,
        );
    }

  const libraries = new Map<string, string>();
  for (const { name, source } of scripts) {
    if (name === GAME || name === HERO || name === WINDOW) continue;
    const [first, ...rest] = name.split("/");
    if (first === FAMILIES && rest.length) continue;
    if (first === LEVELS && rest.length) {
      if (rest.length === 1)
        wrong(
          name + ending,
          "no-level",
          `A script in ${LEVELS} belongs in the folder of its level, like ${LEVELS}/first/${rest[0]}${ending}.`,
        );
      continue;
    }
    const small = name.toLowerCase();
    if (small === GAME || small === HERO || small === WINDOW)
      wrong(
        name + ending,
        "capitals",
        `The ${small}'s script is called ${small}${ending}, in small letters.`,
      );
    else libraries.set(name, source);
  }

  if (!files.has(GAME) && levels.length !== 1)
    wrong(
      "",
      "which-level",
      levels.length
        ? `There are ${levels.length} levels here, so say which comes first in ${GAME}${ending}: play the {${levels[0]!.id}}.`
        : `There is no game here. A game has a ${GAME}${ending}, or a level like ${LEVELS}/first.`,
    );

  const lone = (
    kind: "game" | "hero" | "window",
    name: string,
    id: string,
  ): Member => ({
    kind,
    ref: id,
    id,
    ...(files.has(name) ? { file: name } : {}),
    source: files.get(name) ?? "",
  });
  return {
    game: lone("game", GAME, "Game"),
    hero: lone("hero", HERO, "Hero"),
    ...(files.has(WINDOW) ? { window: lone("window", WINDOW, "Window") } : {}),
    levels,
    families,
    libraries,
    addons: new Map(Object.entries(addons)),
    images: new Set(images),
    problems,
  };
}

/**
 * Everyone in a game: the window if it has one, the game, the hero, and each
 * level with its things.
 */
export const membersOf = ({ game, hero, window, levels }: Plan): Member[] => [
  ...(window ? [window] : []),
  game,
  hero,
  ...levels.flatMap((level) => [level, ...level.things]),
];

/**
 * The rows of the Files panel, in its two views. What a script is for comes
 * from the same code that reads a game's folder to play it.
 */
import { planFolder, type Plan } from "../../packages/game-core/src/folder";
import {
  isPlainPicture,
  nameOf,
} from "../../packages/game-core/src/picture-path";
import type { Entry, Kind } from "./backend";

export const ENDING = ".splatscript";

export type Row = {
  /** A file's or folder's path. A group of game view has a "?" in front. */
  id: string;
  name: string;
  kind: Kind | "map";
  items?: Row[];
};

/** The game's own folder, in file view. */
export const TOP = "/";
const LEVELS = "?levels";
const FAMILIES = "?families";
const HELPERS = "?helpers";
const ADDONS = "?addons";
const IMAGES = "?images";
const LOST = "?lost";

/** Whether a row is a file or a folder that is there, and not a group. */
export const isPath = (id: string) => id !== TOP && !id.startsWith("?");

export function planOf(entries: readonly Entry[]): Plan {
  const of = (kind: Kind) =>
    entries.filter((entry) => entry.kind === kind).map(({ path }) => path);
  return planFolder({
    scripts: of("script").map((path) => ({
      name: path.slice(0, -ENDING.length),
      source: "",
    })),
    folders: of("folder"),
  });
}

/** The file of the game's window, if it has one. */
export const windowPath = (plan: Plan) =>
  plan.window?.file === undefined ? undefined : plan.window.file + ENDING;

/** The file that says what a level looks like, in the level's folder. */
export const MAP = "level.json";

/** The level whose map a file is, in a game with a window. */
export function levelOfMap(
  plan: Plan,
  entries: readonly Entry[],
  path: string | null,
) {
  if (path === null || plan.window?.file === undefined) return undefined;
  const levels = levelsOf(plan, entries);
  const at = levels.findIndex(({ folder }) => path === `${folder}/${MAP}`);
  if (at < 0) return undefined;
  return {
    ...levels[at]!,
    /** The scripts of its things. */
    things: plan.levels[at]!.things.map(({ id, file }) => ({
      name: id,
      path: file! + ENDING,
    })),
  };
}

/** Whether a file is an addon, by its name. */
export const isAddon = (path: string | null) => /\.addon$/i.test(path ?? "");

/**
 * Whether a row can be exported: an addon, a picture, or a folder with an
 * addon's files in it, which is packed.
 */
export const canExport = (
  { id, kind }: Row,
  entries: readonly Entry[],
): boolean =>
  kind === "addon" ||
  kind === "picture" ||
  (kind === "folder" &&
    isPath(id) &&
    entries.some(({ path }) => path === `${id}/addon.json`));

/** The parts of the game. */
export function gameRows(plan: Plan, entries: readonly Entry[]): Row[] {
  const shown = new Set<string>();
  const script = (name: string, file: string): Row => {
    shown.add(file + ENDING);
    return { id: file + ENDING, name, kind: "script" };
  };
  const group = (id: string, name: string, items: Row[]): Row[] =>
    items.length ? [{ id, name, kind: "folder", items }] : [];

  const { game, hero, window, levels, families, libraries } = plan;
  const rows = [
    ...(game.file ? [script("Game", game.file)] : []),
    ...(hero.file ? [script("Hero", hero.file)] : []),
    ...(window?.file ? [script("Window", window.file)] : []),
    ...group(
      LEVELS,
      "Levels",
      levels.map((level): Row => {
        const things = level.things.map((thing) =>
          script(thing.id, thing.file!),
        );
        const own = level.file ? [script("The level", level.file)] : [];
        const folder = levelFolder(level, entries);
        // What the level looks like, in a game that shows it. The row is
        // there before the file is.
        const map: Row[] = window?.file
          ? [{ id: `${folder}/${MAP}`, name: "Map", kind: "map" }]
          : [];
        return {
          id: folder,
          name: level.id,
          kind: "folder",
          items: [...own, ...map, ...things],
        };
      }),
    ),
    ...group(
      FAMILIES,
      "Families",
      families.map(({ id, file }) => script(id, file)),
    ),
    ...group(
      HELPERS,
      "Helpers",
      [...libraries.keys()].map((name) => script(name, name)),
    ),
    ...group(ADDONS, "Addons", rowsOf(addonsIn(entries), "addon")),
    ...group(IMAGES, "Images", rowsOf(imagesIn(entries), "picture")),
  ];
  // Without this, a script in a wrong place would only be gone.
  const lost = entries.filter(
    ({ path, kind }) => kind === "script" && !shown.has(path),
  );
  return [
    ...rows,
    ...group(
      LOST,
      "In the wrong place",
      lost.map(({ path }) => ({ id: path, name: path, kind: "script" })),
    ),
  ];
}

const rowsOf = (paths: readonly string[], kind: Kind): Row[] =>
  [...shortNames(paths)].map(([id, name]) => ({ id, name, kind }));

/** The addons of the game, wherever they are, by their paths. */
export const addonsIn = (entries: readonly Entry[]) =>
  entries.flatMap(({ path, kind }) => (kind === "addon" ? [path] : []));

/** The game's own pictures, wherever they are, by their paths. */
export const imagesIn = (entries: readonly Entry[]) =>
  entries.flatMap(({ path, kind }) =>
    kind === "picture" && isPlainPicture(path) ? [path] : [],
  );

/**
 * What addons and pictures are called where a kid sees them, by their paths:
 * "grass" for addons/grass.addon, and "tree.png" for images/tree.png. Two of
 * the same name have their folder in front, or their whole path when that is
 * the same too.
 */
export function shortNames(paths: readonly string[]): Map<string, string> {
  const ways = [
    nameOf,
    (path: string) => path.split("/").slice(-2).join("/"),
    (path: string) => path,
  ].map((way) => (path: string) => way(path).replace(/\.addon$/i, ""));
  const names = new Map<string, string>();
  let left = paths;
  for (const [at, way] of ways.entries()) {
    const counts = new Map<string, number>();
    for (const path of left) {
      const name = way(path).toLowerCase();
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const isTaken = (path: string) =>
      at < ways.length - 1 && counts.get(way(path).toLowerCase())! > 1;
    for (const path of left) names.set(path, way(path));
    left = left.filter(isTaken);
  }
  return names;
}

/** A level's folder. Its name isn't its ID: that has no "-" in it. */
function levelFolder(level: Plan["levels"][number], entries: readonly Entry[]) {
  const file = level.file ?? level.things[0]?.file;
  if (file) return file.slice(0, file.lastIndexOf("/"));
  const same = (name: string) => name.replace(/[-_ ]+/g, " ").trim();
  return (
    entries.find(
      ({ path, kind }) =>
        kind === "folder" &&
        /^levels\/[^/]+$/.test(path) &&
        same(path.slice("levels/".length)) === same(level.id),
    )?.path ?? `levels/${level.id}`
  );
}

/** The levels of the game, for something new to go in. */
export const levelsOf = (plan: Plan, entries: readonly Entry[]) =>
  plan.levels.map((level) => ({
    name: level.id,
    folder: levelFolder(level, entries),
  }));

/** The folders and files as they are, in the game's own folder. */
export function fileRows(game: string, entries: readonly Entry[]): Row[] {
  const top: Row = { id: TOP, name: game, kind: "folder", items: [] };
  const folders = new Map([["", top.items!]]);
  const place = (path: string) =>
    folders.get(path.slice(0, Math.max(0, path.lastIndexOf("/"))));
  // By name a folder comes before what is in it.
  for (const { path, kind } of entries) {
    const row: Row = {
      id: path,
      name: path.slice(path.lastIndexOf("/") + 1),
      kind,
    };
    if (kind === "folder") folders.set(path, (row.items = []));
    place(path)?.push(row);
  }
  const inOrder = (rows: Row[]) => {
    rows.sort(
      (one, other) =>
        Number(!one.items) - Number(!other.items) ||
        one.name.localeCompare(other.name),
    );
    for (const { items } of rows) if (items) inOrder(items);
  };
  inOrder(top.items!);
  return [top];
}

type Nested<T> = { id: string; items?: readonly T[] };

/** The rows that show, from top to bottom: what is in a shut folder doesn't. */
export const showing = <T extends Nested<T>>(
  rows: readonly T[],
  open: ReadonlySet<string>,
): T[] =>
  rows.flatMap((row) => [
    row,
    ...(row.items && open.has(row.id) ? showing(row.items, open) : []),
  ]);

/**
 * The folder that a file goes in when it is dropped on a row: the row's own,
 * or the innermost one that the row is in. "" is the game's own. In game view
 * only the levels are folders: a group has files from anywhere. Undefined:
 * there is no such row.
 */
export function dropFolder<T extends Nested<T>>(
  rows: readonly T[],
  id: string | undefined,
  around = "",
): string | undefined {
  for (const row of rows) {
    const folder = row.items && isPath(row.id) ? row.id : around;
    if (row.id === id) return folder;
    const inside = row.items && dropFolder(row.items, id, folder);
    if (inside !== undefined) return inside;
  }
  return undefined;
}

/** The folders and groups that a row is in, in either view. */
export function around(rows: readonly Row[], id: string): string[] {
  for (const row of rows) {
    if (row.id === id) return [];
    const inside = row.items && around(row.items, id);
    if (inside && (inside.length || row.items!.some((each) => each.id === id)))
      return [row.id, ...inside];
  }
  return [];
}

/** What is open at first: all of a small game. */
export function openAtFirst(plan: Plan, entries: readonly Entry[]) {
  const levels = levelsOf(plan, entries).map(({ folder }) => folder);
  return new Set([
    TOP,
    LEVELS,
    FAMILIES,
    HELPERS,
    ADDONS,
    IMAGES,
    LOST,
    "levels",
    "families",
    ...levels.slice(0, levels.length > 4 ? 1 : 4),
  ]);
}

/** A file's name for its tab: two of the same name have their folder too. */
export function tabNames(paths: readonly string[]): string[] {
  const short = (path: string) =>
    path.slice(path.lastIndexOf("/") + 1).replace(ENDING, "");
  return paths.map((path) => {
    const name = short(path);
    const parts = path.split("/");
    const isTwice =
      name === "level" ||
      name === MAP ||
      paths.some((each) => each !== path && short(each) === name);
    return isTwice && parts.length > 1 ? `${parts.at(-2)}/${name}` : name;
  });
}

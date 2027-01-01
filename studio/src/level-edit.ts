/**
 * Changes to a level's map: painting a cell, making the level bigger, and
 * moving where the hero starts. A map is what host/src/level.ts reads from a
 * level.json, and writes back. There is nothing of a page in here.
 */
import { nameKey } from "../../host/src/drawn";
import {
  EMPTY_CELL,
  LEVEL_CELLS,
  type Cell,
  type LevelMap,
} from "../../host/src/level";

/** What is on the ground, or what is on top of that. */
export type Layer = "ground" | "top";

/** The characters a cell can be, in the order they are given out. */
const CHARACTERS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=?!~^$@";

/** How many kinds of scenery a level can have. */
export const MOST_KINDS = CHARACTERS.length;

export const isInside = (map: LevelMap, { column, row }: Cell) =>
  column >= 1 && row >= 1 && column <= map.columns && row <= map.rows;

/** The character an addon has in a level, or one that is free for it. */
function characterOf(map: LevelMap, name: string) {
  const [known] =
    Object.entries(map.key).find(
      ([, each]) => nameKey(each) === nameKey(name),
    ) ?? [];
  if (known !== undefined) return known;
  // Its own first letter, if it can be: "g" reads as grass.
  const first = [...name].find((letter) => CHARACTERS.includes(letter));
  return [first?.toLowerCase(), first?.toUpperCase(), ...CHARACTERS].find(
    (each) => each !== undefined && !Object.hasOwn(map.key, each),
  );
}

/** Only what is in a cell is in the key. */
function tidied(map: LevelMap): LevelMap {
  const used = new Set([...map.ground, ...map.top].flatMap((row) => [...row]));
  return {
    ...map,
    key: Object.fromEntries(
      Object.entries(map.key).filter(([character]) => used.has(character)),
    ),
  };
}

/** The addon in a cell, by the name the level has for it. */
export function inCell(map: LevelMap, layer: Layer, { column, row }: Cell) {
  const character = [...(map[layer][row - 1] ?? "")][column - 1];
  return character === undefined || character === EMPTY_CELL
    ? undefined
    : map.key[character];
}

/**
 * The map with an addon in a cell, or with nothing there for null. It is
 * the same map when nothing changes, and null when the level has no
 * character left for another kind.
 */
export function painted(
  map: LevelMap,
  layer: Layer,
  cell: Cell,
  name: string | null,
): LevelMap | null {
  if (!isInside(map, cell)) return map;
  const character = name === null ? EMPTY_CELL : characterOf(map, name);
  if (character === undefined) return null;
  const line = [...map[layer][cell.row - 1]!];
  if (line[cell.column - 1] === character) return map;
  line[cell.column - 1] = character;
  return tidied({
    ...map,
    key:
      name === null || Object.hasOwn(map.key, character)
        ? map.key
        : { ...map.key, [character]: name },
    [layer]: map[layer].map((row, at) =>
      at === cell.row - 1 ? line.join("") : row,
    ),
  });
}

const within = (value: number) =>
  Math.min(LEVEL_CELLS.max, Math.max(LEVEL_CELLS.min, Math.round(value)));

/**
 * The map with another size. What is past the new edges is gone, and the
 * hero's start is moved inside them.
 */
export function resized(map: LevelMap, columns: number, rows: number) {
  const wide = within(columns);
  const high = within(rows);
  if (wide === map.columns && high === map.rows) return map;
  const fit = (lines: readonly string[]) =>
    Array.from({ length: high }, (_, at) => {
      const cells = [...(lines[at] ?? "")].slice(0, wide);
      return cells.join("") + EMPTY_CELL.repeat(wide - cells.length);
    });
  return tidied({
    ...map,
    columns: wide,
    rows: high,
    ground: fit(map.ground),
    top: fit(map.top),
    ...(map.hero
      ? {
          hero: {
            column: Math.min(map.hero.column, wide),
            row: Math.min(map.hero.row, high),
          },
        }
      : {}),
  });
}

/** The map with the hero starting in a cell, or nowhere of its own. */
export function withHero(map: LevelMap, cell: Cell | undefined): LevelMap {
  const { column, row } = map.hero ?? {};
  if (cell ? column === cell.column && row === cell.row : !map.hero) return map;
  const next = { ...map };
  delete next.hero;
  return cell && isInside(map, cell) ? { ...next, hero: cell } : next;
}

/** The kinds of scenery in a level, and how many cells have each. */
export function kindsIn(map: LevelMap) {
  const counts = new Map<string, number>();
  for (const row of [...map.ground, ...map.top])
    for (const character of row)
      counts.set(character, (counts.get(character) ?? 0) + 1);
  return Object.entries(map.key)
    .map(([character, name]) => ({
      character,
      name,
      count: counts.get(character) ?? 0,
    }))
    .sort((one, other) => one.name.localeCompare(other.name));
}

/**
 * The cell that a dot of the drawing is in, where the grid was drawn with its
 * top left corner at `left`, `top` and cells of `cell` dots. Undefined: it is
 * in none.
 */
export function cellAt(
  grid: { left: number; top: number; cell: number },
  map: Pick<LevelMap, "columns" | "rows">,
  x: number,
  y: number,
): Cell | undefined {
  if (!(grid.cell > 0)) return undefined;
  const cell = {
    column: Math.floor((x - grid.left) / grid.cell) + 1,
    row: Math.floor((y - grid.top) / grid.cell) + 1,
  };
  return cell.column >= 1 &&
    cell.row >= 1 &&
    cell.column <= map.columns &&
    cell.row <= map.rows
    ? cell
    : undefined;
}

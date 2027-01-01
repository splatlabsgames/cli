/**
 * Changes to a level's map: painting a cell, making the level bigger, moving
 * where the hero starts, and putting the game's own pictures on it. A map is
 * what packages/game-core/src/level.ts reads from a level.json, and writes back. There is
 * nothing of a page in here.
 */
import {
  EMPTY_CELL,
  IMAGE_WIDTH,
  LEVEL_CELLS,
  LEVEL_IMAGES,
  rounded,
  turnOf,
  type Cell,
  type LevelImage,
  type LevelMap,
} from "../../packages/game-core/src/level";
import { nameOf } from "../../packages/game-core/src/picture-path";

/** What is on the ground, or what is on top of that. */
export type Layer = "ground" | "top";

/** The characters a cell can be, in the order they are given out. */
const CHARACTERS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=?!~^$@";

/** How many kinds of scenery a level can have. */
export const MOST_KINDS = CHARACTERS.length;

export const isInside = (map: LevelMap, { column, row }: Cell) =>
  column >= 1 && row >= 1 && column <= map.columns && row <= map.rows;

/** The character a picture has in a level, by the words that the key has. */
const knownAs = (map: LevelMap, words: string) =>
  Object.entries(map.key).find(([, each]) => each === words)?.[0];

/** The character a picture has in a level, or one that is free for it. */
function characterOf(map: LevelMap, words: string) {
  const known = knownAs(map, words);
  if (known !== undefined) return known;
  // Its own first letter, if it can be: "g" reads as grass.
  const first = [...nameOf(words)].find((each) => CHARACTERS.includes(each));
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

/** The picture in a cell, by the words the level has for it. */
export function inCell(map: LevelMap, layer: Layer, { column, row }: Cell) {
  const character = [...(map[layer][row - 1] ?? "")][column - 1];
  return character === undefined || character === EMPTY_CELL
    ? undefined
    : map.key[character];
}

/**
 * The map with a picture in a cell, or with nothing there for null. `words`
 * are the picture's as the level's key has them, or will. It is the same map
 * when nothing changes, and null when the level has no character left for
 * another kind.
 */
export function painted(
  map: LevelMap,
  layer: Layer,
  cell: Cell,
  words: string | null,
): LevelMap | null {
  if (!isInside(map, cell)) return map;
  const character = words === null ? EMPTY_CELL : characterOf(map, words);
  if (character === undefined) return null;
  const line = [...map[layer][cell.row - 1]!];
  if (line[cell.column - 1] === character) return map;
  line[cell.column - 1] = character;
  return tidied({
    ...map,
    key:
      words === null || Object.hasOwn(map.key, character)
        ? map.key
        : { ...map.key, [character]: words },
    [layer]: map[layer].map((row, at) =>
      at === cell.row - 1 ? line.join("") : row,
    ),
  });
}

/**
 * The map without the scenery that is uppermost in a cell: what is on top
 * there, or else what is on the ground. It is the same map when the cell is
 * bare.
 */
export function rubbed(map: LevelMap, cell: Cell): LevelMap {
  const bared = painted(map, "top", cell, null) ?? map;
  return bared === map ? (painted(map, "ground", cell, null) ?? map) : bared;
}

/**
 * Where a picture is painted until the kid says: on top when the level has it
 * only there, and else on the ground.
 */
export function usualLayer(map: LevelMap, words: string): Layer {
  const character = knownAs(map, words);
  if (character === undefined) return "ground";
  const has = (rows: readonly string[]) =>
    rows.some((row) => row.includes(character));
  return has(map.top) && !has(map.ground) ? "top" : "ground";
}

const within = (value: number) =>
  Math.min(LEVEL_CELLS.max, Math.max(LEVEL_CELLS.min, Math.round(value)));

/**
 * The map with another size. The scenery past the new edges is gone, and the
 * hero's start and the images are moved inside them.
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
    ...(map.images
      ? {
          images: map.images.map((image) =>
            tidyImage({ columns: wide, rows: high }, image),
          ),
        }
      : {}),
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

/* ---- The game's own pictures on a level ---- */

/**
 * A spot on a level, counted as an image's middle is: 3 is the middle of
 * column 3, and 3.5 the edge between columns 3 and 4.
 */
export type Spot = { column: number; row: number };

/** A corner of an image: which way it is from the middle, before the turn. */
export type Corner = { across: -1 | 1; down: -1 | 1 };

export const CORNERS: readonly Corner[] = [
  { across: -1, down: -1 },
  { across: 1, down: -1 },
  { across: 1, down: 1 },
  { across: -1, down: 1 },
];

/** What dragging from a spot does to an image. */
export type Grip = { corner: Corner; does: "size" | "spin" };

const between = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** A step from a middle, turned clockwise about it as a drawing is. */
function turned(across: number, down: number, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [across * cos - down * sin, across * sin + down * cos] as const;
}

/**
 * The spot that a dot of the drawing is, where the grid was drawn as cellAt
 * has it. It may be outside the level.
 */
export const spotAt = (
  grid: { left: number; top: number; cell: number },
  x: number,
  y: number,
): Spot => ({
  column: (x - grid.left) / grid.cell + 0.5,
  row: (y - grid.top) / grid.cell + 0.5,
});

/**
 * Where a corner of an image is. `shape` is how high its picture is for its
 * width. `out` is how many cells past the corner, away from the middle.
 */
export function cornerOf(
  image: LevelImage,
  shape: number,
  { across, down }: Corner,
  out = 0,
): Spot {
  const [x, y] = turned(
    across * (image.width / 2 + out * Math.SQRT1_2),
    down * ((image.width * shape) / 2 + out * Math.SQRT1_2),
    image.turn,
  );
  return { column: image.column + x, row: image.row + y };
}

/** Whether a spot is on an image. */
export function isOver(image: LevelImage, shape: number, spot: Spot) {
  const [x, y] = turned(
    spot.column - image.column,
    spot.row - image.row,
    -image.turn,
  );
  return (
    Math.abs(x) <= image.width / 2 && Math.abs(y) <= (image.width * shape) / 2
  );
}

/** Which image a spot is on: the one on top. Undefined: none. */
export function imageAt(
  images: readonly LevelImage[],
  shapeOf: (file: string) => number,
  spot: Spot,
) {
  const at = images.findLastIndex((image) =>
    isOver(image, shapeOf(image.file), spot),
  );
  return at < 0 ? undefined : at;
}

/**
 * What a press on a spot takes hold of: a corner, to resize, or the mark
 * that is `out` cells past a corner, to spin. `reach` is how many cells from
 * either still counts.
 */
export function gripAt(
  image: LevelImage,
  shape: number,
  spot: Spot,
  reach: number,
  out: number,
): Grip | undefined {
  const nearest = (past: number) => {
    const all = CORNERS.map((corner) => {
      const at = cornerOf(image, shape, corner, past);
      return {
        corner,
        far: Math.hypot(at.column - spot.column, at.row - spot.row),
      };
    }).sort((one, other) => one.far - other.far);
    return all[0]!.far <= reach ? all[0]!.corner : undefined;
  };
  const corner = nearest(0);
  if (corner) return { corner, does: "size" };
  const mark = nearest(out);
  return mark ? { corner: mark, does: "spin" } : undefined;
}

/**
 * An image as a level can have it: its middle in the level, its width one
 * that is allowed, and its numbers as the file writes them.
 */
export function tidyImage(
  map: Pick<LevelMap, "columns" | "rows">,
  image: LevelImage,
): LevelImage {
  return {
    file: image.file,
    column: rounded(between(image.column, 0.5, map.columns + 0.5)),
    row: rounded(between(image.row, 0.5, map.rows + 0.5)),
    width: rounded(between(image.width, IMAGE_WIDTH.min, IMAGE_WIDTH.max)),
    turn: turnOf(image.turn),
  };
}

/**
 * An image with one corner dragged to a spot. The corner across from it
 * stays where it is, and the image keeps its shape.
 */
export function sizedFrom(
  image: LevelImage,
  shape: number,
  corner: Corner,
  spot: Spot,
): LevelImage {
  const stays = cornerOf(image, shape, {
    across: -corner.across as Corner["across"],
    down: -corner.down as Corner["down"],
  });
  const [x, y] = turned(
    spot.column - stays.column,
    spot.row - stays.row,
    -image.turn,
  );
  // How far the spot is along the line from one corner to the other.
  const width = rounded(
    between(
      (x * corner.across + y * corner.down * shape) / (1 + shape * shape),
      IMAGE_WIDTH.min,
      IMAGE_WIDTH.max,
    ),
  );
  const [across, down] = turned(
    (corner.across * width) / 2,
    (corner.down * width * shape) / 2,
    image.turn,
  );
  return {
    ...image,
    width,
    column: stays.column + across,
    row: stays.row + down,
  };
}

/**
 * An image turned about its middle, so that one corner points at a spot. It
 * is straight when it is within `snap` degrees of that.
 */
export function spunTo(
  image: LevelImage,
  shape: number,
  corner: Corner,
  spot: Spot,
  snap = 5,
): LevelImage {
  const was = Math.atan2(corner.down * shape, corner.across);
  const now = Math.atan2(spot.row - image.row, spot.column - image.column);
  // To a whole degree: a drag is no finer than that.
  const turn = turnOf(Math.round(((now - was) * 180) / Math.PI));
  const straight = Math.round(turn / 90) * 90;
  return {
    ...image,
    turn: Math.abs(turn - straight) <= snap ? turnOf(straight) : turn,
  };
}

/**
 * A picture as it is first put on a level: as big as the game's window draws
 * its own dots, and no bigger than the level. `own` is the picture's size in
 * its dots, and `tile` how many dots a cell of the window has.
 */
export function newImage(
  map: Pick<LevelMap, "columns" | "rows">,
  file: string,
  spot: Spot,
  own: { width: number; height: number } | undefined,
  tile: number,
): LevelImage {
  const shape = own ? own.height / own.width : 1;
  const width = own && tile > 0 ? own.width / tile : 1;
  return tidyImage(map, {
    file,
    ...spot,
    width: Math.min(width, map.columns, map.rows / shape),
    turn: 0,
  });
}

/**
 * An image's width after a press for more (1) or for less (-1): the next
 * quarter of a cell, or the next tenth for one that is under a cell.
 */
export function nextWidth(width: number, way: 1 | -1) {
  const step = (way > 0 ? width < 1 : width <= 1) ? 0.1 : 0.25;
  // (Counted in steps, so that 0.3 is no 0.30000000000000004.)
  const steps =
    way > 0
      ? Math.floor(width / step + 1e-6) + 1
      : Math.ceil(width / step - 1e-6) - 1;
  return rounded(between(steps * step, IMAGE_WIDTH.min, IMAGE_WIDTH.max));
}

function withImages(map: LevelMap, images: readonly LevelImage[]): LevelMap {
  const next = { ...map };
  delete next.images;
  return images.length ? { ...next, images: [...images] } : next;
}

/** The map with one more image, on top. Null: the level can have no more. */
export function withImage(map: LevelMap, image: LevelImage): LevelMap | null {
  const images = map.images ?? [];
  if (images.length >= LEVEL_IMAGES) return null;
  return withImages(map, [...images, tidyImage(map, image)]);
}

/** The map with an image changed. It is the same map when nothing changes. */
export function imageChanged(
  map: LevelMap,
  at: number,
  image: LevelImage,
): LevelMap {
  const was = map.images?.[at];
  if (!was) return map;
  const next = tidyImage(map, image);
  if (
    was.file === next.file &&
    was.column === next.column &&
    was.row === next.row &&
    was.width === next.width &&
    was.turn === next.turn
  )
    return map;
  return withImages(
    map,
    map.images!.map((each, index) => (index === at ? next : each)),
  );
}

/** The map with an image over all the others, or under them. */
export function imageOrdered(
  map: LevelMap,
  at: number,
  to: "front" | "back",
): LevelMap {
  const images = map.images ?? [];
  const image = images[at];
  if (!image || at === (to === "front" ? images.length - 1 : 0)) return map;
  const others = images.filter((_, index) => index !== at);
  return withImages(
    map,
    to === "front" ? [...others, image] : [image, ...others],
  );
}

/** The map without an image. */
export function withoutImage(map: LevelMap, at: number): LevelMap {
  const images = map.images ?? [];
  return at >= 0 && at < images.length
    ? withImages(
        map,
        images.filter((_, index) => index !== at),
      )
    : map;
}

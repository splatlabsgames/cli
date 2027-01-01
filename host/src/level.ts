/**
 * What a level looks like: its level.json, beside its level.splatscript. It
 * says which picture is in each cell, and where the hero starts. The things
 * of a level aren't in it: each says where it is in its own script.
 *
 *     {
 *       "level": 1,
 *       "key": { "g": "../../addons/grass.addon", "t": "tree.png" },
 *       "ground": ["gggg", "gggg", "gggg"],
 *       "on top": ["..t.", "....", "t..."],
 *       "hero": { "column": 2, "row": 3 },
 *       "images": [
 *         { "file": "../../images/cloud.png", "column": 3.5, "row": 2, "width": 2, "turn": 30 }
 *       ]
 *     }
 *
 * A row is a line of characters, one for each cell, and the top row is
 * first. "." is a cell with nothing in it. The key says which addon or
 * picture each character is, by its path from the level's folder
 * (picture-path.ts). Column 1 and row 1 are the top left cell.
 *
 * An image is a picture of the game's own, and no addon, put anywhere on the
 * level: over the ground and what is on top, and under the things. The list
 * is the order they are drawn in.
 */
import { SCRIPT_WINDOW_LIMITS } from "@splatlabsgames/splat-script";

/** The number in "level": which form of the file this is. */
export const LEVEL_VERSION = 1;
/** The character of a cell with nothing in it. */
export const EMPTY_CELL = ".";
/** How many cells a level can have across or down. */
export const LEVEL_CELLS = SCRIPT_WINDOW_LIMITS.cells;

export type Cell = { column: number; row: number };

/** How many images a level can have. */
export const LEVEL_IMAGES = 200;
/** How wide an image can be, in cells. */
export const IMAGE_WIDTH = { min: 0.1, max: LEVEL_CELLS.max };

/** A picture of the game's own, put on a level. */
export type LevelImage = {
  /** Its path from the level's folder, with its ending. */
  file: string;
  /**
   * Where its middle is: 3 is the middle of column 3, and 3.5 the edge
   * between columns 3 and 4.
   */
  column: number;
  row: number;
  /** How many cells wide it is. Its height follows the picture's shape. */
  width: number;
  /** How far it is turned, in degrees clockwise, from 0 to under 360. */
  turn: number;
};

/** A picture's path as an image has it: of a kind that is shown. */
export const isImageFile = (file: unknown): file is string =>
  typeof file === "string" &&
  /^(?:[^\\]*\/)?[^/\\.][^/\\]*\.(png|jpe?g|webp)$/i.test(file) &&
  file.length <= 200;

/** A number as a level's file has it: with two places after the point. */
export const rounded = (value: number) => Math.round(value * 100) / 100;

/** A turn from 0 to under 360, whatever it was. */
export const turnOf = (degrees: number) => {
  const turn = rounded(((degrees % 360) + 360) % 360);
  return turn === 360 ? 0 : turn;
};

export type LevelMap = {
  columns: number;
  rows: number;
  /** The addon or picture each character is, by its path from the level. */
  key: Record<string, string>;
  /** What is on the ground, a row of characters for each row of cells. */
  ground: string[];
  /** What is on top of that, under the things. */
  top: string[];
  /** Where the hero is when they enter. */
  hero?: Cell;
  /** The images on it, in the order they are drawn. Absent: none. */
  images?: LevelImage[];
};

export type LevelProblem = {
  severity: "error" | "warning";
  /** "level/rows": what kind of problem it is. */
  code: string;
  message: string;
};

const FIELDS = ["level", "key", "ground", "on top", "hero", "images"];
const IMAGE_LIKE = '{ "file": "tree.png", "column": 3, "row": 2, "width": 2 }';
const LAYERS = ["ground", "on top"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** A row with nothing in it. */
const bare = (columns: number) => EMPTY_CELL.repeat(columns);

/** A level of this size with nothing in it. */
export const emptyLevel = (columns: number, rows: number): LevelMap => ({
  columns,
  rows,
  key: {},
  ground: Array.from({ length: rows }, () => bare(columns)),
  top: Array.from({ length: rows }, () => bare(columns)),
});

/**
 * Reads a level.json. With an error there is no level: a game can't show
 * part of one.
 */
export function readLevel(text: string): {
  level?: LevelMap;
  problems: LevelProblem[];
} {
  const problems: LevelProblem[] = [];
  const wrong = (code: string, message: string) =>
    problems.push({ severity: "error", code: `level/${code}`, message });
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    read = undefined;
  }
  if (!isRecord(read)) {
    wrong(
      "not-json",
      'It isn\'t written as JSON. It starts with { "level": 1 and ends with }.',
    );
    return { problems };
  }
  if (read.level !== LEVEL_VERSION)
    wrong("version", `It needs "level": ${LEVEL_VERSION} in it.`);
  for (const field of Object.keys(read))
    if (!FIELDS.includes(field))
      problems.push({
        severity: "warning",
        code: "level/unknown",
        message: `"${field}" means nothing in a level. It has ${FIELDS.map((each) => `"${each}"`).join(", ")}.`,
      });

  const key: Record<string, string> = {};
  if (read.key !== undefined && !isRecord(read.key))
    wrong(
      "key",
      '"key" says which picture each character is, like { "g": "grass.png" }.',
    );
  for (const [character, name] of Object.entries(
    isRecord(read.key) ? read.key : {},
  )) {
    if (
      Array.from(character).length !== 1 ||
      character === EMPTY_CELL ||
      /\s/.test(character)
    )
      wrong(
        "key-character",
        `"${character}" in "key" can't be a cell. A cell is one character, and not a space or "${EMPTY_CELL}".`,
      );
    else if (typeof name !== "string" || !name.trim())
      wrong(
        "key-name",
        `"${character}" in "key" needs the path of a picture or an addon, like "grass.png".`,
      );
    else key[character] = name.trim();
  }

  const layers: Partial<Record<(typeof LAYERS)[number], string[][]>> = {};
  for (const layer of LAYERS) {
    const rows = read[layer];
    if (rows === undefined) continue;
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.some((row) => typeof row !== "string")
    )
      wrong(
        "rows",
        `"${layer}" is a list of rows, each a line of characters in quotes.`,
      );
    else layers[layer] = rows.map((row: string) => Array.from(row));
  }
  const all = LAYERS.flatMap((layer) => layers[layer] ?? []);
  const rows = Math.max(
    0,
    ...LAYERS.map((layer) => layers[layer]?.length ?? 0),
  );
  const columns = all[0]?.length ?? 0;
  if (!problems.some(({ code }) => code === "level/rows")) {
    if (!all.length)
      wrong("rows", 'It needs "ground" or "on top": the rows of the level.');
    else if (all.some((row) => row.length !== columns))
      wrong("uneven", "Its rows aren't all as long as each other.");
    else if (
      LAYERS.some((layer) => layers[layer] && layers[layer].length !== rows)
    )
      wrong("uneven", '"ground" and "on top" need as many rows as each other.');
    else if (
      columns < LEVEL_CELLS.min ||
      columns > LEVEL_CELLS.max ||
      rows > LEVEL_CELLS.max
    )
      wrong(
        "size",
        `A level has from ${LEVEL_CELLS.min} to ${LEVEL_CELLS.max} cells across and down.`,
      );
  }
  // A character that the key has wrong is told of there, and a key that is
  // wrong as a whole says nothing of any.
  const written = isRecord(read.key) ? read.key : undefined;
  const unknown = new Set(
    all
      .flat()
      .filter(
        (cell) => cell !== EMPTY_CELL && !Object.hasOwn(written ?? {}, cell),
      ),
  );
  for (const cell of written ? unknown : [])
    wrong(
      "no-key",
      `"${cell}" is in a row, and "key" doesn't say which picture it is.`,
    );

  let hero: Cell | undefined;
  if (read.hero !== undefined) {
    const { column, row } = isRecord(read.hero) ? read.hero : {};
    if (!isWhole(column) || !isWhole(row))
      wrong(
        "hero",
        '"hero" says where the hero starts, like { "column": 2, "row": 3 }.',
      );
    else if (column < 1 || row < 1 || column > columns || row > rows)
      wrong(
        "hero-outside",
        `The hero starts at column ${column}, row ${row}, which is outside the level.`,
      );
    else hero = { column, row };
  }

  const images: LevelImage[] = [];
  if (read.images !== undefined && !Array.isArray(read.images))
    wrong("images", `"images" is a list of pictures, like [${IMAGE_LIKE}].`);
  else if (Array.isArray(read.images) && read.images.length > LEVEL_IMAGES)
    wrong("images", `A level can have ${LEVEL_IMAGES} images.`);
  else
    for (const [at, each] of (Array.isArray(read.images)
      ? read.images
      : []
    ).entries()) {
      const { file, column, row, width, turn = 0 } = isRecord(each) ? each : {};
      if (
        !isImageFile(file) ||
        !isNumber(column) ||
        !isNumber(row) ||
        !isNumber(width) ||
        !isNumber(turn) ||
        width < IMAGE_WIDTH.min ||
        width > IMAGE_WIDTH.max
      ) {
        wrong(
          "image",
          `Image ${at + 1} in "images" isn't written right. One is like ${IMAGE_LIKE}: the path of a PNG, JPEG or WebP picture, where its middle is, and how many cells wide it is.`,
        );
        continue;
      }
      // Only told of: the level is as good without what can't be seen.
      if (
        columns &&
        (column < 0.5 ||
          row < 0.5 ||
          column > columns + 0.5 ||
          row > rows + 0.5)
      )
        problems.push({
          severity: "warning",
          code: "level/image-outside",
          message: `The image "${file}" is at column ${rounded(column)}, row ${rounded(row)}, which is outside the level. So it won't be seen.`,
        });
      images.push({
        file,
        column: rounded(column),
        row: rounded(row),
        width: rounded(width),
        turn: turnOf(turn),
      });
    }
  if (problems.some(({ severity }) => severity === "error"))
    return { problems };
  const rowsOf = (layer: (typeof LAYERS)[number]) =>
    layers[layer]?.map((row) => row.join("")) ??
    Array.from({ length: rows }, () => bare(columns));
  return {
    level: {
      columns,
      rows,
      key,
      ground: rowsOf("ground"),
      top: rowsOf("on top"),
      ...(hero ? { hero } : {}),
      ...(images.length ? { images } : {}),
    },
    problems,
  };
}

/**
 * A level as its file has it, written the same way each time: a row on a
 * line, so a level can be read in the file too.
 */
export function levelText({
  key,
  ground,
  top,
  hero,
  images = [],
}: LevelMap): string {
  const list = (rows: readonly string[]) =>
    `[\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]`;
  const used = Object.entries(key).sort(([one], [other]) =>
    one < other ? -1 : 1,
  );
  return [
    "{",
    `  "level": ${LEVEL_VERSION},`,
    `  "key": {${used.length ? ` ${used.map(([cell, name]) => `${JSON.stringify(cell)}: ${JSON.stringify(name)}`).join(", ")} ` : ""}},`,
    `  "ground": ${list(ground)},`,
    `  "on top": ${list(top)}${hero || images.length ? "," : ""}`,
    ...(hero
      ? [
          `  "hero": { "column": ${hero.column}, "row": ${hero.row} }${images.length ? "," : ""}`,
        ]
      : []),
    ...(images.length
      ? [
          `  "images": [\n${images
            .map(
              ({ file, column, row, width, turn }) =>
                `    { "file": ${JSON.stringify(file)}, "column": ${rounded(column)}, "row": ${rounded(row)}, "width": ${rounded(width)}${turnOf(turn) ? `, "turn": ${turnOf(turn)}` : ""} }`,
            )
            .join(",\n")}\n  ]`,
        ]
      : []),
    "}",
    "",
  ].join("\n");
}

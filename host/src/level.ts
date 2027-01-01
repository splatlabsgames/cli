/**
 * What a level looks like: its level.json, beside its level.splatscript. It
 * says which picture is in each cell, and where the hero starts. The things
 * of a level aren't in it: each says where it is in its own script.
 *
 *     {
 *       "level": 1,
 *       "key": { "g": "grass", "t": "tree" },
 *       "ground": ["gggg", "gggg", "gggg"],
 *       "on top": ["..t.", "....", "t..."],
 *       "hero": { "column": 2, "row": 3 }
 *     }
 *
 * A row is a line of characters, one for each cell, and the top row is
 * first. "." is a cell with nothing in it. A name in the key is an addon of
 * the game's. Column 1 and row 1 are the top left cell.
 */
import { SCRIPT_WINDOW_LIMITS } from "@splatlabsgames/splat-script";

/** The number in "level": which form of the file this is. */
export const LEVEL_VERSION = 1;
/** The character of a cell with nothing in it. */
export const EMPTY_CELL = ".";
/** How many cells a level can have across or down. */
export const LEVEL_CELLS = SCRIPT_WINDOW_LIMITS.cells;

export type Cell = { column: number; row: number };

export type LevelMap = {
  columns: number;
  rows: number;
  /** The addon each character is, by its name. */
  key: Record<string, string>;
  /** What is on the ground, a row of characters for each row of cells. */
  ground: string[];
  /** What is on top of that, under the things. */
  top: string[];
  /** Where the hero is when they enter. */
  hero?: Cell;
};

export type LevelProblem = {
  severity: "error" | "warning";
  /** "level/rows": what kind of problem it is. */
  code: string;
  message: string;
};

const FIELDS = ["level", "key", "ground", "on top", "hero"];
const LAYERS = ["ground", "on top"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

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
      '"key" says which addon each character is, like { "g": "grass" }.',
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
        `"${character}" in "key" needs the name of an addon, like "grass".`,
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
      `"${cell}" is in a row, and "key" doesn't say which addon it is.`,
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
    },
    problems,
  };
}

/**
 * A level as its file has it, written the same way each time: a row on a
 * line, so a level can be read in the file too.
 */
export function levelText({ key, ground, top, hero }: LevelMap): string {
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
    `  "on top": ${list(top)}${hero ? "," : ""}`,
    ...(hero
      ? [`  "hero": { "column": ${hero.column}, "row": ${hero.row} }`]
      : []),
    "}",
    "",
  ].join("\n");
}

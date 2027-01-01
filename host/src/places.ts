/**
 * Where the things of a level are when the hero enters it. Each says so in its
 * own script. One that doesn't is in the first empty cell: so a script that is
 * put in a level's folder is on its map, with nothing written in it. The game
 * and Studio's map both ask here, and so they show the same.
 */
import { EMPTY_CELL, type Cell, type LevelMap } from "./level";

/** What a script, or its family's, writes out of where a thing is. */
export type Said = {
  column?: number;
  row?: number;
  /** It has a column or a row that can't be told before the game starts. */
  isFixed?: boolean;
};

/** Where a thing is by its script, and by its family's for what that leaves. */
export function saidOf(own: Said, family: Said = {}): Said {
  const column = own.column ?? family.column;
  const row = own.row ?? family.row;
  const isWhole = own.column !== undefined && own.row !== undefined;
  return {
    ...(column === undefined ? {} : { column }),
    ...(row === undefined ? {} : { row }),
    isFixed: own.isFixed === true || (!isWhole && family.isFixed === true),
  };
}

/**
 * The cell of each thing, in the order they are given. Undefined: only the
 * game can work it out.
 *
 * An empty cell has nobody in it, isn't where the hero starts, and has nothing
 * on top of the ground. They are counted from the top left, a row at a time.
 * With no such cell left, a thing is on the scenery, and in a level that is
 * full it is in the first cell with another: it is always somewhere. One that
 * says only its column, or only its row, is in the first empty cell of that.
 */
export function cellsOf(
  map: Pick<LevelMap, "columns" | "rows" | "top" | "hero">,
  things: readonly Said[],
): (Cell | undefined)[] {
  const keyOf = ({ column, row }: Cell) => `${column} ${row}`;
  const taken = new Set(map.hero ? [keyOf(map.hero)] : []);
  const cells = things.map(({ column, row, isFixed }) => {
    if (isFixed || column === undefined || row === undefined) return undefined;
    taken.add(keyOf({ column, row }));
    return { column, row };
  });
  const all = Array.from({ length: map.rows }, (_, row) =>
    Array.from({ length: map.columns }, (_, column) => ({
      column: column + 1,
      row: row + 1,
    })),
  ).flat();
  const top = map.top.map((row) => Array.from(row));
  const isBare = ({ column, row }: Cell) =>
    (top[row - 1]?.[column - 1] ?? EMPTY_CELL) === EMPTY_CELL;
  return things.map((said, at) => {
    if (said.isFixed || cells[at]) return cells[at];
    const fits = all.filter(
      ({ column, row }) =>
        (said.column ?? column) === column && (said.row ?? row) === row,
    );
    const free = fits.filter((cell) => !taken.has(keyOf(cell)));
    // (With a column past the level's edge, none fits.)
    const cell = free.find(isBare) ??
      free[0] ??
      fits[0] ?? { column: said.column ?? 1, row: said.row ?? 1 };
    taken.add(keyOf(cell));
    return cell;
  });
}

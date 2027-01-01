/**
 * Which things of a level can't be seen on its map, and why, in words for the
 * kid. Every other one is in a cell (packages/game-core/src/places.ts). There is nothing of
 * a page in here.
 */
import type { Cell, LevelMap } from "../../packages/game-core/src/level";
import type { Place } from "./placed";

/** "ant", "ant and bee", "ant, bee and cat". */
const listed = (names: readonly string[]) =>
  [names.slice(0, -1).join(", "), ...names.slice(-1)]
    .filter(Boolean)
    .join(" and ");

/** Undefined: all of them are on it. */
export function notOnMap(
  things: readonly { name: string; place: Place; cell: Cell | undefined }[],
  { columns, rows }: Pick<LevelMap, "columns" | "rows">,
): string | undefined {
  const nowhere = things.filter(({ cell }) => !cell);
  const wrong = nowhere.filter(({ place }) => place.isWrong);
  const workedOut = nowhere.filter(({ place }) => !place.isWrong);
  const said = [
    ...wrong.map(
      ({ name }) =>
        `${name} isn't on the map, as its script has a column or a row that won't do.`,
    ),
    ...(workedOut.length
      ? [
          `${listed(workedOut.map(({ name }) => name))} ${workedOut.length === 1 ? "isn't on the map, as its script works" : "aren't on the map, as their scripts work"} out where ${workedOut.length === 1 ? "it is" : "they are"}.`,
        ]
      : []),
    ...things.flatMap(({ name, cell }) =>
      cell && (cell.column > columns || cell.row > rows)
        ? [
            `${name} is at column ${cell.column}, row ${cell.row}, which is outside the level.`,
          ]
        : [],
    ),
  ];
  return said.length ? said.join(" ") : undefined;
}

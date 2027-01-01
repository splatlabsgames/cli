/**
 * What a thing's script says of how it looks and where it is, at its top:
 * `my picture`, `my column`, `my row` and `my direction`. They are read and
 * rewritten as the window's settings are (settings.ts).
 */
import {
  scriptWindowPictures,
  scriptWindowPlaced,
} from "@splatlabsgames/splat-script";

import { familyNamed, languageFor } from "../../packages/game-core/src/reading";
import { ownerOf } from "../../packages/game-core/src/vocabulary";
import { settingsOf } from "./settings";

export type PlacedValues = {
  picture: string;
  column: number;
  row: number;
  direction: string;
};

const splat = languageFor([], true);

const settingsFor = (kind: "thing" | "hero") => {
  const owner = ownerOf(kind);
  return settingsOf<PlacedValues>(splat, owner, (source) =>
    scriptWindowPlaced(splat.parse(source, { owner })),
  );
};

export const THING_PLACED = settingsFor("thing");
export const HERO_PLACED = settingsFor("hero");

/** Every picture that a script sets, at its top and in its rules. */
export const picturesIn = (text: string, kind: "thing" | "hero") =>
  scriptWindowPictures(splat.parse(text, { owner: ownerOf(kind) }));

/** Where a thing is, as far as its script writes it out. */
export type Place = Partial<PlacedValues> & {
  /** The script works out its picture, so no file can be told from it. */
  isPictureWorkedOut?: true;
  /**
   * The script works out its column or its row, or has one that won't do:
   * the map can't move it.
   */
  isFixed: boolean;
  /** One of those two is written out, and won't do. */
  isWrong?: true;
};

export function placeOf(text: string, settings = THING_PLACED): Place {
  const at = settings.read(text);
  const place: Place = {
    isFixed: (["column", "row"] as const).some(
      (key) => at[key] !== undefined && at[key].is !== "written",
    ),
  };
  if (at.column?.is === "wrong" || at.row?.is === "wrong") place.isWrong = true;
  if (at.picture?.is === "written") place.picture = at.picture.value;
  else if (at.picture) place.isPictureWorkedOut = true;
  if (at.column?.is === "written") place.column = at.column.value;
  if (at.row?.is === "written") place.row = at.row.value;
  if (at.direction?.is === "written") place.direction = at.direction.value;
  return place;
}

/** The family that a thing's script says it is in, as the script has it. */
export const familyOf = (text: string) => familyNamed(splat, text);

/**
 * A thing's script with the thing in another cell. Null: its place can't be
 * written there, and the script stays as it is.
 */
export function movedTo(text: string, column: number, row: number) {
  const next = THING_PLACED.write(text, "column", column);
  return next === null ? null : THING_PLACED.write(next, "row", row);
}

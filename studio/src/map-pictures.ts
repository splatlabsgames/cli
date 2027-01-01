/**
 * The pictures of the hero and the things on a level's map: which file each
 * one shows, why it shows none, and what its script says to show another. The
 * file is found as `splat` finds it (packages/game-core/src/picture-path.ts). There is
 * nothing of a page in here.
 */
import { SCRIPT_WINDOW_PICTURE_LETTERS } from "@splatlabsgames/splat-script";

import {
  folderOf,
  nameOf,
  ownPicture,
  pathFrom,
  pictureFile,
  type GameFiles,
} from "../../packages/game-core/src/picture-path";
import { ENDING } from "./game-tree";
import type { Place } from "./placed";

/** A script that says how something looks: its file, and what it says. */
export type MapLooks = { path: string; place: Place };

export type ItsPicture = {
  /**
   * Who says which it is: the script, or its family's. Else it is the file
   * beside the script that has the script's name.
   */
  from: "script" | "family" | "beside";
  file?: string;
  /** Why what the script says is no file, in words for the kid. */
  why?: string;
  direction?: string;
};

/** Whether a script says which picture, in one way or another. */
export const saysPicture = ({ place }: Pick<MapLooks, "place">) =>
  place.picture !== undefined || place.isPictureWorkedOut === true;

/** The picture that the hero or a thing has before the game starts. */
export function itsPicture(
  its: MapLooks,
  family: MapLooks | undefined,
  files: GameFiles,
): ItsPicture {
  const direction = its.place.direction ?? family?.place.direction;
  const way = direction === undefined ? {} : { direction };
  const says = [its, family].find((each) => each && saysPicture(each));
  if (!says) {
    const file = ownPicture(its.path.slice(0, -ENDING.length), files);
    return { from: "beside", ...way, ...(file === undefined ? {} : { file }) };
  }
  const from = says === its ? "script" : "family";
  if (says.place.picture === undefined)
    return {
      from,
      ...way,
      why: "Its script works its picture out, so the map can't show it.",
    };
  const file = pictureFile(says.place.picture, folderOf(says.path), files);
  return typeof file === "string"
    ? { from, ...way, file }
    : { from, ...way, why: file.message };
}

/**
 * What the hero or a thing shows once its script has no `my picture`: its
 * family's picture, or else the one beside its script.
 */
export function unsaidPicture(
  { path }: MapLooks,
  family: MapLooks | undefined,
  files: GameFiles,
) {
  return itsPicture({ path, place: { isFixed: false } }, family, files);
}

/** How to mend something that shows as a "?", as nothing says its picture. */
export const noPicture = (name: string, script: string) =>
  `${name} has no picture. Pick one, or put ${nameOf(script).slice(0, -ENDING.length)}.png beside its script.`;

/** What a script says to have a file for its picture, or why it can't. */
export function pictureWords(
  script: string,
  file: string,
  files: GameFiles,
  family?: MapLooks,
): { words: string } | { why: string } {
  let words = pathFrom(folderOf(script), file);
  // The same words in the family's script start from another folder, and a
  // game is only told the words. So these are made to differ.
  if (
    family?.place.picture === words &&
    pictureFile(words, folderOf(family.path), files) !== file
  )
    words = `./${words}`;
  if (words.length > SCRIPT_WINDOW_PICTURE_LETTERS)
    return {
      why: `The way to ${nameOf(file)} is too long for a script: "${words}". It can have ${SCRIPT_WINDOW_PICTURE_LETTERS} letters. Move the file nearer to the script.`,
    };
  if (/["\\{}]/.test(words))
    return {
      why: `"${words}" has a letter that a script can't have in a picture's name. Name the file, or its folder, something else.`,
    };
  return { words };
}

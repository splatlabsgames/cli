/**
 * Which file a picture's words are: `my picture = "gnome.png"` in a script,
 * and a path in a level.json. The words are a path that starts from the
 * folder they are written in. A name alone is a file in that same folder,
 * and the game is never searched for one.
 *
 * In a script a plain "@" is written "\@", and the words that are read from
 * it have a mark there until they are shown.
 *
 * Splat Studio uses this too, so its map shows what the game will. There is
 * nothing in here but names: whoever lists the game's files gives them.
 */

import { scriptWords } from "@splatlabsgames/splat-script";

/**
 * What a picture's file ends with. A name alone can leave it out, and then
 * they are tried in this order.
 */
export const PICTURE_ENDINGS = [
  ".addon",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
] as const;

/** Whether a file is an addon, by its name. */
export const isAddonFile = (path: string) => /\.addon$/i.test(path);
/** Whether a file is a picture that a window can show, by its name. */
export const isPlainPicture = (path: string) =>
  /\.(png|jpe?g|webp)$/i.test(path);

const hasEnding = (path: string) => isAddonFile(path) || isPlainPicture(path);

/** The folder a file is in, by its path: "" for the game's own. */
export const folderOf = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

/** A file's own name, without its folder. */
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Gives the path that a file of the game has, however its capitals are. */
export type GameFiles = (path: string) => string | undefined;

/**
 * The files of a game to look in. Capitals don't count, so that a game is the
 * same on every system. Where two files differ in nothing else, the one that
 * is written just so is found.
 */
export function gameFiles(paths: Iterable<string>): GameFiles {
  const all = [...paths].sort();
  const exact = new Set(all);
  const any = new Map<string, string>();
  for (const path of all)
    if (!any.has(path.toLowerCase())) any.set(path.toLowerCase(), path);
  return (path) => (exact.has(path) ? path : any.get(path.toLowerCase()));
}

const inside = (folder: string, name: string) =>
  folder ? `${folder}/${name}` : name;

/** A file in a folder, by its name without an ending. */
function withEnding(path: string, files: GameFiles) {
  for (const ending of PICTURE_ENDINGS) {
    const file = files(path + ending);
    if (file !== undefined) return file;
  }
  return undefined;
}

/** The path from one of a game's folders to a file, as a script writes it. */
export function pathFrom(folder: string, file: string): string {
  const from = folder ? folder.split("/") : [];
  const to = file.split("/");
  let shared = 0;
  while (
    shared < from.length &&
    shared < to.length - 1 &&
    from[shared] === to[shared]
  )
    shared += 1;
  return [...from.slice(shared).map(() => ".."), ...to.slice(shared)].join("/");
}

/** Why some words are no file: the problem's code, and a sentence. */
export type NoFile = { code: string; message: string };

/**
 * The file that a picture's words are, where they are written in a file of
 * `folder`: or why they are none.
 */
export function pictureFile(
  written: string,
  folder: string,
  files: GameFiles,
): string | NoFile {
  const words = scriptWords(written);
  const parts = folder ? folder.split("/") : [];
  for (const part of words.split("/")) {
    if (part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined)
      return {
        code: "picture/outside-game",
        message: `"${words}" leads out of the game's folder. A game's pictures are in its own folder.`,
      };
  }
  const path = parts.join("/");
  const isAlone = !words.includes("/");
  const file =
    (hasEnding(path) ? files(path) : undefined) ??
    (isAlone && !hasEnding(path) ? withEnding(path, files) : undefined);
  if (file !== undefined) return file;
  const code = "picture/not-found";
  if (!isAlone) {
    const meant = hasEnding(path) ? undefined : withEnding(path, files);
    return {
      code,
      message: meant
        ? `"${words}" needs the file's ending too: "${words + meant.slice(path.length)}".`
        : `There is no picture at "${words}": the game has no file ${path}.`,
    };
  }
  const where = folder ? `in ${folder}` : "in the game's folder";
  const other = pathFrom(
    folder,
    `images/${hasEnding(words) ? words : `${words}.png`}`,
  );
  return {
    code,
    message: `There is no picture called "${words}" ${where}${
      hasEnding(words)
        ? ""
        : `, as ${PICTURE_ENDINGS.map((ending) => words + ending)
            .join(", ")
            .replace(/, ([^,]*)$/, " or $1")}`
    }. For one in another folder, write the way to it, like "${other}".`,
  };
}

/**
 * The picture that a script has when it doesn't say: the file beside it that
 * has its name. `script` is the script's path, without its ending.
 */
export const ownPicture = (script: string, files: GameFiles) =>
  withEnding(inside(folderOf(script), nameOf(script)), files);

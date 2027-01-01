/**
 * What a game's scripts and maps have to say once a file, a script or a
 * folder has another name, so that everything looks as it did. Only the paths
 * that would lead to another file, or to none, are written anew. There is
 * nothing of a page in here.
 */
import {
  commentStart,
  SCRIPT_WINDOW_PICTURE_LETTERS,
  scriptIdKey,
  scriptQuotedParts,
  scriptWords,
} from "@splatlabsgames/splat-script";

import { addonLook } from "../../packages/game-core/src/drawn";
import type { Plan } from "../../packages/game-core/src/folder";
import { levelText, readLevel } from "../../packages/game-core/src/level";
import {
  folderOf,
  gameFiles,
  isAddonFile,
  nameOf,
  ownPicture,
  pathFrom,
  pictureFile,
  type GameFiles,
} from "../../packages/game-core/src/picture-path";
import type { Entry } from "./backend";
import {
  addonsIn,
  ENDING,
  imagesIn,
  levelsOf,
  MAP,
  planOf,
  windowPath,
} from "./game-tree";
import { pictureWords, saysPicture } from "./map-pictures";
import {
  familyOf,
  HERO_PLACED,
  picturesIn,
  placeOf,
  THING_PLACED,
} from "./placed";
import { WINDOW_SETTINGS } from "./window-settings";
import { renamedPath } from "./workspace";

type Looked = { path: string; kind: "hero" | "thing" };

/** The scripts that say what the hero and the things look like. */
const looked = (plan: Plan): Looked[] => [
  ...(plan.hero.file === undefined
    ? []
    : [{ path: plan.hero.file + ENDING, kind: "hero" as const }]),
  ...plan.levels.flatMap(({ things }) =>
    things.map(({ file }) => ({
      path: file! + ENDING,
      kind: "thing" as const,
    })),
  ),
];
const familiesIn = (plan: Plan) =>
  plan.families.map(({ id, file }) => ({
    id: scriptIdKey(id),
    path: file + ENDING,
  }));
const mapsIn = (plan: Plan, entries: readonly Entry[]) =>
  levelsOf(plan, entries).map(({ folder }) => `${folder}/${MAP}`);

const filesOf = (entries: readonly Entry[]) =>
  gameFiles([...addonsIn(entries), ...imagesIn(entries)]);
const beside = ({ path }: Looked, files: GameFiles) =>
  ownPicture(path.slice(0, -ENDING.length), files);

/**
 * The files whose words are needed to rename something: all that can name a
 * picture, or none when no picture's path can change by it. A level's map may
 * not be there.
 */
export function namingPictures(
  entries: readonly Entry[],
  from: string,
): string[] {
  const plan = planOf(entries);
  const window = windowPath(plan);
  // Without a window no script has a picture.
  if (window === undefined) return [];
  const scripts = looked(plan);
  const all = [
    ...scripts.map(({ path }) => path),
    ...familiesIn(plan).map(({ path }) => path),
    ...mapsIn(plan, entries),
  ];
  const isMoved = (path: string) => renamedPath(path, from, "?") !== path;
  const pictures = [...addonsIn(entries), ...imagesIn(entries)];
  if (![...all, ...pictures].some(isMoved)) return [];
  const files = filesOf(entries);
  const own = scripts.flatMap((each) => {
    const file = beside(each, files);
    const isNeeded =
      file !== undefined &&
      isAddonFile(file) &&
      (isMoved(file) || isMoved(each.path));
    return isNeeded ? [file] : [];
  });
  return [...new Set([window, ...all, ...own])];
}

const BEFORE = /\bmy\s+picture\s*(?:==?|!=)\s*$/i;
const AFTER = /^\s*(?:==|!=)\s*my\s+picture\b/i;

/**
 * A script with other words for its pictures, where it sets `my picture` and
 * where it compares it with one. Nothing else in it moves.
 */
export function withPictures(
  text: string,
  words: ReadonlyMap<string, string>,
): string {
  const inLine = (line: string) => {
    const note = commentStart(line);
    const end = note < 0 ? line.length : note;
    const parts = scriptQuotedParts(line.slice(0, end));
    const next = parts.map((part, at) => {
      const isPicture =
        part.quoted &&
        (BEFORE.test(parts[at - 1]?.text ?? "") ||
          AFTER.test(parts[at + 1]?.text ?? ""));
      const mark = part.text.startsWith('"""') ? '"""' : '"';
      if (!isPicture || part.text.length < mark.length * 2) return part.text;
      const own = part.text.slice(mark.length, -mark.length).trim();
      const to = words.get(own.replaceAll("\\@", "@"));
      return to === undefined
        ? part.text
        : mark + to.replaceAll("@", "\\@") + mark;
    });
    return next.join("") + line.slice(end);
  };
  // (Every other one is what ends a line.)
  return text
    .split(/(\r?\n)/)
    .map((part, at) => (at % 2 ? part : inLine(part)))
    .join("");
}

export type Kept = {
  /** The files to change, by their new paths. */
  changes: { path: string; text: string }[];
  /** What couldn't be written, in words for the kid. */
  wrong: string[];
};

/**
 * What to change when something is renamed. `texts` are the words of the files
 * that `namingPictures` gives, by their old paths, for those that can be read.
 */
export function keepLooks(
  entries: readonly Entry[],
  from: string,
  to: string,
  texts: ReadonlyMap<string, string>,
): Kept {
  const changes: Kept["changes"] = [];
  const wrong: string[] = [];
  const now = (path: string) => renamedPath(path, from, to);
  const plan = planOf(entries);
  const later = entries.map((each) => ({ ...each, path: now(each.path) }));
  const files = filesOf(entries);
  const laterFiles = filesOf(later);
  const change = (path: string, text: string) => {
    if (text !== texts.get(path)) changes.push({ path: now(path), text });
  };
  /** The file that some words led to, by its new path. */
  const meant = (words: string, folder: string) => {
    const file = pictureFile(words, folder, files);
    return typeof file === "string" ? now(file) : undefined;
  };
  const leadTo = (words: string, path: string) =>
    pictureFile(words, folderOf(now(path)), laterFiles);

  type Words = Map<string, string>;
  /** A path for a script, apart from its family's for other files. */
  const wordsFor = (path: string, file: string, theirs?: Words) => {
    if (laterFiles(file) === undefined)
      return { why: `${nameOf(file)} isn't a picture that a game can show.` };
    const said = pictureWords(now(path), file, laterFiles);
    if ("why" in said || (theirs?.get(said.words) ?? file) === file)
      return said;
    const words = `./${said.words}`;
    return words.length > SCRIPT_WINDOW_PICTURE_LETTERS
      ? { why: `The way to ${nameOf(file)} is too long for a script.` }
      : { words };
  };
  const stays = (path: string, words: string, why: string) =>
    wrong.push(`${now(path)} still has the picture "${words}". ${why}`);
  /** The script with its paths made right, and the file of each of them. */
  const rewritten = (
    path: string,
    text: string,
    kind: Looked["kind"],
    theirs?: Words,
  ) => {
    const leads: Words = new Map();
    const anew: Words = new Map();
    const all = picturesIn(text, kind).map((words) => scriptWords(words));
    for (const words of all) {
      const file = meant(words, folderOf(path));
      if (file === undefined) continue;
      const isSame =
        leadTo(words, path) === file && (theirs?.get(words) ?? file) === file;
      const said = isSame ? { words } : wordsFor(path, file, theirs);
      if ("why" in said) stays(path, words, said.why);
      else {
        leads.set(said.words, file);
        if (!isSame) anew.set(words, said.words);
      }
    }
    if (!anew.size) return { text, leads };
    const next = withPictures(text, anew);
    // Only what reads back as it was meant is taken.
    const want = new Set(all.map((words) => anew.get(words) ?? words));
    const got = new Set(
      picturesIn(next, kind).map((words) => scriptWords(words)),
    );
    if (want.size === got.size && [...want].every((each) => got.has(each)))
      return { text: next, leads };
    for (const words of anew.keys())
      stays(path, words, "It is written in a way that can't be changed here.");
    return { text, leads };
  };

  // The families first: a thing has the words of its family's pictures too.
  const families = new Map<string, { leads: Words; says: boolean }>();
  for (const { id, path } of familiesIn(plan)) {
    const text = texts.get(path);
    if (text === undefined) continue;
    const next = rewritten(path, text, "thing");
    families.set(id, {
      leads: next.leads,
      says: saysPicture({ place: placeOf(text) }),
    });
    change(path, next.text);
  }

  for (const each of looked(plan)) {
    const { path, kind } = each;
    const text = texts.get(path);
    if (text === undefined) continue;
    const settings = kind === "hero" ? HERO_PLACED : THING_PLACED;
    const named = kind === "hero" ? undefined : familyOf(text);
    const family =
      named === undefined ? undefined : families.get(scriptIdKey(named));
    const next = rewritten(path, text, kind, family?.leads);
    const own = beside(each, files);
    // It showed the file with its name, and now that may be another, or none.
    if (
      own !== undefined &&
      !saysPicture({ place: placeOf(text, settings) }) &&
      !family?.says &&
      beside({ path: now(path), kind }, laterFiles) !== now(own) &&
      canDraw(own, texts)
    ) {
      const said = wordsFor(path, now(own), family?.leads);
      const words = "words" in said ? said.words : undefined;
      const line =
        words === undefined
          ? null
          : settings.write(next.text, "picture", words);
      if (line !== null) next.text = line;
      else
        wrong.push(
          `${now(path)} has no picture any more. ${"why" in said ? said.why : "Its script can't be changed here."}`,
        );
    }
    change(path, next.text);
  }

  for (const path of mapsIn(plan, entries)) {
    const { level } = readLevel(texts.get(path) ?? "");
    if (!level) continue;
    let isChanged = false;
    const right = (words: string) => {
      const file = meant(words, folderOf(path));
      if (file === undefined || leadTo(words, path) === file) return words;
      if (laterFiles(file) === undefined) {
        stays(
          path,
          words,
          `${nameOf(file)} isn't a picture that a game can show.`,
        );
        return words;
      }
      isChanged = true;
      return pathFrom(folderOf(now(path)), file);
    };
    const key = Object.fromEntries(
      Object.entries(level.key).map(([cell, words]) => [cell, right(words)]),
    );
    const images = level.images?.map((each) => ({
      ...each,
      file: right(each.file),
    }));
    if (isChanged)
      change(path, levelText({ ...level, key, ...(images ? { images } : {}) }));
  }

  const window = windowPath(plan);
  const text = window === undefined ? undefined : texts.get(window);
  const icon = text === undefined ? undefined : WINDOW_SETTINGS.read(text).icon;
  if (icon?.is === "written") {
    const file = files(icon.value);
    const at = file === undefined ? undefined : now(file);
    if (at !== undefined && laterFiles(icon.value) !== at) {
      const next = WINDOW_SETTINGS.write(text!, "icon", at);
      if (next !== null) change(window!, next);
      else
        stays(window!, icon.value, `${nameOf(at)} can't be a window's icon.`);
    }
  }
  return { changes, wrong };
}

/** An addon that can't be drawn, like a sound, was never shown. */
function canDraw(file: string, texts: ReadonlyMap<string, string>) {
  if (!isAddonFile(file)) return true;
  const text = texts.get(file);
  return text !== undefined && typeof addonLook(file, text, file) !== "string";
}

/**
 * Which files a game's scripts may name, and how much a game can hold. The Go
 * program has the same rules (internal/files), where it is the guard at the
 * disk. tests/rules/names.json holds the two together.
 */
import { isWhole, sizeOf, textIn } from "./utf8";

/** What a script's file ends with. */
export const SCRIPT_ENDING = ".splatscript";
/** What an addon's file ends with. */
export const ADDON_ENDING = ".addon";
/** The folder a game's levels are in. */
export const LEVELS = "levels";
/** The file that says what a level looks like. */
export const LEVEL_MAP = "level.json";
/** The file in an addon that says what it is. */
export const ADDON_MANIFEST = "addon.json";

/** The most a game can hold, in bytes where it isn't a count. */
export const LIMITS = {
  /** One script, and a level's level.json. */
  script: 1 << 20,
  scripts: 2000,
  /** All the scripts together. */
  sources: 8 << 20,
  /** Files and folders. */
  entries: 20000,
  /** A file a script reads or writes. */
  data: 4 << 20,
  /** All that a game keeps, counted in blocks. */
  saved: 10 << 20,
  block: 4 << 10,
  /** Every level.json and addon.json together. */
  looks: 16 << 20,
  /** One picture, and all that a window shows together. */
  picture: 4_000_000,
  drawn: 16 << 20,
  addons: 500,
  addonZip: 33_500_000,
  addonManifest: 1_000_000,
  addonFile: 4_000_000,
  addonBytes: 32_000_000,
  addonFiles: 200,
} as const;

/** Names that Windows keeps for itself, whatever comes after a dot. */
const WINDOWS_OWN = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
/** What Go trims as space, at either end: not all that JavaScript does. */
const SPACE =
  "\\t\\n\\v\\f\\r \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000";
const SPACE_AT_AN_END = new RegExp(`^[${SPACE}]|[${SPACE}]$`);
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/;

/**
 * Whether a script may use this name for a file, with "/" between folders. A
 * name has to work on every system, so that a game made on one can be played
 * on another. What starts with a dot is the tools'.
 */
export function allowedName(name: string): boolean {
  if (name === "" || !isWhole(name) || sizeOf(name) > 200) return false;
  return name
    .split("/")
    .every(
      (part) =>
        part !== "" &&
        !part.startsWith(".") &&
        !part.endsWith(".") &&
        !SPACE_AT_AN_END.test(part) &&
        !/[\\:*?"<>|]/.test(part) &&
        !CONTROL.test(part) &&
        !WINDOWS_OWN.test(part),
    );
}

/** Whether a script may read a file by this name. */
export const readableName = (name: string) =>
  allowedName(name) && (name.endsWith(".json") || name.endsWith(".txt"));

/** Whether a script may write a file by this name. */
export const writableName = (name: string) =>
  allowedName(name) && name.endsWith(".json");

/** Whether a file's name ends as a picture's does. */
export const isPictureName = (name: string) =>
  /\.(png|jpe?g|webp)$/i.test(name);

/** Whether a file is an addon, by its name. */
export const isAddonName = (name: string) =>
  name.toLowerCase().endsWith(ADDON_ENDING);

/** A name that an addon's file can have, beside its addon.json. */
export const ADDON_FILE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * What a page is told a picture is, by how its file begins: "image/png",
 * "image/jpeg" or "image/webp". "" is for what is none of them.
 */
export function pictureKind(data: Uint8Array): string {
  const starts = (...bytes: number[]) =>
    bytes.every((byte, at) => data[at] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (
    data.length > 12 &&
    starts(0x52, 0x49, 0x46, 0x46) &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  )
    return "image/webp";
  return "";
}

/**
 * A file's words: without the mark some Windows programs start a file with,
 * and with every line ending the same. Undefined: it isn't plain text.
 */
export function wordsIn(data: Uint8Array): string | undefined {
  if (data.includes(0)) return undefined;
  return textIn(data)?.replace(/\r\n?/g, "\n");
}

/** What a file or folder counts as, of what a game keeps. */
export const blocks = (size: number) =>
  Math.max(1, Math.ceil(size / LIMITS.block)) * LIMITS.block;

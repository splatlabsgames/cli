/**
 * The files that are open: which are in the tabs, what is typed in each, and
 * what isn't saved yet. There is nothing of a page in here.
 */
import type { Recovery } from "./backend";

export type OpenFile = {
  /** Stays the same when the file gets another name. */
  id: number;
  /** What is in the editor. */
  text: string;
  /** What is on the disk, as far as is known. Null: there is no file. */
  saved: string | null;
  /** The file's version on the disk that `text` was made from. */
  version?: string;
  /** Something else changed the file, and this has changes too. */
  conflict?: boolean;
  /**
   * There is no file yet, and nothing to save until something changes:
   * `saved` is what it begins with, and not what is on the disk.
   */
  isNew?: boolean;
};

export type Workspace = {
  tabs: readonly string[];
  /** The one in front. */
  open: string | null;
  /**
   * By their paths. One that isn't saved stays here when its tab is closed, so
   * nothing is lost by that.
   */
  files: ReadonlyMap<string, OpenFile>;
  nextId: number;
};

export type Read = { text: string; version: string };

export const EMPTY: Workspace = {
  tabs: [],
  open: null,
  files: new Map(),
  nextId: 1,
};

export const isUnsaved = (file: OpenFile) => file.text !== file.saved;

export const unsavedIn = (at: Workspace) =>
  [...at.files].filter(([, file]) => isUnsaved(file)).map(([path]) => path);

const withFile = (at: Workspace, path: string, file: OpenFile): Workspace => ({
  ...at,
  files: new Map(at.files).set(path, file),
});

/** Changes a file that is there. One that is gone by now stays gone. */
const change = (
  at: Workspace,
  path: string,
  to: (file: OpenFile) => OpenFile,
) => {
  const file = at.files.get(path);
  return file ? withFile(at, path, to(file)) : at;
};

/** Puts a file in front, in a tab of its own if it has none. */
export function pick(at: Workspace, path: string): Workspace {
  if (!at.files.has(path)) return at;
  const tabs = at.tabs.includes(path) ? at.tabs : [...at.tabs, path];
  return { ...at, tabs, open: path };
}

/** A file was read, to be opened. What is typed in it already stays. */
export function opened(at: Workspace, path: string, read: Read): Workspace {
  if (at.files.has(path)) return pick(at, path);
  const file = { id: at.nextId, saved: read.text, ...read };
  return pick({ ...withFile(at, path, file), nextId: at.nextId + 1 }, path);
}

/**
 * A file was read for something that changes it from elsewhere, like a thing
 * that is moved on its level's map. It gets no tab.
 */
export function loaded(at: Workspace, path: string, read: Read): Workspace {
  if (at.files.has(path)) return at;
  const file = { id: at.nextId, saved: read.text, ...read };
  return { ...withFile(at, path, file), nextId: at.nextId + 1 };
}

/**
 * Opens a file that isn't on the disk yet, with the words it begins with. It
 * is made when it is saved, and it needs no saving until it is changed.
 */
export function begun(at: Workspace, path: string, text: string): Workspace {
  if (at.files.has(path)) return pick(at, path);
  const file = { id: at.nextId, text, saved: text, isNew: true };
  return pick({ ...withFile(at, path, file), nextId: at.nextId + 1 }, path);
}

const without = (at: Workspace, gone: (path: string) => boolean): Workspace => {
  const tabs = at.tabs.filter((path) => !gone(path));
  const place = at.open === null ? -1 : at.tabs.indexOf(at.open);
  return {
    ...at,
    tabs,
    // The next one to its right, or the last.
    open: tabs.includes(at.open ?? "")
      ? at.open
      : (at.tabs.slice(place + 1).find((path) => !gone(path)) ??
        tabs.at(-1) ??
        null),
  };
};

/** Closes a tab. What isn't saved is still there, for when it is opened again. */
export function close(at: Workspace, path: string): Workspace {
  const next = without(at, (each) => each === path);
  const file = at.files.get(path);
  if (!file || isUnsaved(file)) return next;
  const files = new Map(at.files);
  files.delete(path);
  return { ...next, files };
}

export const type = (at: Workspace, path: string, text: string) =>
  change(at, path, (file) => ({ ...file, text }));

/** These words of a file are on the disk now. More may be typed since. */
export function saved(at: Workspace, path: string, { text, version }: Read) {
  const next = change(at, path, (file) => ({
    ...file,
    saved: text,
    version,
    conflict: undefined,
    isNew: undefined,
  }));
  const file = next.files.get(path);
  // One with no tab was only kept for what wasn't saved.
  return file && !isUnsaved(file) && !next.tabs.includes(path)
    ? close(next, path)
    : next;
}

/** It couldn't be saved, as something else changed the file. */
export const conflicted = (at: Workspace, path: string) =>
  change(at, path, (file) => ({ ...file, conflict: true }));

/**
 * What is on the disk now. What isn't saved here stays as it is, and the file
 * is still known by the version it was made from, so saving finds out.
 */
export const reread = (at: Workspace, path: string, read: Read) =>
  change(at, path, (file) => {
    if (isUnsaved(file) || file.version === read.version) return file;
    return { ...file, ...read, saved: read.text };
  });

/**
 * The file was formatted. What was typed since it was saved for that stays as
 * it is, and is saved over it.
 */
export const formatted = (at: Workspace, path: string, read: Read) => {
  const file = at.files.get(path);
  return file && isUnsaved(file)
    ? saved(at, path, read)
    : reread(at, path, read);
};

/** The file on the disk is taken, and what was typed here is dropped. */
export const taken = (at: Workspace, path: string, read: Read) =>
  change(at, path, ({ id }) => ({ id, ...read, saved: read.text }));

/** The file isn't on the disk any more. What isn't saved here stays. */
export function missing(at: Workspace, path: string): Workspace {
  const file = at.files.get(path);
  // One that was never there isn't missed.
  if (!file || file.isNew) return at;
  return isUnsaved(file)
    ? change(at, path, (file) => ({ ...file, saved: null }))
    : close(at, path);
}

const isIn = (path: string, folder: string) =>
  path === folder || path.startsWith(`${folder}/`);

/** A path, once a file or folder that it is or is in has another name. */
export const renamedPath = (path: string, from: string, to: string) =>
  isIn(path, from) ? to + path.slice(from.length) : path;

/** A file or folder has another name. */
export function moved(at: Workspace, from: string, to: string): Workspace {
  const now = (path: string) => renamedPath(path, from, to);
  return {
    ...at,
    tabs: at.tabs.map(now),
    open: at.open && now(at.open),
    files: new Map([...at.files].map(([path, file]) => [now(path), file])),
  };
}

/** A file or folder was deleted, with whatever was typed in it. */
export const removed = (at: Workspace, gone: string): Workspace => ({
  ...without(at, (path) => isIn(path, gone)),
  files: new Map([...at.files].filter(([path]) => !isIn(path, gone))),
});

/** What to keep, for the next time the game is opened. */
export function recoveryOf(at: Workspace): Recovery {
  const unsaved: Record<string, string> = {};
  const versions: Record<string, string> = {};
  for (const path of unsavedIn(at)) {
    const { text, version } = at.files.get(path)!;
    unsaved[path] = text;
    if (version) versions[path] = version;
  }
  return { tabs: [...at.tabs], open: at.open ?? "", unsaved, versions };
}

/** The files that were open in a game, as it is opened again. */
export const wereOpen = ({ tabs, unsaved }: Recovery) => [
  ...new Set([...(tabs ?? []), ...Object.keys(unsaved ?? {})]),
];

/**
 * A game as it was left. `reads` are the files as they are on the disk: null
 * for one that can't be read.
 */
export function recovered(
  recovery: Recovery,
  reads: ReadonlyMap<string, Read | null>,
): Workspace {
  let at = EMPTY;
  const { unsaved, versions, tabs, open } = recovery;
  for (const path of wereOpen(recovery)) {
    const read = reads.get(path) ?? null;
    const text =
      unsaved && Object.hasOwn(unsaved, path) ? unsaved[path] : undefined;
    if (text === undefined && !read) continue;
    const file: OpenFile = {
      id: at.nextId,
      text: text ?? read!.text,
      saved: read?.text ?? null,
      version: text === undefined ? read!.version : versions?.[path],
    };
    at = { ...withFile(at, path, file), nextId: at.nextId + 1 };
  }
  const there = (tabs ?? []).filter((path) => at.files.has(path));
  return {
    ...at,
    tabs: there,
    open: there.includes(open) ? open : (there[0] ?? null),
  };
}

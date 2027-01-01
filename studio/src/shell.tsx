/**
 * The main window: its buttons, and what goes on between the files, the
 * editor, the Terminal and Go.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import {
  faAlignLeft,
  faCheck,
  faCircleInfo,
  faFileExport,
  faFileImport,
  faFloppyDisk,
  faFolderOpen,
  faPlay,
  faStop,
} from "@fortawesome/free-solid-svg-icons";
import { isScriptWindowIcon, scriptIdKey } from "@splatlabsgames/splat-script";
import { Button, FrameButton, Tabs } from "@splatlabsgames/ui";

import { addonLook } from "../../packages/game-core/src/drawn";
import {
  emptyLevel,
  levelText,
  readLevel,
  type Cell,
} from "../../packages/game-core/src/level";
import type { Picture } from "../../packages/game-core/src/messages";
import { folderOf } from "../../packages/game-core/src/picture-path";
import { cellsOf, saidOf } from "../../packages/game-core/src/places";
import { USUAL_MODE } from "../../packages/game-core/src/reading";
import { AboutDialog } from "./about-dialog";
import { ImportDialog } from "./import-dialog";
import { AddonView } from "./addon-view";
import {
  backend,
  Refused,
  type Boot,
  type Entry,
  type Game,
  type Imported,
  type Kind,
  type Settings,
  type Settle,
  type StudioEvent,
  type Taken,
} from "./backend";
import { Builder, UNKNOWN, type Build } from "./build";
import { BuildPanel } from "./build-panel";
import { keepPage, refuseFiles } from "./drops";
import { Editor, type EditorHandle, type Place } from "./editor";
import { FilesPanel, menuPlace, type Changes } from "./files-panel";
import {
  addonsIn,
  around,
  ENDING,
  fileRows,
  gameRows,
  imagesIn,
  isAddon,
  levelOfMap,
  levelsOf,
  MAP,
  openAtFirst,
  planOf,
  tabNames,
  windowPath,
} from "./game-tree";
import { GamesDialog, type Wanted } from "./games-dialog";
import { Handle, shared, SideHandle } from "./handle";
import { LevelEditor, type Change } from "./level-editor";
import { Menu, type MenuAt } from "./menu";
import { newPath, newText, type Thing } from "./names";
import { NewDialog } from "./new-dialog";
import { familyOf, HERO_PLACED, placeOf } from "./placed";
import type { LinkTo } from "./problem-row";
import { keepLooks, namingPictures, type Kept } from "./renamed";
import type { Setting } from "./settings";
import { after, cleared, notExported, QUIET, type Terminal } from "./terminal";
import { TerminalPanel } from "./terminal-panel";
import { WindowEditor } from "./window-editor";
import { WINDOW_SETTINGS } from "./window-settings";
import * as desk from "./workspace";
import type { Workspace } from "./workspace";

/** How long after the last key what isn't saved is kept. */
/** Where the system's own menu has Cut, Copy and Paste. */
const OWN_MENU = ".cm-content, input";
const KEEP_AFTER = 250;

/** The kinds of files that can be opened. */
const LINKED: ReadonlySet<Kind> = new Set(["script", "text", "addon"]);

/** What a script writes out for a setting, if it does. */
const writtenIn = <Value,>(setting: Setting<Value> | undefined) =>
  setting?.is === "written" ? setting.value : undefined;

/** One change to a level's map, as Undo takes it back and Redo does it. */
type Step = { before: Change[]; after: Change[] };

const wordsOf = (error: unknown) =>
  error instanceof Error ? error.message : "That didn't work.";

/** State whose newest value can be read at any time, also while waiting. */
function useLatest<T>(first: T) {
  const [value, setValue] = useState(first);
  const ref = useRef(first);
  const change = useCallback((to: (now: T) => T) => {
    ref.current = to(ref.current);
    setValue(ref.current);
  }, []);
  return [value, ref, change] as const;
}

/** What the page begins with, and a way to hear what comes after it. */
export type Start = Boot & {
  listen: (to: (events: StudioEvent[]) => void) => void;
};

type Files = { name: string; entries: Entry[]; more: boolean };

export function Shell({ boot, retry }: { boot: Start; retry: () => void }) {
  const [game, gameRef, changeGame] = useLatest<Files | null>(null);
  const [work, workRef, changeWork] = useLatest<Workspace>(desk.EMPTY);
  const [terminal, terminalRef, changeTerminal] = useLatest<Terminal>(QUIET);
  const [build, setBuild] = useState<Build>(UNKNOWN);
  const builder = useRef<Builder>(null);
  const [settings, setSettings] = useState(boot.settings);
  const [dialog, setDialog] = useState<
    "open" | "new game" | "new" | "about" | null
  >(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  /** Something went wrong. */
  const [notice, setNotice] = useState("");
  /** What became of the files that were imported or exported, for the Files panel. */
  const [said, setSaid] = useState("");
  /** The person is asked where something is to go. */
  const exporting = useRef(false);
  const [isImporting, importingRef, changeImporting] = useLatest(false);
  /** The game has one of that name, and the kid says what to do. */
  /** How many times something was imported: a picture may be another now. */
  const [imports, setImports] = useState(0);
  const [asked, setAsked] = useState<
    (Taken & { folder: string; settle: (how: Settle) => void }) | null
  >(null);
  /** Run, Test or Format was pressed, and nothing is told of it yet. */
  const [isStarting, setIsStarting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [place, setPlace] = useState<Place | null>(null);
  /**
   * How the window's script and a level's map are shown: as a form or a map,
   * or as the words of the file.
   */
  const [shownAs, setShownAs] = useState<"design" | "code">("design");
  const editor = useRef<EditorHandle>(null);
  /**
   * The files that a level's map shows and that aren't open, as they are on
   * the disk. Null: one that can't be read.
   */
  const [beside, besideRef, changeBeside] = useLatest<
    ReadonlyMap<string, desk.Read | null>
  >(new Map());
  const reading = useRef(new Set<string>());
  const mapHistory = useRef<{
    path: string | null;
    done: Step[];
    undone: Step[];
  }>({ path: null, done: [], undone: [] });
  const panelId = useId();
  const hintId = useId();

  const { view, filesShut, terminalShare, buildShare, sideWidth, filesWidth } =
    settings;
  /** How wide the boxes beside a map or a window's picture are. */
  const side = {
    width: sideWidth,
    onWidth: (sideWidth: number) =>
      setSettings((now) => ({ ...now, sideWidth })),
    onDone: () => set({ sideWidth }),
  };
  /** How wide the list of files is. */
  const filesSide = {
    width: filesWidth,
    onWidth: (filesWidth: number) =>
      setSettings((now) => ({ ...now, filesWidth })),
    onDone: () => set({ filesWidth }),
  };
  const plan = useMemo(() => planOf(game?.entries ?? []), [game]);
  const unsaved = useMemo(() => new Set(desk.unsavedIn(work)), [work]);
  const openIds = useMemo(
    () => new Set([...work.files.values()].map(({ id }) => id)),
    [work],
  );
  const names = tabNames(work.tabs);
  const openFile = work.open === null ? undefined : work.files.get(work.open);
  const windowFile = windowPath(plan);
  const mapLevel = useMemo(
    () => levelOfMap(plan, game?.entries ?? [], work.open),
    [plan, game, work.open],
  );
  /** What can show the open file, other than its words. */
  const design =
    openFile === undefined
      ? null
      : work.open === windowFile
        ? "window"
        : mapLevel
          ? "map"
          : isAddon(work.open)
            ? "addon"
            : null;
  // An addon can only be looked at, and has no words of its own to show.
  const isDesign =
    design === "addon" || (design !== null && shownAs === "design");
  /** The files that Save saves: the open one, and those its map changes. */
  const ownPaths = useMemo(
    () => [
      ...(work.open === null ? [] : [work.open]),
      ...(design === "map" && isDesign && mapLevel
        ? [
            ...mapLevel.things.map(({ path }) => path),
            ...(plan.hero.file === undefined ? [] : [plan.hero.file + ENDING]),
          ]
        : []),
    ],
    [work.open, design, isDesign, mapLevel, plan],
  );
  const icons = useMemo(
    () =>
      (game?.entries ?? [])
        .filter(
          ({ kind, path }) => kind === "picture" && isScriptWindowIcon(path),
        )
        .map(({ path }) => path),
    [game],
  );
  /** The files that say what the open map shows. */
  const mapFiles = useMemo(() => {
    if (!mapLevel || !game) return null;
    return {
      things: mapLevel.things,
      // What a thing doesn't say of itself, its family may.
      families: plan.families.map(({ id, file }) => ({
        id: scriptIdKey(id),
        path: file + ENDING,
      })),
      hero: plan.hero.file === undefined ? undefined : plan.hero.file + ENDING,
      addons: addonsIn(game.entries),
      images: imagesIn(game.entries),
    };
  }, [mapLevel, game, plan]);
  useEffect(() => {
    if (!mapFiles || !game) return;
    const { name } = game;
    const missing = [
      ...mapFiles.things.map(({ path }) => path),
      ...mapFiles.families.map(({ path }) => path),
      ...mapFiles.addons,
      ...(mapFiles.hero === undefined ? [] : [mapFiles.hero]),
      ...(windowFile === undefined ? [] : [windowFile]),
    ].filter(
      (path) =>
        !work.files.has(path) &&
        !beside.has(path) &&
        !reading.current.has(`${name}/${path}`),
    );
    for (const path of missing) {
      reading.current.add(`${name}/${path}`);
      void backend
        .read(path)
        .catch(() => null)
        .then((read) => {
          reading.current.delete(`${name}/${path}`);
          if (gameRef.current?.name === name)
            changeBeside((now) => new Map(now).set(path, read));
        });
    }
  }, [mapFiles, game, windowFile, work.files, beside, gameRef, changeBeside]);
  /** The script of the thing that New made last on the open map. */
  const [made, setMade] = useState<string | null>(null);
  /** What the open map shows, from the words of those files. */
  const mapShown = useMemo(() => {
    if (!mapFiles) return null;
    const textAt = (path: string | undefined) =>
      path === undefined
        ? undefined
        : (work.files.get(path)?.text ?? beside.get(path)?.text);
    /** Why an addon can't be shown, once that is known. */
    const unshown: Record<string, string> = {};
    const addons = mapFiles.addons.flatMap((file) => {
      const text = textAt(file);
      const read =
        text !== undefined
          ? addonLook(file, text, file)
          : beside.has(file)
            ? `The addon "${file}" can't be read. Click it in Files to see why.`
            : "";
      if (typeof read !== "string") return [{ file, ...read }];
      if (read) unshown[file] = read;
      return [];
    });
    const sizes: Record<string, Picture> = {};
    for (const { pictures } of addons) Object.assign(sizes, pictures);
    const window = WINDOW_SETTINGS.read(textAt(windowFile) ?? "");
    const hero = textAt(mapFiles.hero);
    return {
      addons: addons.map(({ file, look }) => ({ file, look })),
      allAddons: mapFiles.addons,
      unshown,
      sizes,
      images: mapFiles.images,
      window: {
        columns: writtenIn(window.columns) ?? USUAL_MODE.columns,
        rows: writtenIn(window.rows) ?? USUAL_MODE.rows,
        tile: writtenIn(window.tileSize) ?? USUAL_MODE.tile,
        background: writtenIn(window.background) ?? "",
      },
      hero:
        mapFiles.hero === undefined
          ? null
          : hero === undefined
            ? undefined
            : {
                path: mapFiles.hero,
                text: hero,
                place: placeOf(hero, HERO_PLACED),
              },
      things: mapFiles.things.flatMap(({ name, path }) => {
        const text = textAt(path);
        if (text === undefined) return [];
        const named = familyOf(text);
        const family = mapFiles.families.find(
          ({ id }) => named !== undefined && id === scriptIdKey(named),
        );
        const its = textAt(family?.path);
        return [
          {
            name,
            path,
            text,
            ...(its === undefined
              ? {}
              : { family: { path: family!.path, place: placeOf(its) } }),
          },
        ];
      }),
    };
  }, [mapFiles, windowFile, work.files, beside]);
  const { run } = terminal;
  const isGoing = isStarting || (run !== null && run.state !== "over");
  /** A game with its own window waits for an answer: Run brings that back. */
  const isAsking = run?.state === "asking" && run.windowed;

  /* ---- What isn't saved is kept as it is typed ---- */

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const kept = useRef<Workspace>(desk.EMPTY);
  const keep = useCallback(async () => {
    clearTimeout(timer.current);
    const now = workRef.current;
    if (!gameRef.current || kept.current === now) return;
    kept.current = now;
    try {
      await backend.keep(gameRef.current.name, desk.recoveryOf(now));
    } catch (error) {
      setNotice(wordsOf(error));
    }
  }, [gameRef, workRef]);
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void keep(), KEEP_AFTER);
  }, [work, keep]);

  /* ---- What is wrong with the game, as it is now ---- */

  useEffect(() => {
    const its = new Builder(backend.check, setBuild);
    builder.current = its;
    return () => its.stop();
  }, []);
  useEffect(() => {
    builder.current!.changed(
      game && {
        game: game.name,
        unsaved: desk.recoveryOf(work).unsaved ?? {},
        // They are listed again after each thing that may have changed them.
        files: game.entries,
      },
    );
  }, [game, work]);

  /* ---- Opening a game ---- */

  const enter = useCallback(
    async (next: Game) => {
      const { name, entries, more, recovery } = next;
      let at = desk.EMPTY;
      if (recovery) {
        const reads = await Promise.all(
          desk
            .wereOpen(recovery)
            .map(
              async (path) =>
                [path, await backend.read(path).catch(() => null)] as const,
            ),
        );
        at = desk.recovered(recovery, new Map(reads));
      } else {
        const first = entries.find(({ kind }) => kind === "script")?.path;
        const path = entries.some(({ path }) => path === "game.splatscript")
          ? "game.splatscript"
          : first;
        const read = path && (await backend.read(path).catch(() => null));
        if (read) at = desk.opened(at, path, read);
      }
      kept.current = at;
      changeBeside(() => new Map());
      changeGame(() => ({ name, entries, more }));
      changeWork(() => at);
      setPicked(at.open);
      setTurned(openAtFirst(planOf(entries), entries));
      setNotice("");
      setSaid("");
    },
    [changeBeside, changeGame, changeWork],
  );

  useEffect(() => {
    if (boot.game) void enter(boot.game);
  }, [boot, enter]);

  /** Opens another game. It gives why it can't, or null. */
  const want = async (wanted: Wanted) => {
    if (typeof wanted === "object" && "open" in wanted)
      if (wanted.open === gameRef.current?.name) {
        setDialog(null);
        return null;
      }
    await keep();
    try {
      const next =
        wanted === "add"
          ? await backend.addGame()
          : "new" in wanted
            ? await backend.newGame(wanted.new)
            : await backend.openGame(wanted.open);
      if (next) {
        changeTerminal(() => QUIET);
        await enter(next);
        setDialog(null);
      }
      return null;
    } catch (error) {
      return wordsOf(error);
    }
  };

  /* ---- What Go tells ---- */

  useEffect(() => {
    boot.listen((events) => {
      if (events.some((event) => event.is === "run")) setIsStarting(false);
      changeTerminal((now) => after(now, events, workRef.current.open));
    });
  }, [boot, changeTerminal, workRef]);

  /* ---- Files ---- */

  /** Shows a file's row, also when what it is in was shut. */
  const reveal = useCallback(
    (path: string) => {
      setPicked(path);
      const { name, entries } = gameRef.current!;
      const over = [
        ...around(fileRows(name, entries), path),
        ...around(gameRows(planOf(entries), entries), path),
      ];
      setTurned((now) =>
        over.every((id) => now.has(id)) ? now : new Set([...now, ...over]),
      );
    },
    [gameRef],
  );

  /** Opens a file. With a place, the next key is typed there. */
  const open = useCallback(
    async (path: string, place?: { line?: number }) => {
      try {
        if (!workRef.current.files.has(path)) {
          const read = await backend.read(path);
          changeWork((now) => desk.opened(now, path, read));
        } else changeWork((now) => desk.pick(now, path));
        reveal(path);
        setNotice("");
        if (place) setPlace({ path, ...place });
      } catch (error) {
        setNotice(wordsOf(error));
      }
    },
    [changeWork, reveal, workRef],
  );
  const list = useCallback(async () => {
    const { entries, more } = await backend.list();
    changeGame((now) => now && { ...now, entries, more });
    return new Set(entries.map(({ path }) => path));
  }, [changeGame]);

  /**
   * Looks at what else changed the files, when the window is used again. After
   * Format it was Studio itself: what was typed meanwhile goes over that.
   */
  const look = useCallback(
    async (isOurs = false) => {
      if (!gameRef.current) return;
      try {
        const { name } = gameRef.current;
        const there = await list();
        await Promise.all(
          [...workRef.current.files].map(async ([path, file]) => {
            if (!there.has(path))
              return changeWork((now) => desk.missing(now, path));
            if (desk.isUnsaved(file) && !isOurs) return;
            const read = await backend.read(path).catch(() => null);
            if (read && gameRef.current?.name === name)
              changeWork((now) =>
                isOurs
                  ? desk.formatted(now, path, read)
                  : desk.reread(now, path, read),
              );
          }),
        );
        // And the files that a map shows without their being open.
        const shown = await Promise.all(
          [...besideRef.current.keys()]
            .filter((path) => there.has(path))
            .map(
              async (path) =>
                [path, await backend.read(path).catch(() => null)] as const,
            ),
        );
        if (gameRef.current?.name === name) changeBeside(() => new Map(shown));
      } catch (error) {
        setNotice(wordsOf(error));
      }
    },
    [besideRef, changeBeside, changeWork, gameRef, list, workRef],
  );
  useEffect(() => {
    if (run?.what === "format" && run.state === "over") void look(true);
  }, [run, look]);

  /** Saves a file. It gives whether all of it is saved. */
  const save = async (path: string, isMine = false) => {
    const file = workRef.current.files.get(path);
    if (!file || (!isMine && !desk.isUnsaved(file))) return true;
    try {
      const { text } = file;
      const { version } = await backend.write(
        path,
        text,
        isMine ? undefined : file.version,
      );
      changeWork((now) => desk.saved(now, path, { text, version }));
      // A map that shows it goes on from what is on the disk now.
      changeBeside((now) =>
        now.has(path) ? new Map(now).set(path, { text, version }) : now,
      );
      setNotice("");
      if (file.saved === null || file.isNew) await list();
      return true;
    } catch (error) {
      if (error instanceof Refused && error.conflict)
        changeWork((now) => desk.pick(desk.conflicted(now, path), path));
      else setNotice(wordsOf(error));
      return false;
    }
  };
  /** Saves the open file. A map is saved with the things it moved. */
  const saveOpen = async () => {
    for (const path of ownPaths) if (!(await save(path))) return;
  };
  const saveAll = async () => {
    for (const path of desk.unsavedIn(workRef.current))
      if (!(await save(path))) return false;
    return true;
  };
  /** The other one is taken: the file as something else left it. */
  const takeOther = async (path: string) => {
    try {
      const read = await backend.read(path);
      changeWork((now) => desk.taken(now, path, read));
    } catch {
      // It isn't there any more, and neither is what was typed.
      changeWork((now) => desk.removed(now, path));
    }
  };

  /** Does something to the files, and lists them again. */
  const alter = async (does: () => Promise<unknown>) => {
    try {
      await does();
      await list();
      return null;
    } catch (error) {
      return wordsOf(error);
    }
  };
  const create = async (path: string, text: string) => {
    const why = await alter(() => backend.create(path, text));
    if (why === null) await open(path, {});
    return why;
  };
  const changes: Changes = {
    create: (path) => create(path, ""),
    mkdir: async (path) => {
      const why = await alter(() => backend.mkdir(path));
      if (why === null) {
        reveal(path);
        setTurned((now) => new Set([...now, path]));
      }
      return why;
    },
    rename: async (from, to) => {
      setSaid("");
      let kept: Kept = { changes: [], wrong: [] };
      const toSave: string[] = [];
      const why = await alter(async () => {
        // What names a picture goes on naming the same one.
        const { entries } = gameRef.current!;
        const naming = namingPictures(entries, from);
        const reads = new Map<string, desk.Read>();
        await Promise.all(
          naming.map(async (path) => {
            if (workRef.current.files.has(path)) return;
            const read = await backend.read(path).catch(() => null);
            if (read) reads.set(path, read);
          }),
        );
        await backend.rename(from, to);
        const texts = new Map<string, string>();
        for (const path of naming) {
          const text =
            workRef.current.files.get(path)?.text ?? reads.get(path)?.text;
          if (text !== undefined) texts.set(path, text);
        }
        kept = keepLooks(entries, from, to, texts);
        changeWork((now) => {
          let at = desk.moved(now, from, to);
          for (const [path, read] of reads) {
            const its = desk.renamedPath(path, from, to);
            if (kept.changes.some((each) => each.path === its))
              at = desk.loaded(at, its, read);
          }
          for (const { path, text } of kept.changes) {
            // One with something else that isn't saved is the kid's to save.
            if (!desk.isUnsaved(at.files.get(path)!)) toSave.push(path);
            at = desk.type(at, path, text);
          }
          return at;
        });
        changeBeside(() => new Map());
        // An older step would bring back a path that leads nowhere now.
        if (naming.length)
          mapHistory.current = { path: null, done: [], undone: [] };
        setTurned(
          (now) =>
            new Set([...now].map((id) => desk.renamedPath(id, from, to))),
        );
      });
      if (why !== null) return why;
      reveal(to);
      for (const path of toSave) await save(path);
      const { changes, wrong } = kept;
      if (changes.length)
        setSaid(
          changes.length === 1
            ? `The path of a picture was changed in ${changes[0]!.path} too.`
            : `The paths of pictures were changed in ${changes.length} files too.`,
        );
      if (wrong.length) setNotice(wrong.join(" "));
      return null;
    },
    remove: async (path) => {
      const why = await alter(async () => {
        await backend.remove(path);
        changeWork((now) => desk.removed(now, path));
        changeBeside(() => new Map());
      });
      if (why === null) setPicked(workRef.current.open);
      return why;
    },
  };
  const textNow = useCallback(
    (path: string) =>
      workRef.current.files.get(path)?.text ??
      besideRef.current.get(path)?.text,
    [besideRef, workRef],
  );
  /** The words of a file as they are now, whether it is open or not. */
  const wordsIn = useCallback(
    async (path: string) =>
      textNow(path) ?? (await backend.read(path).catch(() => null))?.text,
    [textNow],
  );
  /** A level with nothing in it, as big as the game's window. */
  const levelOfWindow = useCallback(
    async (file: string) => {
      const window = WINDOW_SETTINGS.read((await wordsIn(file)) ?? "");
      return emptyLevel(
        writtenIn(window.columns) ?? USUAL_MODE.columns,
        writtenIn(window.rows) ?? USUAL_MODE.rows,
      );
    },
    [wordsIn],
  );
  /**
   * The first empty cell of a level, for a new thing. Those that have none of
   * their own stay where they are. Undefined: the level has no map.
   */
  const cellIn = async (folder: string): Promise<Cell | undefined> => {
    const entries = gameRef.current?.entries ?? [];
    const plan = planOf(entries);
    const path = `${folder}/${MAP}`;
    const level = levelOfMap(plan, entries, path);
    const window = windowPath(plan);
    if (!level || window === undefined) return undefined;
    const words = await wordsIn(path);
    const map =
      words === undefined
        ? await levelOfWindow(window)
        : readLevel(words).level;
    if (!map) return undefined;
    const saidBy = async (path: string) => {
      const text = (await wordsIn(path)) ?? "";
      const named = familyOf(text);
      const family = plan.families.find(
        ({ id }) =>
          named !== undefined && scriptIdKey(id) === scriptIdKey(named),
      );
      const its = family && (await wordsIn(family.file + ENDING));
      return saidOf(placeOf(text), its === undefined ? {} : placeOf(its));
    };
    const there = await Promise.all(
      level.things.map(({ path }) => saidBy(path)),
    );
    return cellsOf(map, [...there, {}]).at(-1);
  };
  const make = async (what: Thing, typed: string, level: string) => {
    const path = newPath(what, typed, level);
    const cell = what === "thing" ? await cellIn(level) : undefined;
    const text = newText(what, typed, gameRef.current!.name, cell);
    // On the map it is going on, it is there to be seen, and not its script.
    const isSeen = cell !== undefined && isDesign && mapLevel?.folder === level;
    const why = isSeen
      ? await alter(() => backend.create(path, text))
      : await create(path, text);
    if (why !== null) return why;
    if (isSeen) setMade(path);
    setDialog(null);
    return null;
  };

  /* ---- A level's map ---- */

  /** Opens a file from the Files panel, as its view shows it. */
  const openRow = useCallback(
    async (path: string) => {
      const entries = gameRef.current?.entries ?? [];
      const plan = planOf(entries);
      const isMap = levelOfMap(plan, entries, path) !== undefined;
      if (isMap || path === windowPath(plan))
        setShownAs(view === "game" ? "design" : "code");
      const isThere =
        entries.some((each) => each.path === path) ||
        workRef.current.files.has(path);
      if (isThere || !isMap) return open(path, {});
      // A map that has no file yet is as big as the window. The file is made
      // when the map is changed and saved.
      const empty = await levelOfWindow(windowPath(plan)!);
      changeWork((now) => desk.begun(now, path, levelText(empty)));
      reveal(path);
      setNotice("");
    },
    [changeWork, gameRef, levelOfWindow, open, reveal, view, workRef],
  );
  /** The files that aren't on the disk, or weren't: no list has them. */
  const loose = [...work.files]
    .filter(([, { isNew, saved }]) => isNew || saved === null)
    .map(([path]) => path)
    .join("\n");
  /** What can be opened, of the files that the Terminal and Build name. */
  const openable = useMemo(
    () =>
      new Set([
        ...(game?.entries ?? [])
          .filter(({ kind }) => LINKED.has(kind))
          .map(({ path }) => path),
        ...loose.split("\n"),
      ]),
    [game, loose],
  );
  const linkTo = useCallback<LinkTo>(
    (path, line) => {
      if (!openable.has(path)) return undefined;
      return () => {
        // With no line, it is the file that is meant, as in the Files panel.
        if (line === undefined) return void openRow(path);
        // A line is in the words, which a form or a map doesn't show.
        const entries = gameRef.current?.entries ?? [];
        const plan = planOf(entries);
        if (path === windowPath(plan) || levelOfMap(plan, entries, path))
          setShownAs("code");
        void open(path, { line });
      };
    },
    [gameRef, open, openable, openRow],
  );
  /** Puts other words in files, whether they are open or not. */
  const put = (changes: readonly Change[]) =>
    changeWork((now) =>
      changes.reduce((at, { path, text }) => {
        const read = besideRef.current.get(path);
        return desk.type(read ? desk.loaded(at, path, read) : at, path, text);
      }, now),
    );
  /** What was done on the map that is open, for Undo and Redo. */
  const historyOf = () => {
    const { open: path } = workRef.current;
    if (mapHistory.current.path !== path)
      mapHistory.current = { path, done: [], undone: [] };
    return mapHistory.current;
  };
  const changeMap = (changes: Change[]) => {
    const before = changes.flatMap(({ path }) => {
      const text = textNow(path);
      return text === undefined ? [] : [{ path, text }];
    });
    if (before.length !== changes.length) return;
    put(changes);
    const history = historyOf();
    history.done.push({ before, after: changes });
    history.undone = [];
  };
  /** Undo, or Redo, on the map. */
  const stepMap = (isBack: boolean) => {
    const history = historyOf();
    const step = (isBack ? history.done : history.undone).pop();
    if (!step) return;
    const [from, to] = isBack
      ? [step.after, step.before]
      : [step.before, step.after];
    // Something else changed the words since, so this can't be done to them.
    if (from.some(({ path, text }) => textNow(path) !== text)) {
      history.done = [];
      history.undone = [];
      return;
    }
    put(to);
    (isBack ? history.undone : history.done).push(step);
  };
  /* ---- Addons and pictures ---- */

  /**
   * Imports files, one after another, into a folder: "" is the game's own.
   * Without one, each goes in the folder for its kind. `all` is how to hand
   * each to Go.
   */
  const importAll = async (
    all: ((game: string) => Promise<Imported>)[],
    folder?: string,
  ) => {
    const game = gameRef.current?.name;
    if (game === undefined || importingRef.current) return;
    changeImporting(() => true);
    setNotice("");
    setSaid("");
    const done: string[] = [];
    const wrong: string[] = [];
    let last: string | undefined;
    for (const one of all) {
      try {
        let got = await one(game);
        if ("taken" in got) {
          const waits = got;
          const usual = waits.kind === "addon" ? "addons" : "images";
          const how = await new Promise<Settle>((settle) =>
            setAsked({ ...waits, folder: folder ?? usual, settle }),
          );
          setAsked(null);
          got = await backend.settleImport(how);
        }
        if ("file" in got) {
          last = got.file;
          done.push(
            got.kind === "addon"
              ? `Imported ${got.name} into ${got.file}.`
              : `Imported ${got.name} into ${folderOf(got.file) || "the game's folder"}.`,
            ...(got.warnings ?? []),
          );
        }
      } catch (error) {
        const why = wordsOf(error);
        if (!wrong.includes(why)) wrong.push(why);
      }
    }
    changeImporting(() => false);
    if (wrong.length) setNotice(wrong.join(" "));
    if (gameRef.current?.name !== game) return;
    if (last !== undefined) {
      setImports((now) => now + 1);
      await look();
      set({ filesShut: false });
      reveal(last);
    }
    setSaid(done.join(" "));
  };
  const importFile = () => void importAll([backend.chooseImport]);
  const importDropped = async (files: File[], folder: string) => {
    if (files.length)
      return importAll(
        files.map((file) => (game) => backend.dropImport(game, folder, file)),
        folder,
      );
    const names = await backend.dropped().catch(() => []);
    if (names.length)
      return importAll(
        names.map((_, at) => (game) => backend.takeImport(game, folder, at)),
        folder,
      );
    setNotice("That can't be dropped here. Press Import, and pick the file.");
  };

  /** Exports an addon or a picture, as it is on the screen. */
  const exportRow = async (path: string) => {
    const game = gameRef.current?.name;
    if (game === undefined || exporting.current) return;
    exporting.current = true;
    setNotice("");
    try {
      // What is typed in an addon's folder goes with it.
      for (const file of desk.unsavedIn(workRef.current))
        if (file.startsWith(`${path}/`) && !(await save(file))) return;
      const got = await backend.exportFile(path);
      if ("name" in got && gameRef.current?.name === game)
        setSaid(`Exported ${got.name} to ${got.folder}.`);
    } catch (error) {
      setNotice(wordsOf(error));
    } finally {
      exporting.current = false;
    }
  };

  /* ---- Run, Stop, Test, Format and Export ---- */

  const go = async (does: () => Promise<void>) => {
    setIsStarting(true);
    setNotice("");
    try {
      if (await saveAll()) return await does();
    } catch (error) {
      setNotice(wordsOf(error));
    }
    setIsStarting(false);
  };
  const isBusy = () => {
    const { run } = terminalRef.current;
    return isStarting || (run !== null && run.state !== "over");
  };
  const play = () => {
    if (!gameRef.current) return;
    if (isAsking) void backend.showAnswer().catch(() => {});
    else if (!isBusy()) void go(backend.run);
  };
  const test = (path?: string) => {
    if (gameRef.current && !isBusy()) void go(() => backend.test(path));
  };
  const format = () => {
    if (gameRef.current && !isBusy()) void go(backend.format);
  };
  const stop = () => void backend.stop();
  /** Makes one file of the game, for a site that plays it online. */
  const exportGame = async () => {
    const game = gameRef.current?.name;
    if (game === undefined || exporting.current || isBusy()) return;
    exporting.current = true;
    setNotice("");
    setSaid("");
    try {
      // It is made of what is on the disk.
      if (!(await saveAll())) return;
      const got = await backend.exportGame(game);
      if (gameRef.current?.name !== game) return;
      if ("problems" in got)
        changeTerminal((now) => notExported(now, game, got.problems));
      else if ("name" in got) {
        set({ filesShut: false });
        setSaid(
          [
            `Saved ${got.name}. Import it in your Lab on splatlabs.games to play it online.`,
            ...(got.leftOut ? [got.leftOut] : []),
          ].join(" "),
        );
      }
    } catch (error) {
      setNotice(wordsOf(error));
    } finally {
      exporting.current = false;
    }
  };
  const testItem = (path: string) => ({
    name: "Test",
    off: isGoing ? "Press Stop first." : undefined,
    onPick: () => test(path),
  });

  /* ---- Keys, and what the web view would do by itself ---- */

  /** There is a box over the page. */
  const isBoxed = dialog !== null || asked !== null;
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (event) => {
      const key = event.key.toLowerCase();
      const isCommand = event.ctrlKey || event.metaKey;
      const isSave = isCommand && !event.altKey && key === "s";
      const isLoad = isCommand && key === "r";
      // The form has no undo of its own: the file's is in the code box. A
      // map changes more files than one, and keeps what it did itself. An
      // addon is only shown, so there is nothing to undo.
      if (
        isDesign &&
        design !== "addon" &&
        !isBoxed &&
        !document.querySelector("dialog[open]") &&
        isCommand &&
        !event.altKey &&
        (key === "z" || key === "y")
      ) {
        event.preventDefault();
        const isRedo = key === "y" || event.shiftKey;
        if (design === "map") stepMap(!isRedo);
        else if (isRedo) editor.current?.redo();
        else editor.current?.undo();
        return;
      }
      if (!isSave && !isLoad && key !== "f5") return;
      event.preventDefault();
      if (isBoxed || event.repeat || isLoad) return;
      if (isSave) void saveOpen();
      else if (event.shiftKey) stop();
      else if (!isCommand) play();
    };
  });
  useEffect(() => {
    /** The menu was opened from a key: the system may still ask for one. */
    let isOpened = false;
    const key = (event: KeyboardEvent) => {
      isOpened = false;
      const isMenu =
        event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");
      const at = document.activeElement;
      if (isMenu && at && !at.closest(OWN_MENU)) {
        // On Linux no menu is asked for by a key. So the page asks itself.
        event.preventDefault();
        at.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
        );
        isOpened = true;
      }
      onKey.current(event);
    };
    const pointer = () => {
      isOpened = false;
    };
    const focus = () => void look();
    const blur = () => void keep();
    const contextmenu = (event: Event) => {
      if (isOpened) event.stopPropagation();
      if (isOpened || !(event.target as Element).closest(OWN_MENU))
        event.preventDefault();
    };
    addEventListener("keydown", key, true);
    addEventListener("pointerdown", pointer, true);
    addEventListener("focus", focus);
    addEventListener("blur", blur);
    addEventListener("pagehide", blur);
    // Only the folders in the Files panel take a file that is dropped.
    addEventListener("dragover", refuseFiles);
    addEventListener("drop", keepPage);
    addEventListener("contextmenu", contextmenu, true);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("pointerdown", pointer, true);
      removeEventListener("focus", focus);
      removeEventListener("blur", blur);
      removeEventListener("pagehide", blur);
      removeEventListener("dragover", refuseFiles);
      removeEventListener("drop", keepPage);
      removeEventListener("contextmenu", contextmenu, true);
    };
  }, [keep, look]);

  const set = (some: Partial<Settings>) => {
    setSettings((now) => ({ ...now, ...some }));
    backend.set(some).catch((error) => setNotice(wordsOf(error)));
  };

  const onTabMenu = (event: MouseEvent) => {
    const tab = (event.target as Element)
      .closest(".splat-tab")
      ?.querySelector('[role="tab"]');
    if (!tab) return;
    const at = [
      ...event.currentTarget.querySelectorAll('[role="tab"]'),
    ].indexOf(tab);
    const path = work.tabs[at]!;
    if (!path.endsWith(".splatscript")) return;
    setMenu({
      ...menuPlace(event, tab),
      label: names[at]!,
      items: [testItem(path)],
    });
  };

  const noGame = game ? undefined : "No game is open.";
  const isSaved = !ownPaths.some((path) => unsaved.has(path));
  return (
    <div className="splat-studio">
      <header className="splat-frame-header">
        <div className="splat-frame-tools">
          <FrameButton
            icon={faFolderOpen}
            disabled={boot.problem !== undefined}
            onClick={() => setDialog("open")}
          >
            Open
          </FrameButton>
          <FrameButton
            icon={faFloppyDisk}
            disabled={isSaved}
            title={noGame ?? (isSaved ? "It is saved already." : undefined)}
            onClick={() => void saveOpen()}
          >
            Save
          </FrameButton>
          <FrameButton
            icon={faFileImport}
            disabled={!game || isImporting}
            title={noGame ?? "Import an addon or a picture"}
            onClick={importFile}
          >
            Import
          </FrameButton>
          <FrameButton
            icon={faFileExport}
            disabled={!game || isGoing}
            title={
              noGame ??
              (isGoing
                ? "Press Stop first."
                : "Export the game as one file, to play it online")
            }
            onClick={() => void exportGame()}
          >
            Export
          </FrameButton>
          <FrameButton
            icon={faPlay}
            disabled={!game || (isGoing && !isAsking)}
            title={
              noGame ?? (isGoing && !isAsking ? "Press Stop first." : undefined)
            }
            onClick={play}
          >
            Run
          </FrameButton>
          <FrameButton
            icon={faStop}
            disabled={!isGoing}
            title={noGame ?? (isGoing ? undefined : "Nothing is going on.")}
            onClick={stop}
          >
            Stop
          </FrameButton>
          <FrameButton
            icon={faCheck}
            disabled={!game || isGoing}
            title={noGame ?? (isGoing ? "Press Stop first." : undefined)}
            onClick={() => test()}
          >
            Test
          </FrameButton>
          <FrameButton
            icon={faAlignLeft}
            disabled={!game || isGoing}
            title={noGame ?? (isGoing ? "Press Stop first." : undefined)}
            onClick={format}
          >
            Format
          </FrameButton>
          <FrameButton icon={faCircleInfo} onClick={() => setDialog("about")}>
            About
          </FrameButton>
        </div>
      </header>

      {game ? (
        <main
          className="splat-studio-main"
          data-files-shut={filesShut ? "" : undefined}
          style={{ "--splat-studio-files": `${filesWidth}px` } as CSSProperties}
        >
          <FilesPanel
            key={game.name}
            game={game.name}
            entries={game.entries}
            more={game.more}
            plan={plan}
            view={view}
            isShut={filesShut}
            picked={picked}
            open={turned}
            unsaved={unsaved}
            said={said}
            changes={changes}
            onView={(view) => set({ view })}
            onShut={(filesShut) => set({ filesShut })}
            onTurn={(id, isOpen) =>
              setTurned((now) => {
                const next = new Set(now);
                if (isOpen) next.add(id);
                else next.delete(id);
                return next;
              })
            }
            onPick={(id) => {
              setPicked(id);
              setSaid("");
            }}
            onDropped={(files, folder) => void importDropped(files, folder)}
            onExport={(path) => void exportRow(path)}
            onOpen={(path) => void openRow(path)}
            onNew={() => setDialog("new")}
            onMenu={setMenu}
            testItem={testItem}
          />
          {filesShut ? null : (
            <SideHandle
              label="Make the files wider or narrower"
              least={200}
              most={500}
              side={filesSide}
            />
          )}
          <div className="splat-studio-work">
            <div
              className="splat-studio-tabs"
              onContextMenu={onTabMenu}
              // (Not when the arrow keys move along the tabs.)
              onClick={(event) => {
                const { open: path } = workRef.current;
                if (path && (event.target as Element).closest('[role="tab"]'))
                  setPlace({ path });
              }}
            >
              <Tabs
                label="Open files"
                panel={panelId}
                tabs={work.tabs.map((path, at) => ({
                  id: path,
                  name: names[at]!,
                  dot: unsaved.has(path) ? "not saved yet" : undefined,
                }))}
                open={work.open}
                onOpen={(path) => void open(path)}
                onClose={(path) => {
                  changeWork((now) => desk.close(now, path));
                  const { open } = workRef.current;
                  if (open) reveal(open);
                }}
              />
            </div>
            <div
              className="splat-studio-split"
              style={{
                gridTemplateRows: shared(terminalShare, "80px"),
              }}
            >
              <div
                className="splat-studio-front"
                style={
                  { "--splat-studio-side": `${sideWidth}px` } as CSSProperties
                }
                id={panelId}
                role="tabpanel"
                aria-label={work.open ?? "No file is open"}
              >
                {notice ? (
                  <div className="splat-studio-bar" role="alert">
                    <p>{notice}</p>
                    <Button onClick={() => setNotice("")}>OK</Button>
                  </div>
                ) : null}
                {openFile?.conflict ? (
                  <div className="splat-studio-bar" role="alert">
                    <p>This file was changed outside {boot.name}.</p>
                    <Button onClick={() => void save(work.open!, true)}>
                      Keep mine
                    </Button>
                    <Button onClick={() => void takeOther(work.open!)}>
                      Load the other one
                    </Button>
                  </div>
                ) : null}
                {design !== null && design !== "addon" ? (
                  <div
                    className="splat-studio-as"
                    role="group"
                    aria-label="How to show this file"
                  >
                    <Button
                      pressed={isDesign}
                      onClick={() => setShownAs("design")}
                    >
                      Design
                    </Button>
                    <Button
                      pressed={!isDesign}
                      onClick={() => {
                        setShownAs("code");
                        setPlace({ path: work.open! });
                      }}
                    >
                      Code
                    </Button>
                  </div>
                ) : null}
                {openFile && isDesign && mapLevel && mapShown ? (
                  <LevelEditor
                    key={`${game.name}/${work.open}`}
                    path={work.open!}
                    text={openFile.text}
                    level={mapLevel.name}
                    {...mapShown}
                    mark={imports}
                    onChange={changeMap}
                    made={made}
                    onOpen={(path) => void open(path, {})}
                    side={side}
                  />
                ) : null}
                {openFile && isDesign && design === "window" ? (
                  <WindowEditor
                    text={openFile.text}
                    game={game.name}
                    pictures={icons}
                    onChange={(text) => editor.current?.type(text)}
                    side={side}
                  />
                ) : null}
                {openFile && design === "addon" ? (
                  <AddonView
                    key={`${game.name}/${work.open}`}
                    addon={work.open!}
                    json={openFile.text}
                  />
                ) : null}
                {openFile ? (
                  <Editor
                    key={game.name}
                    ref={editor}
                    isHidden={isDesign}
                    id={openFile.id}
                    path={work.open!}
                    text={openFile.text}
                    hasWindow={plan.window !== undefined}
                    open={openIds}
                    hint={hintId}
                    place={place}
                    onType={(text) =>
                      changeWork((now) =>
                        now.open === null
                          ? now
                          : desk.type(now, now.open, text),
                      )
                    }
                  />
                ) : (
                  <p className="splat-studio-empty">
                    Pick a file on the left to open it.
                  </p>
                )}
                <span id={hintId} className="splat-hidden">
                  To leave the editor with the keyboard, press Escape and then
                  Tab.
                </span>
              </div>
              <Handle
                label="Make the Terminal taller or shorter"
                share={terminalShare}
                least={0.1}
                most={0.85}
                onShare={(terminalShare) =>
                  setSettings((now) => ({ ...now, terminalShare }))
                }
                onDone={() => set({ terminalShare })}
              />
              <div
                className="splat-studio-told"
                style={{
                  gridTemplateColumns: shared(buildShare, "min(165px, 45%)"),
                }}
              >
                <TerminalPanel
                  terminal={terminal}
                  onClear={() => changeTerminal(cleared)}
                  onAnswer={() => void backend.showAnswer().catch(() => {})}
                  linkTo={linkTo}
                />
                <Handle
                  label="Make Build wider or narrower"
                  isBeside
                  share={buildShare}
                  least={0.15}
                  most={0.85}
                  onShare={(buildShare) =>
                    setSettings((now) => ({ ...now, buildShare }))
                  }
                  onDone={() => set({ buildShare })}
                />
                <BuildPanel build={build} linkTo={linkTo} />
              </div>
            </div>
          </div>
        </main>
      ) : boot.problem !== undefined ? (
        <main className="splat-studio-start">
          <p>{boot.problem}</p>
          <p className="splat-studio-path">{boot.gamesFolder}</p>
          <Button look="main" onClick={retry}>
            Try again
          </Button>
        </main>
      ) : boot.game ? null : (
        <main className="splat-studio-start">
          <p>Make a new game, or open one you have.</p>
          <div>
            <Button look="main" onClick={() => setDialog("new game")}>
              New game
            </Button>
            <Button onClick={() => setDialog("open")}>Open a game</Button>
          </div>
        </main>
      )}

      {asked ? (
        <ImportDialog
          asked={asked}
          folder={asked.folder}
          onSettle={asked.settle}
        />
      ) : null}
      {dialog === "about" ? (
        <AboutDialog
          name={boot.name}
          version={boot.version}
          onClose={() => setDialog(null)}
        />
      ) : dialog === "new" && game ? (
        <NewDialog
          levels={levelsOf(plan, game.entries)}
          level={
            levelsOf(plan, game.entries).find(
              ({ folder }) =>
                picked === folder || picked?.startsWith(`${folder}/`),
            )?.folder
          }
          hasHero={plan.hero.file !== undefined}
          hasWindow={plan.window !== undefined}
          onMake={make}
          onClose={() => setDialog(null)}
        />
      ) : dialog === "open" || dialog === "new game" ? (
        <GamesDialog
          isNew={dialog === "new game"}
          current={game?.name}
          onWant={want}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {menu ? <Menu {...menu} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

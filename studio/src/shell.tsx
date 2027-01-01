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
  type MouseEvent,
} from "react";
import {
  faAlignLeft,
  faCheck,
  faCircleInfo,
  faFileImport,
  faFloppyDisk,
  faFolderOpen,
  faPlay,
  faStop,
} from "@fortawesome/free-solid-svg-icons";
import { isScriptWindowIcon } from "@splatlabsgames/splat-script";
import { Button, FrameButton, Tabs } from "@splatlabsgames/ui";

import { AboutDialog } from "./about-dialog";
import { AddonDialog } from "./addon-dialog";
import {
  backend,
  Refused,
  type Boot,
  type Entry,
  type Game,
  type Imported,
  type Settings,
  type Settle,
  type StudioEvent,
  type Taken,
} from "./backend";
import { Editor, type EditorHandle, type Place } from "./editor";
import { FilesPanel, menuPlace, type Changes } from "./files-panel";
import {
  around,
  fileRows,
  gameRows,
  levelsOf,
  openAtFirst,
  planOf,
  tabNames,
  windowPath,
} from "./game-tree";
import { GamesDialog, type Wanted } from "./games-dialog";
import { Handle } from "./handle";
import { Menu, type MenuAt } from "./menu";
import { newPath, newText, type Thing } from "./names";
import { NewDialog } from "./new-dialog";
import { after, cleared, QUIET, type Terminal } from "./terminal";
import { TerminalPanel } from "./terminal-panel";
import { WindowEditor } from "./window-editor";
import * as desk from "./workspace";
import type { Workspace } from "./workspace";

/** How long after the last key what isn't saved is kept. */
/** Where the system's own menu has Cut, Copy and Paste. */
const OWN_MENU = ".cm-content, input";
const KEEP_AFTER = 250;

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
  const [settings, setSettings] = useState(boot.settings);
  const [dialog, setDialog] = useState<
    "open" | "new game" | "new" | "about" | null
  >(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  /** Something went wrong. */
  const [notice, setNotice] = useState("");
  /** What became of the addons that were imported, for the Files panel. */
  const [said, setSaid] = useState("");
  const [isImporting, importingRef, changeImporting] = useLatest(false);
  /** The game has an addon of that name, and the kid says what to do. */
  const [asked, setAsked] = useState<
    (Taken & { settle: (how: Settle) => void }) | null
  >(null);
  /** Run, Test or Format was pressed, and nothing is told of it yet. */
  const [isStarting, setIsStarting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [place, setPlace] = useState<Place | null>(null);
  /** How the window's script is shown: as a form, or as its words. */
  const [windowAs, setWindowAs] = useState<"design" | "code">("design");
  const editor = useRef<EditorHandle>(null);
  const panelId = useId();
  const hintId = useId();

  const { view, filesShut, terminalShare } = settings;
  const plan = useMemo(() => planOf(game?.entries ?? []), [game]);
  const unsaved = useMemo(() => new Set(desk.unsavedIn(work)), [work]);
  const openIds = useMemo(
    () => new Set([...work.files.values()].map(({ id }) => id)),
    [work],
  );
  const names = tabNames(work.tabs);
  const openFile = work.open === null ? undefined : work.files.get(work.open);
  const windowFile = windowPath(plan);
  const isDesign =
    openFile !== undefined && work.open === windowFile && windowAs === "design";
  const icons = useMemo(
    () =>
      (game?.entries ?? [])
        .filter(
          ({ kind, path }) => kind === "picture" && isScriptWindowIcon(path),
        )
        .map(({ path }) => path),
    [game],
  );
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
      changeGame(() => ({ name, entries, more }));
      changeWork(() => at);
      setPicked(at.open);
      setTurned(openAtFirst(planOf(entries), entries));
      setNotice("");
      setSaid("");
    },
    [changeGame, changeWork],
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
  const goTo = useCallback(
    (path: string, line: number) => {
      // A line is in the words, which the form doesn't show.
      if (path === windowPath(planOf(gameRef.current?.entries ?? [])))
        setWindowAs("code");
      void open(path, { line });
    },
    [gameRef, open],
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
      } catch (error) {
        setNotice(wordsOf(error));
      }
    },
    [changeWork, gameRef, list, workRef],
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
      setNotice("");
      if (file.saved === null) await list();
      return true;
    } catch (error) {
      if (error instanceof Refused && error.conflict)
        changeWork((now) => desk.pick(desk.conflicted(now, path), path));
      else setNotice(wordsOf(error));
      return false;
    }
  };
  const saveOpen = () => {
    if (workRef.current.open !== null) void save(workRef.current.open);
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
      const why = await alter(async () => {
        await backend.rename(from, to);
        changeWork((now) => desk.moved(now, from, to));
        setTurned(
          (now) =>
            new Set(
              [...now].map((id) =>
                id === from || id.startsWith(`${from}/`)
                  ? to + id.slice(from.length)
                  : id,
              ),
            ),
        );
      });
      if (why === null) reveal(to);
      return why;
    },
    remove: async (path) => {
      const why = await alter(async () => {
        await backend.remove(path);
        changeWork((now) => desk.removed(now, path));
      });
      if (why === null) setPicked(workRef.current.open);
      return why;
    },
  };
  const make = async (what: Thing, typed: string, level: string) => {
    const why = await create(
      newPath(what, typed, level),
      newText(what, typed, gameRef.current!.name),
    );
    if (why === null) setDialog(null);
    return why;
  };

  /* ---- Addons ---- */

  /** Imports addons, one after another. Each is how to hand one to Go. */
  const importAll = async (all: ((game: string) => Promise<Imported>)[]) => {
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
          const { taken, free, name } = got;
          const how = await new Promise<Settle>((settle) =>
            setAsked({ taken, free, name, settle }),
          );
          setAsked(null);
          got = await backend.settleAddon(how);
        }
        if (!("folder" in got)) continue;
        last = got.folder;
        done.push(
          `Imported ${got.name} into ${got.folder}.`,
          ...(got.warnings ?? []),
        );
      } catch (error) {
        const why = wordsOf(error);
        if (!wrong.includes(why)) wrong.push(why);
      }
    }
    changeImporting(() => false);
    if (wrong.length) setNotice(wrong.join(" "));
    if (gameRef.current?.name !== game) return;
    if (last !== undefined) {
      await look();
      set({ filesShut: false });
      reveal(last);
    }
    setSaid(done.join(" "));
  };
  const importAddon = () => void importAll([backend.chooseAddon]);
  const importDropped = async (files: File[]) => {
    if (files.length)
      return importAll(
        files.map((file) => (game) => backend.dropAddon(game, file)),
      );
    const names = await backend.dropped().catch(() => []);
    if (names.length)
      return importAll(
        names.map((name, at) => (game) => backend.takeAddon(game, name, at)),
      );
    setNotice("That can't be dropped here. Press Import, and pick the addon.");
  };

  /* ---- Run, Stop, Test and Format ---- */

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
      // The form has no undo of its own: the file's is in the code box.
      if (
        isDesign &&
        !isBoxed &&
        isCommand &&
        !event.altKey &&
        (key === "z" || key === "y")
      ) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) editor.current?.redo();
        else editor.current?.undo();
        return;
      }
      if (!isSave && !isLoad && key !== "f5") return;
      event.preventDefault();
      if (isBoxed || event.repeat || isLoad) return;
      if (isSave) saveOpen();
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
    const refuse = (event: Event) => event.preventDefault();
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
    // A file that is dropped would take the page's place.
    addEventListener("dragover", refuse);
    addEventListener("drop", refuse);
    addEventListener("contextmenu", contextmenu, true);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("pointerdown", pointer, true);
      removeEventListener("focus", focus);
      removeEventListener("blur", blur);
      removeEventListener("pagehide", blur);
      removeEventListener("dragover", refuse);
      removeEventListener("drop", refuse);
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
  const isSaved = !work.open || !unsaved.has(work.open);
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
            onClick={saveOpen}
          >
            Save
          </FrameButton>
          <FrameButton
            icon={faFileImport}
            disabled={!game || isImporting}
            title={noGame ?? "Import an addon from Splat Labs"}
            onClick={importAddon}
          >
            Import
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
        <main className="splat-studio-main">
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
            onDropped={(files) => void importDropped(files)}
            onOpen={(path) => {
              if (path === windowFile)
                setWindowAs(view === "game" ? "design" : "code");
              void open(path, {});
            }}
            onNew={() => setDialog("new")}
            onMenu={setMenu}
            testItem={testItem}
          />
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
                gridTemplateRows: `minmax(80px, ${1 - terminalShare}fr) auto minmax(80px, ${terminalShare}fr)`,
              }}
            >
              <div
                className="splat-studio-front"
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
                {openFile && work.open === windowFile ? (
                  <div
                    className="splat-studio-as"
                    role="group"
                    aria-label="How to show the window"
                  >
                    <Button
                      pressed={isDesign}
                      onClick={() => setWindowAs("design")}
                    >
                      Design
                    </Button>
                    <Button
                      pressed={!isDesign}
                      onClick={() => {
                        setWindowAs("code");
                        setPlace({ path: work.open! });
                      }}
                    >
                      Code
                    </Button>
                  </div>
                ) : null}
                {openFile && isDesign ? (
                  <WindowEditor
                    text={openFile.text}
                    game={game.name}
                    pictures={icons}
                    onChange={(text) => editor.current?.type(text)}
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
              <TerminalPanel
                terminal={terminal}
                onClear={() => changeTerminal(cleared)}
                onAnswer={() => void backend.showAnswer().catch(() => {})}
                goTo={goTo}
              />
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

      {asked ? <AddonDialog asked={asked} onSettle={asked.settle} /> : null}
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

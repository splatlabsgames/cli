import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";
import {
  faChevronLeft,
  faFile,
  faFileLines,
  faMap,
  faFolderTree,
  faImage,
  faPuzzlePiece,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Button, Tree, type TreeItem } from "@splatlabsgames/ui";

import type { Plan } from "../../packages/game-core/src/folder";
import type { Entry, Settings } from "./backend";
import {
  canExport,
  dropFolder,
  fileRows,
  gameRows,
  isPath,
  showing,
  TOP,
  type Row,
} from "./game-tree";
import { hasFiles } from "./drops";
import type { MenuAt, MenuItem } from "./menu";
import { fileName } from "./names";

/** The row of something new. No path has a "?" in it. */
const NEW = "?new";

/** What is being named: something new in a folder, or something there. */
type Naming = { problem?: string } & (
  { path: string } | { folder: string; kind: "file" | "folder" }
);

/**
 * The folder that would get a file that is held over the tree: "" for the
 * game's own. `box` is round its rows, and that one has the whole tree.
 */
type Held = { folder: string; box?: { top: number; height: number } };

/** Changes to the files. Each gives why it couldn't be done, if it couldn't. */
export type Changes = {
  create: (path: string) => Promise<string | null>;
  mkdir: (path: string) => Promise<string | null>;
  rename: (from: string, to: string) => Promise<string | null>;
  remove: (path: string) => Promise<string | null>;
};

const folderOf = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const inside = (folder: string, name: string) =>
  folder ? `${folder}/${name}` : name;

const ICONS = {
  addon: faPuzzlePiece,
  map: faMap,
  picture: faImage,
  text: faFile,
  script: faFileLines,
  // (The tree draws a folder with things in it itself.)
  folder: faFileLines,
};

const items = (
  rows: readonly Row[],
  unsaved: ReadonlySet<string>,
): TreeItem[] =>
  rows.map((row) => ({
    id: row.id,
    name: unsaved.has(row.id) ? `${row.name} •` : row.name,
    icon: ICONS[row.kind],
    items: row.items && items(row.items, unsaved),
  }));

/** The rows with a nameless one at the top of a folder. */
const withNew = (rows: TreeItem[], id: string, isFolder: boolean): TreeItem[] =>
  rows.map((row) =>
    row.id === id
      ? {
          ...row,
          items: [
            { id: NEW, name: "", items: isFolder ? [] : undefined },
            ...(row.items ?? []),
          ],
        }
      : { ...row, items: row.items && withNew([...row.items], id, isFolder) },
  );

/** Where a menu goes: at the mouse, or at what has the focus. */
export function menuPlace(event: MouseEvent, at: Element) {
  if (event.clientX || event.clientY)
    return { x: event.clientX, y: event.clientY };
  const { left, bottom } = at.getBoundingClientRect();
  return { x: left + 24, y: bottom };
}

export function FilesPanel({
  game,
  entries,
  more,
  plan,
  view,
  isShut,
  picked,
  open,
  unsaved,
  said,
  changes,
  onView,
  onShut,
  onTurn,
  onPick,
  onOpen,
  onNew,
  onMenu,
  onDropped,
  onExport,
  testItem,
}: {
  game: string;
  entries: readonly Entry[];
  /** There are more files than are listed. */
  more: boolean;
  plan: Plan;
  view: Settings["view"];
  isShut: boolean;
  /** The id of a row. */
  picked: string | null;
  /** The ids of the folders and groups that are open. */
  open: ReadonlySet<string>;
  unsaved: ReadonlySet<string>;
  /** What was just done here, or "". */
  said: string;
  changes: Changes;
  onView: (view: Settings["view"]) => void;
  onShut: (isShut: boolean) => void;
  onTurn: (id: string, isOpen: boolean) => void;
  onPick: (id: string) => void;
  /** A file that can be opened was picked. */
  onOpen: (path: string) => void;
  /** Something new for the game is wanted, in game view. */
  onNew: () => void;
  onMenu: (menu: MenuAt) => void;
  /**
   * Files were dropped on a folder, "" for the game's own. There are none
   * where the page doesn't get them.
   */
  onDropped: (files: File[], folder: string) => void;
  /** An addon or a picture is to go somewhere else too. */
  onExport: (path: string) => void;
  /** What tests a script, for its menu. */
  testItem: (path: string) => MenuItem;
}) {
  const bodyId = useId();
  const [naming, setNaming] = useState<Naming | null>(null);
  /** The path whose Delete button was pressed once. */
  const [asking, setAsking] = useState<string | null>(null);
  const [refused, setRefused] = useState("");
  /** The folder that gets what is held over the tree, and where it shows. */
  const [held, setHeld] = useState<Held | null>(null);
  /** How many parts of the tree a dragged file is in, one in another. */
  const over = useRef(0);
  const treeRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  /** The button just pressed goes away, so the focus goes to its twin. */
  const isTurned = useRef(false);
  useEffect(() => {
    if (!isTurned.current) return;
    isTurned.current = false;
    (isShut ? showRef : hideRef).current?.focus();
  }, [isShut]);
  const turn = (shut: boolean) => {
    isTurned.current = true;
    onShut(shut);
  };
  // The picked row is brought into sight.
  useEffect(() => {
    treeRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [picked, view]);

  const isFiles = view === "file";
  const rows = isFiles ? fileRows(game, entries) : gameRows(plan, entries);
  const entry = entries.find(({ path }) => path === picked);
  /** Where something new goes: the picked folder, or the picked file's. */
  const folder = !entry
    ? ""
    : entry.kind === "folder"
      ? entry.path
      : folderOf(entry.path);
  const isNew = naming !== null && "kind" in naming;
  const named = items(rows, unsaved);
  const drawn = isNew
    ? withNew(named, naming.folder || TOP, naming.kind === "folder")
    : named;
  const isSure = entry !== undefined && asking === entry.path;

  const pick = (id: string) => {
    setAsking(null);
    setRefused("");
    onPick(id);
    const kind = entries.find(({ path }) => path === id)?.kind;
    const row = showing(rows, open).find((row) => row.id === id);
    // A level's map is there to open before its file is.
    if (
      kind === "script" ||
      kind === "text" ||
      kind === "addon" ||
      row?.kind === "map"
    )
      onOpen(id);
    else if (kind === "picture") setRefused("Pictures can't be opened here.");
  };
  const startNew = (kind: "file" | "folder") => {
    onTurn(folder || TOP, true);
    setRefused("");
    setNaming({ folder, kind });
  };
  const startRename = (path: string) => {
    setRefused("");
    setNaming({ path });
  };
  const name = async (typed: string) => {
    if (!naming) return;
    let problem;
    if ("path" in naming) {
      const { path } = naming;
      const isFolder =
        entries.find((each) => each.path === path)?.kind === "folder";
      const to = isFolder ? typed.trim() : fileName(typed);
      problem = await changes.rename(path, inside(folderOf(path), to));
    } else if (naming.kind === "folder")
      problem = await changes.mkdir(inside(naming.folder, typed.trim()));
    else problem = await changes.create(inside(naming.folder, fileName(typed)));
    setNaming(problem === null ? null : { ...naming, problem });
  };
  const remove = async () => {
    if (!entry) return;
    if (!isSure) return setAsking(entry.path);
    setAsking(null);
    setRefused((await changes.remove(entry.path)) ?? "");
  };

  const refusal = naming?.problem;
  useEffect(() => {
    // Why a name can't be is under its row, and that may be the last in sight.
    if (refusal)
      treeRef.current
        ?.querySelector("input")
        ?.closest('[role="treeitem"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [refusal]);

  const onContextMenu = (event: MouseEvent) => {
    const row = (event.target as Element).closest('[role="treeitem"]');
    if (!row || naming) return;
    const at = [
      ...event.currentTarget.querySelectorAll('[role="treeitem"]'),
    ].indexOf(row);
    // The tree draws its rows in this order.
    const shown = showing(rows, open)[at]!;
    const { id, name, kind } = shown;
    const menu: MenuItem[] = [];
    if (kind === "script") menu.push(testItem(id));
    if (canExport(shown, entries))
      menu.push({
        name: "Export",
        onPick: () => {
          setRefused("");
          onExport(id);
        },
      });
    if (isFiles && isPath(id))
      menu.push(
        { name: "Rename", onPick: () => startRename(id) },
        {
          name: "Delete",
          onPick: () => {
            // It is asked once more, on the button.
            toolsRef.current
              ?.querySelector<HTMLElement>("[data-delete]")
              ?.focus();
            setAsking(id);
          },
        },
      );
    if (!menu.length) return;
    onPick(id);
    onMenu({ ...menuPlace(event, row), label: name, items: menu });
  };

  const isFile = ({ dataTransfer: { types } }: DragEvent) => hasFiles(types);
  /** The folder that would get what is over the tree, and where it shows. */
  const heldAt = ({ currentTarget: tree, target }: DragEvent): Held => {
    // The tree draws its rows in this order.
    const nodes = [...tree.querySelectorAll('[role="treeitem"]')];
    const shown = showing(drawn, open);
    const row = (target as Element).closest('[role="treeitem"]');
    const folder =
      dropFolder(drawn, row ? shown[nodes.indexOf(row)]?.id : undefined) ?? "";
    const at = shown.findIndex(({ id }) => id === folder);
    const first = nodes[at];
    if (!first) return { folder };
    const last = nodes[at + showing([shown[at]!], open).length - 1] ?? first;
    const { top } = first.getBoundingClientRect();
    return {
      folder,
      box: {
        top: top - tree.getBoundingClientRect().top + tree.scrollTop,
        height: last.getBoundingClientRect().bottom - top,
      },
    };
  };
  const dropping = {
    onDragEnter: (event: DragEvent) => {
      if (isFile(event)) over.current += 1;
    },
    onDragLeave: (event: DragEvent) => {
      if (!isFile(event)) return;
      over.current = Math.max(0, over.current - 1);
      if (!over.current) setHeld(null);
    },
    onDragOver: (event: DragEvent) => {
      if (!isFile(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      const next = heldAt(event);
      setHeld((now) =>
        now?.folder === next.folder &&
        now.box?.top === next.box?.top &&
        now.box?.height === next.box?.height
          ? now
          : next,
      );
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      over.current = 0;
      setHeld(null);
      if (!isFile(event)) return;
      setRefused("");
      onDropped([...event.dataTransfer.files], heldAt(event).folder);
    },
  };

  const count = entry
    ? entries.filter(
        ({ path, kind }) =>
          kind !== "folder" && path.startsWith(`${entry.path}/`),
      ).length
    : 0;
  const problems = plan.problems.filter(
    ({ path }) => path === "" || path === picked,
  );

  if (isShut)
    return (
      <div className="splat-studio-rail">
        <button
          ref={showRef}
          type="button"
          className="splat-studio-icon-button"
          aria-label="Show the files"
          title="Show the files"
          onClick={() => turn(false)}
        >
          <FontAwesomeIcon icon={faFolderTree} aria-hidden="true" />
        </button>
      </div>
    );
  return (
    <section className="splat-drawer splat-studio-files" aria-label="Files">
      <header className="splat-drawer-header">
        <button
          ref={hideRef}
          type="button"
          className="splat-drawer-toggle"
          aria-label="Hide the files"
          aria-expanded={true}
          aria-controls={bodyId}
          title="Hide the files"
          onClick={() => turn(true)}
        >
          <span className="splat-drawer-name">
            <span className="splat-drawer-icon" aria-hidden="true">
              <FontAwesomeIcon icon={faFolderTree} />
            </span>
            <span className="splat-drawer-title">Files</span>
          </span>
          <span className="splat-drawer-chevron" aria-hidden="true">
            <FontAwesomeIcon icon={faChevronLeft} />
          </span>
        </button>
      </header>
      <div className="splat-drawer-body" id={bodyId}>
        <div
          className="splat-studio-views"
          role="group"
          aria-label="How to show them"
        >
          <Button pressed={!isFiles} onClick={() => onView("game")}>
            Game
          </Button>
          <Button pressed={isFiles} onClick={() => onView("file")}>
            Files
          </Button>
        </div>
        <div className="splat-studio-tree-room">
          <div
            ref={treeRef}
            className="splat-studio-tree"
            data-over={held && !held.box ? "" : undefined}
            onContextMenu={onContextMenu}
            {...dropping}
          >
            <Tree
              label={isFiles ? "Folders and files" : "The parts of the game"}
              items={drawn}
              open={open}
              picked={picked}
              naming={
                naming && {
                  id: "path" in naming ? naming.path : NEW,
                  problem: naming.problem,
                }
              }
              onTurn={onTurn}
              onPick={pick}
              onName={(_, typed) => void name(typed)}
              onStopNaming={() => setNaming(null)}
            />
            {held?.box ? (
              <div className="splat-studio-drop" style={held.box} />
            ) : null}
          </div>
          {held ? (
            <p className="splat-studio-drop-name">
              {held.folder
                ? `Put it in ${held.folder}`
                : "Put it in the game's folder"}
            </p>
          ) : null}
        </div>
        {/* Over the buttons, which so stay under the pointer: Delete is pressed
            twice. */}
        <div className="splat-studio-notes" role="status">
          {isSure ? (
            <p>
              {entry.kind === "folder" && count
                ? `This deletes the folder "${nameOf(entry.path)}" and ${count === 1 ? "1 file" : `${count} files`} in it.`
                : `This deletes "${nameOf(entry.path)}".`}
            </p>
          ) : null}
          {said ? <p>{said}</p> : null}
          {refused ? <p className="splat-studio-bad">{refused}</p> : null}
          {problems.map(({ message }, at) => (
            <p key={at} className="splat-studio-bad">
              {message}
            </p>
          ))}
          {more ? <p>There are too many files to list them all.</p> : null}
        </div>
        {isFiles ? (
          <div
            ref={toolsRef}
            className="splat-studio-tools"
            role="group"
            aria-label="Change the files"
          >
            <Button onClick={() => startNew("file")}>New file</Button>
            <Button onClick={() => startNew("folder")}>New folder</Button>
            <Button disabled={!entry} onClick={() => startRename(entry!.path)}>
              Rename
            </Button>
            <Button
              data-delete=""
              look={isSure ? "danger" : "plain"}
              disabled={!entry}
              onBlur={() => setAsking(null)}
              onClick={() => void remove()}
            >
              {isSure ? "Sure? Delete" : "Delete"}
            </Button>
          </div>
        ) : (
          <div className="splat-studio-tools">
            <Button look="main" onClick={onNew}>
              New
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

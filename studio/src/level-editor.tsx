/**
 * A level as a map: what the game's window draws of it, beside a drawer of
 * the game's addons. Scenery is painted into the level's level.json. A thing
 * is put in a cell, and its own script says where it is (placed.ts). The
 * files stay what is true: every change here is a change to their words.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  SCRIPT_WINDOW_DIRECTIONS,
  type ScriptWindowDirection,
} from "@splatlabsgames/splat-script";
import { Button, PickList, Says, TextBox } from "@splatlabsgames/ui";

import { nameKey, type Look } from "../../host/src/drawn";
import {
  LEVEL_CELLS,
  levelText,
  readLevel,
  type Cell,
  type LevelMap,
} from "../../host/src/level";
import type { Picture, Shown } from "../../host/src/messages";
import { drawWindow, type Grid } from "../../window/src/draw";
import { pictureAt } from "./backend";
import { Dialog } from "./dialog";
import {
  cellAt,
  inCell,
  kindsIn,
  MOST_KINDS,
  painted,
  resized,
  withHero,
  type Layer,
} from "./level-edit";
import { movedTo, placeOf, THING_PLACED, type Place } from "./placed";

/** An addon of the game that has a picture, by its folder in `addons`. */
export type MapAddon = { folder: string; look: Look };
/** A thing of the level: its script's file, and the words in it. */
export type MapThing = { path: string; name: string; text: string };
/** A file's words after a change. */
export type Change = { path: string; text: string };

type Tool = "scenery" | "things" | "level";
const TOOLS: { tool: Tool; name: string }[] = [
  { tool: "scenery", name: "Scenery" },
  { tool: "things", name: "Things" },
  { tool: "level", name: "Level" },
];
const LAYERS: { layer: Layer; name: string }[] = [
  { layer: "ground", name: "Ground" },
  { layer: "top", name: "On top" },
];

/** How big a cell is drawn, in dots of the page. */
const CELL = { least: 12, most: 64 };
/** The room left round the map. */
const AROUND = 16;
/** How big a picture is in the drawer. */
const SMALL = 40;
const NO_WAY = "none";

const same = (one: Cell, other: Cell) =>
  one.column === other.column && one.row === other.row;

/** The game's pictures that are there to draw, by their file. */
function usePictures(files: readonly string[]) {
  const loaded = useRef(new Map<string, HTMLImageElement | null>());
  const [count, setCount] = useState(0);
  useEffect(() => {
    for (const file of files) {
      if (loaded.current.has(file)) continue;
      loaded.current.set(file, null);
      const picture = new Image();
      picture.onload = () => {
        loaded.current.set(file, picture);
        setCount((now) => now + 1);
      };
      picture.src = pictureAt(file);
    }
  }, [files]);
  return [
    (file: string) => loaded.current.get(file) ?? undefined,
    count,
  ] as const;
}

/** The first picture in an addon's file, made small. */
function Small({ file, size }: { file: string; size: Picture | undefined }) {
  if (!size) return null;
  const scale = Math.min(SMALL / size.width, SMALL / size.height);
  return (
    <span
      className="splat-studio-addon-picture"
      aria-hidden="true"
      style={{
        width: Math.round(size.width * scale),
        height: Math.round(size.height * scale),
        backgroundImage: `url("${pictureAt(file)}")`,
        backgroundSize: `auto ${Math.round(size.height * scale)}px`,
        imageRendering: size.smooth ? "auto" : "pixelated",
      }}
    />
  );
}

/** Asks what a new thing is called, and makes it. */
function NameDialog({
  onMake,
  onClose,
}: {
  /** Makes it, and gives why it couldn't, or null. */
  onMake: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const make = async () => {
    if (isBusy || !name.trim()) return;
    setIsBusy(true);
    const problem = await onMake(name);
    setIsBusy(false);
    if (problem === null) onClose();
    else setWhy(problem);
  };
  return (
    <Dialog title="New thing" onClose={onClose}>
      <label className="splat-studio-ask">
        What is it called?
        <TextBox
          label="What is it called?"
          value={name}
          most={60}
          takesTyping
          onType={(typed) => {
            setName(typed);
            setWhy("");
          }}
          onEnter={() => void make()}
        />
      </label>
      <Says good={why ? false : undefined}>{why}</Says>
      <div className="splat-studio-dialog-buttons">
        <Button
          look="main"
          disabled={isBusy || !name.trim()}
          onClick={() => void make()}
        >
          Make it
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
  );
}

/** How many cells a level has one way: a number, with one more and one less. */
function SizeBox({
  name,
  value,
  onSet,
}: {
  name: string;
  value: number;
  onSet: (value: number) => void;
}) {
  // What is typed shows until the level has another size than it had then.
  const [typed, setTyped] = useState({ text: String(value), over: value });
  const text = typed.over === value ? typed.text : String(value);
  const asked = Number(text.trim());
  const isGood =
    /^\d+$/.test(text.trim()) &&
    asked >= LEVEL_CELLS.min &&
    asked <= LEVEL_CELLS.max;
  return (
    <div className="splat-studio-field">
      <label>
        {name}
        <span className="splat-studio-size">
          <Button
            aria-label={`One ${name.toLowerCase().slice(0, -1)} less`}
            disabled={value <= LEVEL_CELLS.min}
            onClick={() => onSet(value - 1)}
          >
            −
          </Button>
          <TextBox
            label={name}
            value={text}
            letters={4}
            most={3}
            onType={(next) => setTyped({ text: next, over: value })}
            // Only then: a level of 1 on the way to 12 would lose its cells.
            onEnter={() => {
              if (isGood && asked !== value) onSet(asked);
            }}
          />
          <Button
            aria-label={`One ${name.toLowerCase().slice(0, -1)} more`}
            disabled={value >= LEVEL_CELLS.max}
            onClick={() => onSet(value + 1)}
          >
            +
          </Button>
        </span>
      </label>
      {isGood ? (
        asked === value ? null : (
          <small>Press Enter to change it.</small>
        )
      ) : (
        <small>
          From {LEVEL_CELLS.min} to {LEVEL_CELLS.max}.
        </small>
      )}
    </div>
  );
}

type Props = {
  /** The level's level.json: its file, and the words in it. */
  path: string;
  text: string;
  /** What the level is called. */
  level: string;
  /** How the game's window is laid out. */
  window: { columns: number; rows: number; tile: number; background: string };
  addons: readonly MapAddon[];
  /** How big each picture of the addons is, by its file. */
  sizes: Readonly<Record<string, Picture>>;
  /** What the hero's script says of how the hero looks. */
  hero: Place | undefined;
  things: readonly MapThing[];
  /** Changes files' words. All of one call is taken back by one Undo. */
  onChange: (changes: Change[]) => void;
  /** Makes a thing's script, and gives why it couldn't, or null. */
  onMake: (name: string, picture: string, cell: Cell) => Promise<string | null>;
  /** Opens a thing's script. */
  onOpen: (path: string) => void;
};

export function LevelEditor(props: Props) {
  const { text, level } = props;
  const read = useMemo(() => readLevel(text), [text]);
  if (!read.level)
    return (
      <div className="splat-studio-map-wrong" role="alert">
        <p>The map of {level} can't be shown. Press Code to fix its file:</p>
        <ul>
          {read.problems.map(({ message }) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      </div>
    );
  return <MapEditor {...props} saved={read.level} />;
}

function MapEditor({
  path,
  level,
  window: shape,
  addons,
  sizes,
  hero,
  things,
  onChange,
  onMake,
  onOpen,
  saved,
}: Props & { saved: LevelMap }) {
  const [tool, setTool] = useState<Tool>("scenery");
  const [layer, setLayer] = useState<Layer>("ground");
  /** What cells are painted with. Null rubs out, and undefined is nothing. */
  const [brush, setBrush] = useState<string | null>();
  /** The addon that the next thing is made of. */
  const [chosen, setChosen] = useState<string | null>(null);
  /** The thing that is picked, by its file. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The picked thing goes where the cursor goes, until it is put down. */
  const [isHeld, setIsHeld] = useState(false);
  const [cursor, setCursor] = useState<Cell>({ column: 1, row: 1 });
  const [isFocused, setIsFocused] = useState(false);
  /** The map while it is painted, before the file is changed. */
  const [stroke, setStroke] = useState<LevelMap | null>(null);
  /** A thing that the pointer drags, and the cell it is over. */
  const [carried, setCarried] = useState<{ path: string; at: Cell } | null>(
    null,
  );
  /** An addon that is dragged from the drawer, and the cell it is over. */
  const [ghost, setGhost] = useState<{ addon: string; at: Cell } | null>(null);
  const [asking, setAsking] = useState<{ addon: string; cell: Cell } | null>(
    null,
  );
  const [why, setWhy] = useState("");

  const roomRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grid = useRef<Grid | undefined>(undefined);
  // The newest of these, for two pointer events that come in one frame.
  const strokeRef = useRef<LevelMap | null>(null);
  const carriedRef = useRef<{ path: string; at: Cell } | null>(null);
  const dragged = useRef<{ addon: string } | null>(null);
  const skipClick = useRef(false);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const at = roomRef.current!;
    const look = () =>
      setRoom({ width: at.clientWidth, height: at.clientHeight });
    const watch = new ResizeObserver(look);
    watch.observe(at);
    look();
    return () => watch.disconnect();
  }, []);

  // Whether the map has the keys. React isn't told when a box that closes
  // gives them back, so the canvas is asked itself.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const focus = () => setIsFocused(true);
    const blur = () => {
      setIsFocused(false);
      setIsHeld(false);
    };
    canvas.addEventListener("focus", focus);
    canvas.addEventListener("blur", blur);
    return () => {
      canvas.removeEventListener("focus", focus);
      canvas.removeEventListener("blur", blur);
    };
  }, []);
  // Once a new thing has its name, or has none, the map has the keys again.
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !asking) canvasRef.current?.focus();
    wasAsking.current = asking !== null;
  }, [asking]);

  const map = stroke ?? saved;
  const files = useMemo(() => Object.keys(sizes).sort(), [sizes]);
  const [pictureOf, arrived] = usePictures(files);
  const looks = useMemo(
    () => new Map(addons.map(({ folder, look }) => [nameKey(folder), look])),
    [addons],
  );
  const lookOf = (name: string | undefined) =>
    name === undefined ? undefined : looks.get(nameKey(name));
  const fileOf = (place: Place | undefined) => {
    const look = lookOf(place?.picture);
    const way = place?.direction as ScriptWindowDirection | undefined;
    return look && ((way && look.facing[way]) ?? look.still);
  };
  const places = useMemo(
    () => things.map((thing) => ({ ...thing, place: placeOf(thing.text) })),
    [things],
  );
  const pickedThing = places.find((thing) => thing.path === picked);
  /** The things that are in a cell, each where it shows now. */
  const onMap = places.flatMap((thing) => {
    const { column, row } = thing.place;
    const at =
      carried?.path === thing.path
        ? carried.at
        : isHeld && picked === thing.path
          ? cursor
          : column !== undefined && row !== undefined
            ? { column, row }
            : undefined;
    return at ? [{ thing, at, file: fileOf(thing.place) }] : [];
  });
  const thingAt = (cell: Cell) =>
    onMap.findLast(
      ({ thing, at }) => same(at, cell) && !(isHeld && thing.path === picked),
    )?.thing;
  const aside = places.filter(
    ({ place }) =>
      place.isFixed || place.column === undefined || place.row === undefined,
  );

  // As big as there is room for, and no smaller than can be pressed.
  const cell = Math.max(
    CELL.least,
    Math.min(
      CELL.most,
      Math.floor((room.width - AROUND) / map.columns),
      Math.floor((room.height - AROUND) / map.rows),
    ),
  );
  const wide = cell * map.columns;
  const high = cell * map.rows;

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const dots = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(wide * dots));
    canvas.height = Math.max(1, Math.round(high * dots));
    const pen = canvas.getContext("2d")!;
    const heroFile = fileOf(hero);
    const shown: (Shown & { order: number })[] = [
      ...onMap.flatMap(({ at, file }) =>
        file === undefined ? [] : [{ ...at, picture: file, order: 0 }],
      ),
      ...(map.hero && heroFile !== undefined
        ? [{ ...map.hero, picture: heroFile, order: 1 }]
        : []),
      ...(ghost
        ? [
            {
              ...ghost.at,
              picture: lookOf(ghost.addon)?.still ?? "",
              order: 2,
            },
          ]
        : []),
    ].sort((one, other) => one.row - other.row || one.order - other.order);
    const key: Record<string, string> = {};
    for (const [character, name] of Object.entries(map.key)) {
      const look = lookOf(name);
      if (look) key[character] = look.still;
    }
    const at = drawWindow(
      pen,
      canvas.width,
      canvas.height,
      {
        columns: map.columns,
        rows: map.rows,
        tile: shape.tile,
        pictures: sizes,
      },
      {
        background: shape.background,
        level: { key, ground: map.ground, top: map.top },
        things: shown,
      },
      true,
      pictureOf,
    );
    grid.current = at;
    if (!at) return;
    const box = ({ column, row }: Cell) =>
      [
        Math.round(at.left + (column - 1) * at.cell),
        Math.round(at.top + (row - 1) * at.cell),
        Math.round(at.cell),
        Math.round(at.cell),
      ] as const;
    /** A cell whose picture the game doesn't have. */
    const unknown = (where: Cell) => {
      const [x, y, size] = box(where);
      pen.fillStyle = "rgba(255, 255, 255, 0.2)";
      pen.fillRect(x, y, size, size);
      pen.fillStyle = "#fff";
      pen.font = `bold ${Math.round(size * 0.6)}px sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText("?", x + size / 2, y + size / 2);
    };
    const ring = (where: Cell, color: string, inset = 0) => {
      const [x, y, size] = box(where);
      pen.lineWidth = Math.max(2, Math.round(2 * dots));
      pen.strokeStyle = color;
      pen.setLineDash([]);
      const edge = pen.lineWidth / 2 + inset * dots;
      pen.strokeRect(x + edge, y + edge, size - 2 * edge, size - 2 * edge);
    };
    for (const rows of [map.ground, map.top])
      for (const [row, line] of rows.entries())
        for (const [column, character] of [...line].entries())
          if (
            Object.hasOwn(map.key, character) &&
            !Object.hasOwn(key, character)
          )
            unknown({ column: column + 1, row: row + 1 });
    for (const { at: where, file } of onMap)
      if (file === undefined) unknown(where);
    if (map.hero && heroFile === undefined) unknown(map.hero);
    // The part of a bigger level that the game's window shows.
    if (map.columns > shape.columns || map.rows > shape.rows) {
      const right = Math.round(at.left + shape.columns * at.cell);
      const bottom = Math.round(at.top + shape.rows * at.cell);
      pen.fillStyle = "rgba(0, 0, 0, 0.45)";
      if (right < canvas.width)
        pen.fillRect(right, 0, canvas.width - right, canvas.height);
      if (bottom < canvas.height)
        pen.fillRect(
          0,
          bottom,
          Math.min(right, canvas.width),
          canvas.height - bottom,
        );
      pen.lineWidth = Math.max(2, Math.round(2 * dots));
      pen.strokeStyle = "#fff";
      pen.setLineDash([6 * dots, 4 * dots]);
      pen.strokeRect(
        at.left + pen.lineWidth / 2,
        at.top + pen.lineWidth / 2,
        Math.min(right, canvas.width) - at.left - pen.lineWidth,
        Math.min(bottom, canvas.height) - at.top - pen.lineWidth,
      );
      pen.setLineDash([]);
    }
    if (map.hero && tool === "level") ring(map.hero, "#ffd84a");
    const shownPicked = onMap.find(({ thing }) => thing.path === picked);
    if (shownPicked && tool === "things") ring(shownPicked.at, "#ffd84a");
    if (isFocused) {
      ring(cursor, "#000");
      ring(cursor, "#fff", 2);
    }
  });
  // (The effect has no list: it draws what this render has, and `arrived`
  // is only read so a picture that comes later draws it again.)
  void arrived;

  /** The cell that a pointer is over, if it is over one. */
  const cellOf = (event: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas || !grid.current) return undefined;
    const edges = canvas.getBoundingClientRect();
    const dots = canvas.width / edges.width;
    return cellAt(
      grid.current,
      map,
      (event.clientX - edges.left) * dots,
      (event.clientY - edges.top) * dots,
    );
  };

  const commit = (next: LevelMap | null) => {
    if (next === null)
      return setWhy(`A level can have ${MOST_KINDS} kinds of scenery.`);
    setWhy("");
    if (next !== saved) onChange([{ path, text: levelText(next) }]);
  };
  const move = (thing: (typeof places)[number], to: Cell) => {
    const { column, row } = thing.place;
    if (column === to.column && row === to.row) return;
    const next = thing.place.isFixed
      ? null
      : movedTo(thing.text, to.column, to.row);
    if (next === null)
      return setWhy(
        `The script of ${thing.name} says where it is, so it can't be moved here.`,
      );
    setWhy("");
    onChange([{ path: thing.path, text: next }]);
  };
  const paint = (on: LevelMap, cell: Cell) => {
    if (brush === undefined) {
      setWhy("Pick what to paint with first, in the drawer.");
      return on;
    }
    const next = painted(on, layer, cell, brush);
    if (next === null)
      setWhy(`A level can have ${MOST_KINDS} kinds of scenery.`);
    return next ?? on;
  };
  /** What pressing a cell does with the Things drawer open. */
  const pressThing = (cell: Cell, isKey: boolean) => {
    const thing = thingAt(cell);
    if (isHeld && pickedThing) {
      move(pickedThing, cell);
      setIsHeld(false);
    } else if (thing) {
      setPicked(thing.path);
      setChosen(null);
      setWhy("");
      if (thing.place.isFixed) return;
      if (isKey) setIsHeld(true);
      else {
        carriedRef.current = { path: thing.path, at: cell };
        setCarried(carriedRef.current);
      }
    } else if (chosen) setAsking({ addon: chosen, cell });
    else if (pickedThing && pickedThing.place.column === undefined)
      move(pickedThing, cell);
    else setPicked(null);
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const cell = cellOf(event);
    if (!cell) return;
    setCursor(cell);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === "scenery") {
      strokeRef.current = paint(saved, cell);
      setStroke(strokeRef.current);
    } else if (tool === "things") pressThing(cell, false);
    else commit(withHero(saved, cell));
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const cell = cellOf(event);
    if (!cell) return;
    if (strokeRef.current || carriedRef.current) setCursor(cell);
    if (strokeRef.current) {
      strokeRef.current = paint(strokeRef.current, cell);
      setStroke(strokeRef.current);
    } else if (carriedRef.current && !same(carriedRef.current.at, cell)) {
      carriedRef.current = { ...carriedRef.current, at: cell };
      setCarried(carriedRef.current);
    }
  };
  const onPointerUp = () => {
    if (strokeRef.current) commit(strokeRef.current);
    const { path: moved, at } = carriedRef.current ?? {};
    const thing = places.find((each) => each.path === moved);
    if (thing && at) move(thing, at);
    strokeRef.current = carriedRef.current = null;
    setStroke(null);
    setCarried(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key];
    if (step) {
      event.preventDefault();
      setCursor(({ column, row }) => ({
        column: Math.min(map.columns, Math.max(1, column + step[0]!)),
        row: Math.min(map.rows, Math.max(1, row + step[1]!)),
      }));
      return;
    }
    if (event.key === "Escape" && isHeld) {
      event.preventDefault();
      return setIsHeld(false);
    }
    const isPress = event.key === "Enter" || event.key === " ";
    const isRub = event.key === "Delete" || event.key === "Backspace";
    if ((!isPress && !isRub) || event.ctrlKey || event.metaKey || event.altKey)
      return;
    event.preventDefault();
    if (tool === "scenery")
      commit(
        isRub ? painted(saved, layer, cursor, null) : paint(saved, cursor),
      );
    else if (!isPress) return;
    else if (tool === "things") pressThing(cursor, true);
    else commit(withHero(saved, cursor));
  };

  /** Dragging an addon out of the drawer, onto a cell. */
  const drag = (addon: string) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragged.current = { addon };
    },
    onPointerMove: (event: PointerEvent) => {
      if (!dragged.current) return;
      const at = cellOf(event);
      setGhost((now) =>
        at ? (now && same(now.at, at) ? now : { addon, at }) : null,
      );
    },
    onPointerUp: (event: PointerEvent) => {
      const cell = dragged.current ? cellOf(event) : undefined;
      dragged.current = null;
      setGhost(null);
      if (!cell) return;
      // The press that ends on the map isn't one on the button.
      skipClick.current = true;
      setChosen(null);
      setAsking({ addon, cell });
    },
    onPointerCancel: () => {
      dragged.current = null;
      setGhost(null);
    },
  });

  const ground = inCell(map, "ground", cursor);
  const top = inCell(map, "top", cursor);
  const here = thingAt(cursor);
  const told = [
    `Column ${cursor.column}, row ${cursor.row}:`,
    `${ground ?? "nothing"} on the ground${top ? `, ${top} on top` : ""}.`,
    here ? `${here.name} is here.` : "",
    map.hero && same(map.hero, cursor) ? "The hero starts here." : "",
    isHeld && pickedThing
      ? `You are carrying ${pickedThing.name}. Press Enter to put it down.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const kinds = kindsIn(map);
  const way = pickedThing?.place.direction ?? NO_WAY;
  const none = (
    <p className="splat-studio-map-hint">
      This game has no pictures yet. Press Import to put in an addon from Splat
      Labs.
    </p>
  );

  return (
    <div className="splat-studio-design">
      <div className="splat-studio-form" aria-label={`The map of ${level}`}>
        <div
          className="splat-studio-as"
          role="group"
          aria-label="What to change on the map"
        >
          {TOOLS.map((each) => (
            <Button
              key={each.tool}
              pressed={tool === each.tool}
              onClick={() => {
                setTool(each.tool);
                setIsHeld(false);
                setWhy("");
              }}
            >
              {each.name}
            </Button>
          ))}
        </div>

        {tool === "scenery" ? (
          <>
            <div
              className="splat-studio-as"
              role="group"
              aria-label="Where to paint"
            >
              {LAYERS.map((each) => (
                <Button
                  key={each.layer}
                  pressed={layer === each.layer}
                  onClick={() => setLayer(each.layer)}
                >
                  {each.name}
                </Button>
              ))}
            </div>
            {addons.length ? (
              <div
                className="splat-studio-addons"
                role="group"
                aria-label="What to paint with"
              >
                {addons.map(({ folder, look }) => (
                  <button
                    key={folder}
                    type="button"
                    aria-pressed={brush === folder}
                    onClick={() => setBrush(folder)}
                  >
                    <Small file={look.still} size={sizes[look.still]} />
                    {folder}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={brush === null}
                  onClick={() => setBrush(null)}
                >
                  <span className="splat-studio-rubber" aria-hidden="true" />
                  Rub out
                </button>
              </div>
            ) : (
              none
            )}
            <p className="splat-studio-map-hint">
              Pick a picture, then press or drag on the map to paint with it.
            </p>
          </>
        ) : null}

        {tool === "things" ? (
          <>
            {addons.length ? (
              <div
                className="splat-studio-addons"
                role="group"
                aria-label="What to make a new thing of"
              >
                {addons.map(({ folder, look }) => (
                  <button
                    key={folder}
                    type="button"
                    aria-pressed={chosen === folder}
                    onClick={() => {
                      if (skipClick.current)
                        return void (skipClick.current = false);
                      setChosen((now) => (now === folder ? null : folder));
                      setPicked(null);
                      setIsHeld(false);
                    }}
                    {...drag(folder)}
                  >
                    <Small file={look.still} size={sizes[look.still]} />
                    {folder}
                  </button>
                ))}
              </div>
            ) : (
              none
            )}
            <p className="splat-studio-map-hint">
              Drag a picture onto the map to make a new thing. Drag a thing on
              the map to move it, and press it twice to open its script.
            </p>
            {pickedThing ? (
              <div className="splat-studio-picked">
                <strong>{pickedThing.name}</strong>
                <div className="splat-studio-field">
                  <label>
                    It faces
                    <PickList
                      label={`The way ${pickedThing.name} faces`}
                      value={way}
                      from={[NO_WAY, ...SCRIPT_WINDOW_DIRECTIONS]}
                      onPick={(value) => {
                        const next =
                          value === NO_WAY
                            ? THING_PLACED.remove(pickedThing.text, "direction")
                            : THING_PLACED.write(
                                pickedThing.text,
                                "direction",
                                value,
                              );
                        if (next === null)
                          return setWhy(
                            `The script of ${pickedThing.name} says which way it faces.`,
                          );
                        setWhy("");
                        if (next !== pickedThing.text)
                          onChange([{ path: pickedThing.path, text: next }]);
                      }}
                    />
                  </label>
                </div>
                <Button onClick={() => onOpen(pickedThing.path)}>
                  Open its script
                </Button>
              </div>
            ) : null}
            {aside.length ? (
              <div className="splat-studio-aside">
                <strong>Not on the map</strong>
                {aside.map((thing) => (
                  <div className="splat-studio-field" key={thing.path}>
                    <Button
                      pressed={picked === thing.path}
                      onClick={() => {
                        setPicked(thing.path);
                        setChosen(null);
                        setIsHeld(false);
                      }}
                    >
                      {thing.name}
                    </Button>
                    <small>
                      {thing.place.isFixed
                        ? "Its script says where it is."
                        : "Pick it, then press a cell to put it there."}
                    </small>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        {tool === "level" ? (
          <>
            <>
              <SizeBox
                name="Columns"
                value={saved.columns}
                onSet={(columns) => commit(resized(saved, columns, saved.rows))}
              />
              <SizeBox
                name="Rows"
                value={saved.rows}
                onSet={(rows) => commit(resized(saved, saved.columns, rows))}
              />
            </>
            {saved.columns > shape.columns || saved.rows > shape.rows ? (
              <p className="splat-studio-map-hint">
                The game's window shows {shape.columns} by {shape.rows} cells:
                the part inside the line.
              </p>
            ) : null}
            <div className="splat-studio-field">
              <strong>Where the hero starts</strong>
              <small>
                {saved.hero
                  ? `Column ${saved.hero.column}, row ${saved.hero.row}. Press a cell to move it.`
                  : "Nowhere yet. Press a cell to say where."}
              </small>
              {saved.hero ? (
                <Button onClick={() => commit(withHero(saved, undefined))}>
                  Take the start away
                </Button>
              ) : null}
            </div>
            <div className="splat-studio-field">
              <strong>Scenery in it</strong>
              {kinds.length ? (
                <ul className="splat-studio-kinds-in">
                  {kinds.map(({ character, name, count }) => (
                    <li key={character}>
                      {name}: {count} {count === 1 ? "cell" : "cells"}
                      {lookOf(name) ? "" : " (the game has no such addon)"}
                    </li>
                  ))}
                </ul>
              ) : (
                <small>None yet.</small>
              )}
            </div>
          </>
        ) : null}
        <Says good={why ? false : undefined}>{why}</Says>
      </div>

      <div className="splat-studio-map">
        <div className="splat-studio-map-room" ref={roomRef}>
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="application"
            aria-label={`The map of ${level}, ${map.columns} by ${map.rows} cells. The arrow keys move over it, and Enter presses a cell.`}
            style={{ width: wide, height: high }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={(event) => {
              const cell = cellOf(event);
              const thing =
                tool === "things" && cell ? thingAt(cell) : undefined;
              if (thing) onOpen(thing.path);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <p className="splat-studio-map-told" aria-live="polite">
          {told}
        </p>
      </div>
      {asking ? (
        <NameDialog
          onMake={(name) => onMake(name, asking.addon, asking.cell)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}

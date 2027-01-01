/**
 * A level as a map: what the game's window draws of it, beside boxes of what
 * can be put on it. Scenery is painted into the level's level.json, and so
 * are the game's own pictures, which are put anywhere, of any size, and
 * turned. A thing is put in a cell, and its own script says where it is
 * (placed.ts). The files stay what is true: every change here is a change to
 * their words.
 *
 * Over those boxes is one of settings: those of what is picked, if it has
 * any, and else the level's own.
 */
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  faCube,
  faEraser,
  faImage,
  faMap,
  faSliders,
  faTree,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import {
  SCRIPT_WINDOW_DIRECTIONS,
  type ScriptWindowDirection,
} from "@splatlabsgames/splat-script";
import { Button, PickList, Says, TextBox } from "@splatlabsgames/ui";

import { pictureLook, type Look } from "../../host/src/drawn";
import {
  IMAGE_WIDTH,
  isImageFile,
  LEVEL_CELLS,
  LEVEL_IMAGES,
  levelText,
  readLevel,
  turnOf,
  type Cell,
  type LevelImage,
  type LevelMap,
} from "../../host/src/level";
import type { Picture, Shown } from "../../host/src/messages";
import {
  folderOf,
  gameFiles,
  isAddonFile,
  pathFrom,
  pictureFile,
} from "../../host/src/picture-path";
import { drawWindow, ownSize, type Grid } from "../../window/src/draw";
import { pictureAt } from "./backend";
import { Box, useBoxes } from "./box";
import { SideHandle, type Side } from "./handle";
import { Dialog } from "./dialog";
import { shortNames } from "./game-tree";
import {
  cellAt,
  cornerOf,
  CORNERS,
  gripAt,
  imageAt,
  imageChanged,
  imageOrdered,
  inCell,
  isOver,
  kindsIn,
  MOST_KINDS,
  newImage,
  nextWidth,
  painted,
  resized,
  rubbed,
  sizedFrom,
  spotAt,
  spunTo,
  usualLayer,
  withHero,
  withImage,
  withoutImage,
  type Corner,
  type Grip,
  type Layer,
  type Spot,
} from "./level-edit";
import {
  itsPicture,
  noPicture,
  pictureWords,
  unsaidPicture,
  type ItsPicture,
  type MapLooks,
} from "./map-pictures";
import { HERO_PLACED, movedTo, placeOf, THING_PLACED } from "./placed";

/** An addon of the game that has a picture, by its file. */
export type MapAddon = { file: string; look: Look };
/** A thing of the level: its script's file, and the words in it. */
export type MapThing = {
  path: string;
  name: string;
  text: string;
  /** Its family's script, if it is in one. */
  family?: MapLooks;
};
/** A file's words after a change. */
export type Change = { path: string; text: string };

/** What can be put on a map. Each kind has a box of its own. */
type Tool = "scenery" | "images" | "things";
// In the order they are drawn, from the ground up.
const TOOLS: { tool: Tool; name: string; icon: IconDefinition }[] = [
  { tool: "scenery", name: "Scenery", icon: faTree },
  { tool: "images", name: "Images", icon: faImage },
  { tool: "things", name: "Things", icon: faCube },
];
/** The box of settings is what is picked's, or else the level's. */
type BoxName = Tool | "settings" | "level";
const LAYERS: { layer: Layer; name: string }[] = [
  { layer: "ground", name: "On the ground" },
  { layer: "top", name: "On top" },
];
const NO_BOX = "Open Scenery, Images or Things first.";

/** How big a cell is drawn, in dots of the page. */
const CELL = { least: 12, most: 64 };
/** The room left round the map. */
const AROUND = 16;
/** How big a picture is in the drawer. */
const SMALL = 40;
const NO_WAY = "none";
/** A picked image's corners, in dots of the page. */
const HANDLE = {
  /** How big the square on a corner is. */
  size: 10,
  /** How far past a corner the round mark is, which spins. */
  out: 18,
  /** How big that mark is. */
  mark: 10,
  /** How near a press has to be to either. */
  reach: 9,
  /** How far a press has to go before it moves an image. */
  slack: 3,
};
/** How far one press of [ or ] turns an image, in degrees. */
const TURN_STEP = 15;
/** How far an arrow key moves an image, in cells: and with Shift. */
const MOVE_STEP = { near: 0.25, far: 1 };
/** An image's turn after a press for more or less: a whole step. */
const nextTurn = (turn: number, way: 1 | -1) =>
  turnOf((Math.round(turn / TURN_STEP) + way) * TURN_STEP);
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const same = (one: Cell, other: Cell) =>
  one.column === other.column && one.row === other.row;

/**
 * The game's pictures that are there to draw, by their file. `mark` is
 * another number when a file may be another picture: all are asked for again,
 * and each shows as it was until it is there.
 */
function usePictures(files: readonly string[], mark: number) {
  // False: it can't be shown.
  const loaded = useRef(new Map<string, HTMLImageElement | false>());
  const asked = useRef(new Map<string, number>());
  const [count, setCount] = useState(0);
  useEffect(() => {
    for (const file of files) {
      if (asked.current.get(file) === mark) continue;
      asked.current.set(file, mark);
      const picture = new Image();
      const arrive = (got: HTMLImageElement | false) => () => {
        if (asked.current.get(file) !== mark) return;
        loaded.current.set(file, got);
        setCount((now) => now + 1);
      };
      picture.onload = arrive(picture);
      picture.onerror = arrive(false);
      picture.src = `${pictureAt(file)}?${mark}`;
    }
  }, [files, mark]);
  return [
    (file: string) => loaded.current.get(file) || undefined,
    (file: string) => loaded.current.get(file) === false,
    count,
  ] as const;
}

/** The picture of an addon, or one of the game's own, made small. */
function Small({
  file,
  size,
  mark,
  most = SMALL,
}: {
  file: string;
  /** How big an addon's first picture is, in its file. */
  size: Picture | undefined;
  mark: number;
  most?: number;
}) {
  // (A drag is the button's that it is in, and not the picture's own.)
  if (!size)
    return (
      <img
        src={`${pictureAt(file)}?${mark}`}
        alt=""
        draggable={false}
        loading="lazy"
        style={{ maxWidth: "100%", height: most, objectFit: "contain" }}
      />
    );
  const scale = Math.min(most / size.width, most / size.height);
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

/** A number that is typed, with a button for more and one for less. */
function NumberBox({
  name,
  value,
  least,
  most,
  isWhole = false,
  loops = false,
  less,
  more,
  next,
  onSet,
}: {
  name: string;
  value: number;
  least: number;
  most: number;
  /** Only whole numbers are taken. */
  isWhole?: boolean;
  /** Past the most comes the least again, as a turn does. */
  loops?: boolean;
  /** What the two buttons are called. */
  less: string;
  more: string;
  /** The number one press of a button gives: 1 is more, and -1 less. */
  next: (way: 1 | -1) => number;
  onSet: (value: number) => void;
}) {
  // What is typed shows until the number is another than it was then.
  const [typed, setTyped] = useState({ text: String(value), over: value });
  const text = typed.over === value ? typed.text : String(value);
  const asked = Number(text.trim());
  const isGood =
    (isWhole ? /^\d+$/ : /^\d+(\.\d+)?$/).test(text.trim()) &&
    asked >= least &&
    asked <= most;
  return (
    <div className="splat-studio-field">
      <label>
        {name}
        <span className="splat-studio-size">
          <Button
            aria-label={less}
            disabled={!loops && value <= least}
            onClick={() => onSet(next(-1))}
          >
            −
          </Button>
          <TextBox
            label={name}
            value={text}
            letters={isWhole ? 4 : 6}
            most={isWhole ? 3 : 6}
            onType={(now) => setTyped({ text: now, over: value })}
            // Only then: a level of 1 on the way to 12 would lose its cells.
            onEnter={() => {
              if (isGood && asked !== value) onSet(asked);
            }}
          />
          <Button
            aria-label={more}
            disabled={!loops && value >= most}
            onClick={() => onSet(next(1))}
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
          From {least} to {most}.
        </small>
      )}
    </div>
  );
}

/** A file's name that may have a folder in front: a new line begins there. */
function FileName({ name }: { name: string }) {
  return (
    <span>
      {name.split("/").map((part, at) => (
        <Fragment key={at}>
          {at ? "/" : null}
          {at ? <wbr /> : null}
          {part}
        </Fragment>
      ))}
    </span>
  );
}

/** How big a picture is in the box that one is picked from. */
const BIGGER = 56;

/** Shows pictures of the game's, and gives the one that is picked. */
function PictureDialog({
  title,
  hint,
  none,
  pictures,
  unsaid,
  now,
  names,
  sizes,
  mark,
  onPick,
  onClose,
}: {
  title: string;
  hint: string;
  /** What is said when there are none. */
  none: string;
  pictures: readonly MapAddon[];
  /** The one that shows when nothing is said, and what it is called. */
  unsaid?: { name: string; look: Look } | undefined;
  /** The file that is picked now. Null: the one for when nothing is said. */
  now?: string | null | undefined;
  /** What each file is called. */
  names: ReadonlyMap<string, string>;
  sizes: Props["sizes"];
  mark: number;
  /** Null is the one for when nothing is said. */
  onPick: (file: string | null) => void;
  onClose: () => void;
}) {
  const tile = (file: string | null, { still }: Look, name: string) => (
    <button
      key={file ?? ""}
      type="button"
      aria-pressed={now === undefined ? undefined : now === file}
      onClick={() => onPick(file)}
    >
      <Small file={still} size={sizes[still]} mark={mark} most={BIGGER} />
      <FileName name={name} />
    </button>
  );
  return (
    <Dialog title={title} onClose={onClose}>
      {pictures.length || unsaid ? (
        <>
          <p className="splat-studio-map-hint">{hint}</p>
          <div
            className="splat-studio-images"
            role="group"
            aria-label="The game's pictures"
          >
            {unsaid ? tile(null, unsaid.look, unsaid.name) : null}
            {pictures.map(({ file, look }) =>
              tile(file, look, names.get(file)!),
            )}
          </div>
        </>
      ) : (
        <p className="splat-studio-map-hint">{none}</p>
      )}
      <div className="splat-studio-dialog-buttons">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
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
  /** The files of all the game's addons: some may have no picture. */
  allAddons: readonly string[];
  /** Why each of those can't be shown, in a sentence, by its file. */
  unshown: Readonly<Record<string, string>>;
  /** How big each picture of the addons is, by its file. */
  sizes: Readonly<Record<string, Picture>>;
  /** The files of the game's own pictures. */
  images: readonly string[];
  /** Another number once a file of the game's may be another picture. */
  mark: number;
  /**
   * The hero's script, and what it says of how the hero looks. Null: the
   * game has none. Undefined: it isn't read yet.
   */
  hero: (MapLooks & { text: string }) | null | undefined;
  things: readonly MapThing[];
  /** Changes files' words. All of one call is taken back by one Undo. */
  onChange: (changes: Change[]) => void;
  /**
   * Makes the script of a thing that has a file for its picture, and gives
   * why it couldn't, or null.
   */
  onMake: (name: string, picture: string, cell: Cell) => Promise<string | null>;
  /** Opens a thing's script. */
  onOpen: (path: string) => void;
  /** How wide the boxes are, beside the map. */
  side: Side;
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
  allAddons,
  unshown,
  sizes,
  images,
  mark,
  hero,
  things,
  onChange,
  onMake,
  onOpen,
  side,
  saved,
}: Props & { saved: LevelMap }) {
  const [shut, turnBox] = useBoxes<BoxName>("map");
  /**
   * What a press on the map is for: the box that was last pressed in, or
   * erasing, which is no box's.
   */
  const [tool, setTool] = useState<Tool | "erase" | null>(
    () => TOOLS.find(({ tool }) => !shut.has(tool))?.tool ?? null,
  );
  /** The box that was worked in before erasing, to go back to. */
  const [before, setBefore] = useState<Tool | null>(null);
  /** The file of what cells are painted with, if anything. */
  const [brush, setBrush] = useState<string>();
  /** Where each file to paint with goes, from when it is first picked. */
  const [layers, setLayers] = useState<Readonly<Record<string, Layer>>>({});
  /** The next press on the map says where the hero starts. */
  const [isStarting, setIsStarting] = useState(false);
  /** The picture that the next thing is made of, by its file. */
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
  /** A picture that is dragged from the drawer, and the cell it is over. */
  const [ghost, setGhost] = useState<{ file: string; at: Cell } | null>(null);
  const [asking, setAsking] = useState<{ file: string; cell: Cell } | null>(
    null,
  );
  /** The image that is picked, by where it is in the level's list. */
  const [pickedImage, setPickedImage] = useState<number | null>(null);
  /**
   * A picture on its way to the map, by its path from the level, as an image
   * has it. Without a spot, it is at the cursor.
   */
  const [placing, setPlacing] = useState<{ file: string; at?: Spot } | null>(
    null,
  );
  const [isChoosing, setIsChoosing] = useState(false);
  /** Whose picture is being picked, in a box over the map. */
  const [picturing, setPicturing] = useState<"hero" | "thing" | null>(null);
  /** How the pointer looks over the map, with the Images drawer open. */
  const [pointer, setPointer] = useState("default");
  const [why, setWhy] = useState("");

  const formRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grid = useRef<Grid | undefined>(undefined);
  // The newest of these, for two pointer events that come in one frame.
  const strokeRef = useRef<LevelMap | null>(null);
  const carriedRef = useRef<{ path: string; at: Cell } | null>(null);
  const dragged = useRef<{ file: string } | null>(null);
  const skipClick = useRef(false);
  /** The image that the pointer has hold of, as it was, and what by. */
  const grip = useRef<{
    does: "move" | Grip["does"];
    corner?: Corner;
    at: number;
    from: Spot;
    image: LevelImage;
    isGoing: boolean;
  } | null>(null);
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
  // And so it has once a picture is picked, to be put down with Enter.
  const wasChoosing = useRef(false);
  useEffect(() => {
    if (wasChoosing.current && !isChoosing && placing)
      canvasRef.current?.focus();
    wasChoosing.current = isChoosing;
  }, [isChoosing, placing]);

  const map = stroke ?? saved;
  const onLevel: readonly LevelImage[] = map.images ?? [];
  /** The level's folder: every path in its level.json starts from there. */
  const folder = folderOf(path);
  const inGame = useMemo(
    () => gameFiles([...allAddons, ...images]),
    [allAddons, images],
  );
  const names = useMemo(
    () => shortNames([...allAddons, ...images]),
    [allAddons, images],
  );
  /** The file that some words are, where they are written in a folder. */
  const fileAt = (words: string, from = folder) => {
    const file = pictureFile(words, from, inGame);
    return typeof file === "string" ? file : undefined;
  };
  /** What a kid sees for words of the level: "grass", not the way to it. */
  const named = (words: string) => names.get(fileAt(words) ?? "") ?? words;
  /** What a file is called in a level: as it is there, or the way to it. */
  const wordsFor = (on: LevelMap, file: string) =>
    Object.values(on.key).find((words) => fileAt(words) === file) ??
    pathFrom(folder, file);
  const looks = useMemo(
    () => new Map(addons.map(({ file, look }) => [file, look])),
    [addons],
  );
  const lookOf = (file: string | undefined) =>
    file === undefined
      ? undefined
      : isAddonFile(file)
        ? looks.get(file)
        : pictureLook(file);
  /** The picture in a file that is drawn for the hero or a thing. */
  const stillOf = ({ file, direction }: ItsPicture) => {
    const look = lookOf(file);
    const way = direction as ScriptWindowDirection | undefined;
    return look && ((way && look.facing[way]) ?? look.still);
  };
  const places = useMemo(
    () =>
      things.map((thing) => {
        const its = { ...thing, place: placeOf(thing.text) };
        return { ...its, picture: itsPicture(its, thing.family, inGame) };
      }),
    [things, inGame],
  );
  const heroPicture = hero ? itsPicture(hero, undefined, inGame) : undefined;
  const heroFile = heroPicture && stillOf(heroPicture);
  /** All that a cell or a thing can show: the addons, then the others. */
  const pictures = useMemo(
    () => [
      ...addons,
      ...images.map((file) => ({ file, look: pictureLook(file) })),
    ],
    [addons, images],
  );
  // The game's own pictures that this level shows, in words that stay the
  // same while they do.
  const wanted = JSON.stringify(
    [
      ...new Set([
        ...Object.values(map.key).map((words) => fileAt(words)),
        ...onLevel.map(({ file }) => fileAt(file)),
        ...(placing ? [fileAt(placing.file)] : []),
        ...places.map(({ picture }) => picture.file),
        heroPicture?.file,
        // These may be on the map with the next press.
        brush,
        ghost?.file,
      ]),
    ]
      .filter((file) => file !== undefined && names.has(file))
      .filter((file) => !isAddonFile(file!))
      .sort(),
  );
  const files = useMemo(
    () => [...Object.keys(sizes).sort(), ...(JSON.parse(wanted) as string[])],
    [sizes, wanted],
  );
  const [pictureOf, isBroken, arrived] = usePictures(files, mark);
  /** How big an image's picture is in its own dots, once it is there. */
  const sizeOf = (file: string) => {
    const picture = pictureOf(fileAt(file) ?? "");
    return picture && ownSize(picture);
  };
  /** How high an image is for its width. One with no picture is square. */
  const shapeOf = (file: string) => {
    const size = sizeOf(file);
    return size ? size.height / size.width : 1;
  };
  /** Whether the game has no picture for an image. */
  const isGone = (file: string) => {
    const at = fileAt(file);
    return at === undefined || isBroken(at);
  };
  /** Why a file of the game's can't be shown, if that is known. */
  const whyNotFile = (file: string) =>
    isAddonFile(file) && !looks.has(file)
      ? unshown[file]
      : isBroken(lookOf(file)!.still)
        ? `${names.get(file)} can't be shown. It has to be a PNG, a JPEG or a WebP picture, of 4 MB at most.`
        : undefined;
  /** Why what the level has for a cell or an image can't be shown. */
  const whyNot = (words: string | undefined) => {
    if (words === undefined) return undefined;
    const file = pictureFile(words, folder, inGame);
    return typeof file === "string" ? whyNotFile(file) : file.message;
  };
  /** Why the hero or a thing shows as a "?", and how to mend it. */
  const whyUnseen = (
    name: string,
    script: string,
    { file, why }: ItsPicture,
  ) =>
    file === undefined ? (why ?? noPicture(name, script)) : whyNotFile(file);
  const image = pickedImage === null ? undefined : onLevel[pickedImage];
  const pickedThing = places.find((thing) => thing.path === picked);
  const layer = (brush !== undefined && layers[brush]) || ("ground" as const);
  /** What is picked in the box that is worked in, if it has settings. */
  const item =
    tool === "scenery" && brush !== undefined
      ? "brush"
      : tool === "images" && image
        ? "image"
        : tool === "things" && pickedThing
          ? "thing"
          : null;
  // The level's own settings are only there while nothing else's are.
  if (isStarting && item !== null) setIsStarting(false);
  const starting = isStarting && item === null;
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
    return at ? [{ thing, at, file: stillOf(thing.picture) }] : [];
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
  /** The picture that is on its way to the map, as it would be put down. */
  const carriedImage = placing
    ? newImage(
        map,
        placing.file,
        placing.at ?? cursor,
        sizeOf(placing.file),
        shape.tile,
      )
    : undefined;
  /** The cell that a spot is in, or the nearest one of the level. */
  const cellNear = ({ column, row }: Spot): Cell => ({
    column: Math.min(map.columns, Math.max(1, Math.round(column))),
    row: Math.min(map.rows, Math.max(1, Math.round(row))),
  });

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const dots = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(wide * dots));
    canvas.height = Math.max(1, Math.round(high * dots));
    const pen = canvas.getContext("2d")!;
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
              picture: lookOf(ghost.file)?.still ?? "",
              order: 2,
            },
          ]
        : []),
    ].sort((one, other) => one.row - other.row || one.order - other.order);
    const key: Record<string, string> = {};
    for (const [character, words] of Object.entries(map.key)) {
      const look = lookOf(fileAt(words));
      if (look && !isBroken(look.still)) key[character] = look.still;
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
        level: {
          key,
          ground: map.ground,
          top: map.top,
          images: [...onLevel, ...(carriedImage ? [carriedImage] : [])].map(
            (each) => ({ ...each, file: fileAt(each.file) ?? "" }),
          ),
        },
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
    /** Where a spot of the level is in the drawing. */
    const dot = ({ column, row }: Spot) =>
      [
        at.left + (column - 0.5) * at.cell,
        at.top + (row - 0.5) * at.cell,
      ] as const;
    /** The edges of an image, for the pen to fill or to draw. */
    const edges = (each: LevelImage, shapeIs: number) => {
      pen.beginPath();
      for (const [index, corner] of CORNERS.entries()) {
        const [x, y] = dot(cornerOf(each, shapeIs, corner));
        if (index) pen.lineTo(x, y);
        else pen.moveTo(x, y);
      }
      pen.closePath();
    };
    // An image whose picture the game doesn't have.
    for (const each of onLevel) {
      if (!isGone(each.file)) continue;
      edges(each, 1);
      pen.fillStyle = "rgba(255, 255, 255, 0.2)";
      pen.fill();
      const [x, y] = dot(each);
      pen.fillStyle = "#fff";
      pen.font = `bold ${Math.round(each.width * at.cell * 0.6)}px sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText("?", x, y);
    }
    for (const { at: where, file } of onMap)
      if (file === undefined || isBroken(file)) unknown(where);
    if (map.hero && (heroFile === undefined || isBroken(heroFile)))
      unknown(map.hero);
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
    if (map.hero && starting) ring(map.hero, "#ffd84a");
    const shownPicked = onMap.find(({ thing }) => thing.path === picked);
    if (shownPicked && tool === "things") ring(shownPicked.at, "#ffd84a");
    if (carriedImage) {
      edges(carriedImage, shapeOf(carriedImage.file));
      pen.lineWidth = Math.max(1, Math.round(dots));
      pen.strokeStyle = "#fff";
      pen.setLineDash([4 * dots, 4 * dots]);
      pen.stroke();
      pen.setLineDash([]);
    }
    if (image && tool === "images") {
      const shapeIs = shapeOf(image.file);
      pen.setLineDash([]);
      edges(image, shapeIs);
      pen.lineWidth = 4 * dots;
      pen.strokeStyle = "#000";
      pen.stroke();
      pen.lineWidth = 2 * dots;
      pen.strokeStyle = "#ffd84a";
      pen.stroke();
      for (const corner of CORNERS) {
        const [x, y] = dot(cornerOf(image, shapeIs, corner));
        const [markX, markY] = dot(
          cornerOf(image, shapeIs, corner, HANDLE.out / cell),
        );
        pen.lineWidth = Math.max(1, dots);
        pen.strokeStyle = "#000";
        pen.beginPath();
        pen.moveTo(x, y);
        pen.lineTo(markX, markY);
        pen.stroke();
        // The round mark spins, and the square one resizes.
        pen.lineWidth = 1.5 * dots;
        pen.fillStyle = "#ffd84a";
        pen.beginPath();
        pen.arc(markX, markY, (HANDLE.mark / 2) * dots, 0, 2 * Math.PI);
        pen.fill();
        pen.stroke();
        const half = (HANDLE.size / 2) * dots;
        pen.fillStyle = "#fff";
        pen.fillRect(x - half, y - half, 2 * half, 2 * half);
        pen.strokeRect(x - half, y - half, 2 * half, 2 * half);
      }
    } else if (isFocused) {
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

  /** The spot that a pointer is over. It may be past the level's edges. */
  const spotOf = (event: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas || !grid.current) return undefined;
    const edges = canvas.getBoundingClientRect();
    const dots = canvas.width / edges.width;
    return spotAt(
      grid.current,
      (event.clientX - edges.left) * dots,
      (event.clientY - edges.top) * dots,
    );
  };

  /** Changes the file. What went wrong in a stroke was said as it went. */
  const commit = (next: LevelMap | null, isStroke = false) => {
    if (next === null)
      return setWhy(`A level can have ${MOST_KINDS} kinds of scenery.`);
    if (!isStroke) setWhy("");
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
      setWhy("Pick what to paint with first, in Scenery.");
      return on;
    }
    const next = painted(on, layer, cell, wordsFor(on, brush));
    if (next === null)
      setWhy(`A level can have ${MOST_KINDS} kinds of scenery.`);
    return next ?? on;
  };
  /** Writes which picture the hero or the picked thing has. Null: none. */
  const setPicture = (file: string | null) => {
    const its =
      picturing === "hero"
        ? hero && { ...hero, name: "the hero", settings: HERO_PLACED }
        : pickedThing && { ...pickedThing, settings: THING_PLACED };
    setPicturing(null);
    if (!its) return;
    const family = "family" in its ? its.family : undefined;
    const said =
      file === null ? null : pictureWords(its.path, file, inGame, family);
    if (said && "why" in said) return setWhy(said.why);
    const next = said
      ? its.settings.write(its.text, "picture", said.words)
      : its.settings.remove(its.text, "picture");
    if (next === null)
      return setWhy(
        `The script of ${its.name} works its picture out, so it can't be changed here.`,
      );
    setWhy("");
    if (next !== its.text) onChange([{ path: its.path, text: next }]);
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
    } else if (chosen) setAsking({ file: chosen, cell });
    else if (pickedThing && pickedThing.place.column === undefined)
      move(pickedThing, cell);
    else setPicked(null);
  };

  /* ---- The game's own pictures ---- */

  /** What a press near a spot takes hold of, of the picked image. */
  const gripOf = (now: LevelImage, spot: Spot) =>
    gripAt(
      now,
      shapeOf(now.file),
      spot,
      HANDLE.reach / cell,
      HANDLE.out / cell,
    );
  /** Puts the picture that is carried on the level, at a spot. */
  const drop = (file: string, spot: Spot) => {
    const next = withImage(
      saved,
      newImage(saved, file, spot, sizeOf(file), shape.tile),
    );
    if (next === null)
      return setWhy(`A level can have ${LEVEL_IMAGES} images.`);
    setWhy("");
    setPlacing(null);
    setPickedImage(next.images!.length - 1);
    setCursor(cellNear(next.images!.at(-1)!));
    onChange([{ path, text: levelText(next) }]);
  };
  /** Changes the picked image, and the file. */
  const changeImage = (next: LevelImage) => {
    if (pickedImage === null) return;
    const changed = imageChanged(saved, pickedImage, next);
    setWhy("");
    if (changed === saved) return;
    setCursor(cellNear(changed.images![pickedImage]!));
    onChange([{ path, text: levelText(changed) }]);
  };
  const orderImage = (to: "front" | "back") => {
    if (pickedImage === null) return;
    const next = imageOrdered(saved, pickedImage, to);
    if (next === saved) return;
    setPickedImage(to === "front" ? next.images!.length - 1 : 0);
    onChange([{ path, text: levelText(next) }]);
  };
  const takeOff = () => {
    if (pickedImage === null) return;
    const next = withoutImage(saved, pickedImage);
    setPickedImage(null);
    if (next !== saved) onChange([{ path, text: levelText(next) }]);
  };
  const pressImages = (event: PointerEvent<HTMLCanvasElement>) => {
    const spot = spotOf(event);
    if (!spot) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (placing) return drop(placing.file, spot);
    setWhy("");
    const all = saved.images ?? [];
    const now = pickedImage === null ? undefined : all[pickedImage];
    // The picked one first: it may be under another.
    const held = now && gripOf(now, spot);
    const at =
      now && (held || isOver(now, shapeOf(now.file), spot))
        ? pickedImage!
        : imageAt(all, shapeOf, spot);
    if (at === undefined) return setPickedImage(null);
    setPickedImage(at);
    setCursor(cellNear(all[at]!));
    grip.current = {
      does: held?.does ?? "move",
      ...(held ? { corner: held.corner } : {}),
      at,
      from: spot,
      image: all[at]!,
      isGoing: false,
    };
  };
  /** How the pointer looks over a spot: what a press there would do. */
  const pointerAt = (spot: Spot) => {
    const all = saved.images ?? [];
    const now = pickedImage === null ? undefined : all[pickedImage];
    const held = now && gripOf(now, spot);
    if (now && held?.does === "size") {
      // The arrow lies along the line from the middle to the corner.
      const corner = cornerOf(now, shapeOf(now.file), held.corner);
      const slant =
        (Math.atan2(corner.row - now.row, corner.column - now.column) * 180) /
        Math.PI;
      const lies = ["ew", "nwse", "ns", "nesw"] as const;
      return `${lies[((Math.round(slant / 45) % 4) + 4) % 4]}-resize`;
    }
    if (held) return "grab";
    return imageAt(all, shapeOf, spot) === undefined ? "default" : "move";
  };
  const moveImages = (event: PointerEvent<HTMLCanvasElement>) => {
    const spot = spotOf(event);
    if (!spot) return;
    if (placing) return setPlacing({ file: placing.file, at: spot });
    const held = grip.current;
    if (!held) return setPointer(pointerAt(spot));
    const { image: was, from } = held;
    // A press that only picks doesn't move it by a hair.
    held.isGoing ||=
      held.does !== "move" ||
      Math.hypot(spot.column - from.column, spot.row - from.row) * cell >
        HANDLE.slack;
    if (!held.isGoing) return;
    const shapeIs = shapeOf(was.file);
    const next =
      held.does === "move"
        ? {
            ...was,
            column: was.column + spot.column - from.column,
            row: was.row + spot.row - from.row,
          }
        : held.does === "size"
          ? sizedFrom(was, shapeIs, held.corner!, spot)
          : spunTo(was, shapeIs, held.corner!, spot);
    strokeRef.current = imageChanged(saved, held.at, next);
    setStroke(strokeRef.current);
  };
  /** A key with the Images drawer open. False: it isn't one for an image. */
  const keyImages = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const step = ARROWS[event.key];
    const isPress = event.key === "Enter" || event.key === " ";
    const all = saved.images ?? [];
    const now = pickedImage === null ? undefined : all[pickedImage];
    if (placing) {
      // The arrows move the cursor, and the picture goes with it.
      if (step) {
        setPlacing({ file: placing.file });
        return false;
      }
      if (event.key === "Escape") setPlacing(null);
      else if (isPress) drop(placing.file, placing.at ?? cursor);
      else return false;
    } else if (!now) {
      if (!isPress) return false;
      const at = imageAt(all, shapeOf, cursor);
      setPickedImage(at ?? null);
      setWhy(
        at === undefined
          ? "There is no image here. Press Image to put one on the map."
          : "",
      );
    } else if (step) {
      const far = event.shiftKey ? MOVE_STEP.far : MOVE_STEP.near;
      changeImage({
        ...now,
        column: now.column + step[0] * far,
        row: now.row + step[1] * far,
      });
    } else if (event.key === "+" || event.key === "=")
      changeImage({ ...now, width: nextWidth(now.width, 1) });
    else if (event.key === "-" || event.key === "_")
      changeImage({ ...now, width: nextWidth(now.width, -1) });
    else if (event.key === "]")
      changeImage({ ...now, turn: nextTurn(now.turn, 1) });
    else if (event.key === "[")
      changeImage({ ...now, turn: nextTurn(now.turn, -1) });
    else if (event.key === "Delete" || event.key === "Backspace") takeOff();
    else if (event.key === "Escape" || isPress) setPickedImage(null);
    else return false;
    event.preventDefault();
    return true;
  };

  /** The box that the map's presses are for, from now on. */
  const workIn = (next: Tool | "erase" | null) => {
    if (next === tool) return;
    if (next === "erase") {
      if (tool !== "erase") setBefore(tool);
      setIsStarting(false);
    }
    setTool(next);
    setIsHeld(false);
    setPlacing(null);
    setWhy("");
    // Only what a press on the map is for stays picked: nothing says which
    // box that is but the one picture with a gold edge.
    if (next !== "scenery") setBrush(undefined);
    if (next !== "images") setPickedImage(null);
    if (next !== "things") {
      setChosen(null);
      setPicked(null);
    }
  };
  const turn = (box: BoxName, isOpen: boolean) => {
    turnBox(box, isOpen);
    if (box === "settings" || box === "level") return;
    // The one that is worked in is always one that can be seen.
    if (isOpen) workIn(box);
    else if (tool === box) workIn(null);
  };
  /** Picks what to paint with. Picking it again lets go of it. */
  const pickBrush = (file: string) => {
    if (brush === file) return setBrush(undefined);
    setBrush(file);
    // Only now: a tree stays on top once the last one is erased.
    setLayers((now) =>
      Object.hasOwn(now, file)
        ? now
        : { ...now, [file]: usualLayer(saved, wordsFor(saved, file)) },
    );
  };

  /* ---- Erasing ---- */

  /** The cells that this stroke has erased in: each loses one thing. */
  const erased = useRef(new Set<string>());
  const eraseIn = (on: LevelMap, cell: Cell) => {
    const key = `${cell.column} ${cell.row}`;
    if (erased.current.has(key) || thingAt(cell)) return on;
    erased.current.add(key);
    return rubbed(on, cell);
  };
  /**
   * Erases what is uppermost at a spot: an image, or else the cell's scenery.
   * True: the scenery of the cells that the pointer goes on to is erased too.
   */
  const erase = (spot: Spot, cell: Cell) => {
    setWhy("");
    const all = saved.images ?? [];
    const at = imageAt(all, shapeOf, spot);
    if (at !== undefined) {
      setPickedImage(null);
      commit(withoutImage(saved, at));
      return false;
    }
    const thing = thingAt(cell);
    if (thing) {
      setWhy(`${thing.name} has a script, so it can't be erased here.`);
      return false;
    }
    erased.current = new Set();
    return true;
  };
  /** Back to the box that was worked in, if it can still be seen. */
  const stopErasing = () =>
    workIn(before !== null && !shut.has(before) ? before : null);
  const start = (cell: Cell) => {
    setIsStarting(false);
    commit(withHero(saved, cell));
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    if (tool === "images" && !starting) return pressImages(event);
    const cell = cellOf(event);
    const spot = spotOf(event);
    if (!cell || !spot) return;
    setCursor(cell);
    if (starting) return start(cell);
    if (tool === null) return setWhy(NO_BOX);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === "erase") {
      if (!erase(spot, cell)) return;
      strokeRef.current = eraseIn(saved, cell);
      setStroke(strokeRef.current);
    } else if (tool === "scenery") {
      setWhy("");
      strokeRef.current = paint(saved, cell);
      setStroke(strokeRef.current);
    } else pressThing(cell, false);
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (starting) return;
    if (tool === "images") return moveImages(event);
    const cell = cellOf(event);
    if (!cell) return;
    if (strokeRef.current || carriedRef.current) setCursor(cell);
    if (strokeRef.current) {
      strokeRef.current =
        tool === "erase"
          ? eraseIn(strokeRef.current, cell)
          : paint(strokeRef.current, cell);
      setStroke(strokeRef.current);
    } else if (carriedRef.current && !same(carriedRef.current.at, cell)) {
      carriedRef.current = { ...carriedRef.current, at: cell };
      setCarried(carriedRef.current);
    }
  };
  const onPointerUp = () => {
    if (strokeRef.current) commit(strokeRef.current, true);
    const { path: moved, at } = carriedRef.current ?? {};
    const thing = places.find((each) => each.path === moved);
    if (thing && at) move(thing, at);
    strokeRef.current = carriedRef.current = grip.current = null;
    setStroke(null);
    setCarried(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (starting && event.key === "Escape") {
      event.preventDefault();
      return setIsStarting(false);
    }
    if (tool === "erase" && event.key === "Escape") {
      event.preventDefault();
      return stopErasing();
    }
    if (tool === "images" && !starting && keyImages(event)) return;
    const step = ARROWS[event.key];
    if (step) {
      event.preventDefault();
      setCursor(({ column, row }) => ({
        column: Math.min(map.columns, Math.max(1, column + step[0])),
        row: Math.min(map.rows, Math.max(1, row + step[1])),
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
    if (starting) {
      if (isPress) start(cursor);
    } else if (tool === "erase") {
      if (erase(cursor, cursor)) commit(eraseIn(saved, cursor));
    } else if (tool === "scenery") {
      if (isRub) return commit(rubbed(saved, cursor));
      setWhy("");
      commit(paint(saved, cursor), true);
    } else if (!isPress) return;
    else if (tool === "things") pressThing(cursor, true);
    else if (tool === null) setWhy(NO_BOX);
  };

  /** Dragging a picture out of the drawer, onto a cell. */
  const drag = (file: string) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragged.current = { file };
    },
    onPointerMove: (event: PointerEvent) => {
      if (!dragged.current) return;
      const at = cellOf(event);
      setGhost((now) =>
        at ? (now && same(now.at, at) ? now : { file, at }) : null,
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
      setAsking({ file, cell });
    },
    onPointerCancel: () => {
      dragged.current = null;
      setGhost(null);
    },
  });

  const ground = inCell(map, "ground", cursor);
  const top = inCell(map, "top", cursor);
  const here = thingAt(cursor);
  const under =
    tool === "images" ? onLevel[imageAt(onLevel, shapeOf, cursor) ?? -1] : null;
  const told = starting
    ? "Press a cell, or Enter, to say where the hero starts."
    : tool === "images" && placing
      ? `You are carrying ${named(placing.file)}. Press the map, or Enter, to put it down.`
      : tool === "images" && image
        ? `${named(image.file)}: column ${image.column}, row ${image.row}, ${image.width} ${image.width === 1 ? "cell" : "cells"} wide, turned ${image.turn} degrees. ${whyNot(image.file) ?? ""}`
        : [
            `Column ${cursor.column}, row ${cursor.row}:`,
            `${ground ? named(ground) : "nothing"} on the ground${top ? `, ${named(top)} on top` : ""}.`,
            under
              ? `${named(under.file)} is here. Press Enter to pick it.`
              : "",
            ground === top ? "" : whyNot(ground),
            whyNot(top),
            under ? whyNot(under.file) : "",
            here ? `${here.name} is here.` : "",
            here ? whyUnseen(here.name, here.path, here.picture) : "",
            map.hero && same(map.hero, cursor) ? "The hero starts here." : "",
            map.hero && same(map.hero, cursor)
              ? hero === null
                ? "The hero has no script, so it has no picture. Press New to make one."
                : hero && whyUnseen("The hero", hero.path, heroPicture!)
              : "",
            // One that is in no cell is told of while it is picked.
            tool === "things" && pickedThing && aside.includes(pickedThing)
              ? whyUnseen(
                  pickedThing.name,
                  pickedThing.path,
                  pickedThing.picture,
                )
              : "",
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
      This game has no pictures yet. Press Import to put in one of your own, or
      an addon from Splat Labs.
    </p>
  );

  /** The button that changes the picture of the hero or the picked thing. */
  const pictureField = (who: "hero" | "thing", { from, file }: ItsPicture) => (
    <div className="splat-studio-field">
      <Button onClick={() => setPicturing(who)}>Its picture</Button>
      <small>
        {file === undefined
          ? from === "beside"
            ? "None yet."
            : "It can't be shown."
          : `${names.get(file)}${from === "script" ? "" : from === "family" ? ", from its family" : ", beside its script"}`}
      </small>
    </div>
  );
  /** The pictures to paint with, or to make things of. */
  const tiles = (
    label: string,
    pressed: string | null | undefined,
    onPress: (file: string) => void,
    more?: typeof drag,
  ) =>
    pictures.length ? (
      <div className="splat-studio-addons" role="group" aria-label={label}>
        {pictures.map(({ file, look }) => (
          <button
            key={file}
            type="button"
            aria-pressed={pressed === file}
            onClick={() => onPress(file)}
            {...more?.(file)}
          >
            <Small file={look.still} size={sizes[look.still]} mark={mark} />
            <FileName name={names.get(file)!} />
          </button>
        ))}
      </div>
    ) : (
      none
    );

  /** The settings of what is picked, and what it is called. */
  let settings: { key: string; name: string; form: ReactNode } | null = null;
  if (item === "brush" && brush !== undefined)
    settings = {
      key: `brush ${brush}`,
      name: names.get(brush) ?? brush,
      form: (
        <div className="splat-studio-field">
          <label>
            It goes
            <PickList
              label={`Where ${names.get(brush) ?? brush} goes`}
              value={LAYERS.find((each) => each.layer === layer)!.name}
              from={LAYERS.map(({ name }) => name)}
              onPick={(name) => {
                const to = LAYERS.find((each) => each.name === name);
                if (to) setLayers((now) => ({ ...now, [brush]: to.layer }));
              }}
            />
          </label>
        </div>
      ),
    };
  else if (item === "image" && image)
    settings = {
      key: `image ${pickedImage}`,
      name: named(image.file),
      form: (
        <>
          {isGone(image.file) ? (
            <small>The game has no such picture, so it won't be seen.</small>
          ) : null}
          <NumberBox
            name="How wide, in cells"
            value={image.width}
            least={IMAGE_WIDTH.min}
            most={IMAGE_WIDTH.max}
            less="Smaller"
            more="Bigger"
            next={(way) => nextWidth(image.width, way)}
            onSet={(width) => changeImage({ ...image, width })}
          />
          <NumberBox
            name="Turned, in degrees"
            value={image.turn}
            least={0}
            most={359.99}
            loops
            less="Turn it left"
            more="Turn it right"
            next={(way) => nextTurn(image.turn, way)}
            onSet={(turn) => changeImage({ ...image, turn })}
          />
          <div className="splat-studio-dialog-buttons">
            <Button
              disabled={pickedImage === onLevel.length - 1}
              onClick={() => orderImage("front")}
            >
              To the front
            </Button>
            <Button
              disabled={pickedImage === 0}
              onClick={() => orderImage("back")}
            >
              To the back
            </Button>
          </div>
          <Button onClick={takeOff}>Take off the map</Button>
          <small>
            On the map, the arrow keys move it, + and - resize it, [ and ] turn
            it, and Delete takes it off.
          </small>
        </>
      ),
    };
  else if (item === "thing" && pickedThing)
    settings = {
      key: `thing ${pickedThing.path}`,
      name: pickedThing.name,
      form: (
        <>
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
          {pictureField("thing", pickedThing.picture)}
          <Button onClick={() => onOpen(pickedThing.path)}>
            Open its script
          </Button>
        </>
      ),
    };

  // What is picked may be picked on the map, with its settings out of sight:
  // they are over the other boxes, which may be scrolled away.
  const settingsKey = settings?.key;
  useEffect(() => {
    if (settingsKey !== undefined) formRef.current?.scrollTo({ top: 0 });
  }, [settingsKey]);

  /** What is in the box of each kind of thing to put on the map. */
  const inBox: Record<Tool, ReactNode> = {
    scenery: (
      <>
        {tiles("What to paint with", brush, pickBrush)}
        <p className="splat-studio-map-hint">
          Pick a picture, then press or drag on the map to paint with it.
        </p>
      </>
    ),
    images: (
      <>
        <Button look="main" onClick={() => setIsChoosing(true)}>
          Image
        </Button>
        <p className="splat-studio-map-hint">
          Press Image to pick one of the game's pictures, then press the map to
          put it there. Drag an image to move it, a corner to resize it, and the
          round mark by a corner to spin it.
        </p>
        {onLevel.length ? (
          <div className="splat-studio-aside">
            <strong>On this level</strong>
            {onLevel
              .map((each, at) => ({ each, at }))
              .reverse()
              .map(({ each, at }) => (
                <Button
                  key={at}
                  pressed={pickedImage === at}
                  onClick={() => {
                    setPickedImage(at);
                    setPlacing(null);
                    setCursor(cellNear(each));
                  }}
                >
                  {named(each.file)}
                </Button>
              ))}
            {onLevel.length > 1 ? (
              <small>The first is in front of the others.</small>
            ) : null}
          </div>
        ) : null}
      </>
    ),
    things: (
      <>
        {tiles(
          "What to make a new thing of",
          chosen,
          (file) => {
            if (skipClick.current) return void (skipClick.current = false);
            setChosen((now) => (now === file ? null : file));
            setPicked(null);
            setIsHeld(false);
          },
          drag,
        )}
        <p className="splat-studio-map-hint">
          Drag a picture onto the map to make a new thing. Drag a thing on the
          map to move it, and press it twice to open its script.
        </p>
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
    ),
  };

  // What the one whose picture is being picked shows, and would show with
  // nothing in its script. The one beside the script is in the box once.
  const itsNow = picturing === "hero" ? heroPicture : pickedThing?.picture;
  const unsaid =
    picturing === "hero"
      ? hero && unsaidPicture(hero, undefined, inGame)
      : pickedThing && unsaidPicture(pickedThing, pickedThing.family, inGame);
  const unsaidLook = lookOf(unsaid?.file);
  const besideIt =
    unsaidLook && unsaid?.from === "beside" ? unsaid.file : undefined;

  return (
    <div className="splat-studio-design">
      <div
        className="splat-studio-form"
        ref={formRef}
        aria-label={`The map of ${level}`}
      >
        {settings ? (
          <Box
            key={settings.key}
            title="Settings"
            icon={faSliders}
            isOpen={!shut.has("settings")}
            onTurn={(isOpen) => turn("settings", isOpen)}
          >
            <strong>{settings.name}</strong>
            {settings.form}
          </Box>
        ) : (
          <Box
            title="Level"
            icon={faMap}
            isOpen={!shut.has("level")}
            onTurn={(isOpen) => turn("level", isOpen)}
          >
            <NumberBox
              name="Columns"
              value={saved.columns}
              least={LEVEL_CELLS.min}
              most={LEVEL_CELLS.max}
              isWhole
              less="One column less"
              more="One column more"
              next={(way) => saved.columns + way}
              onSet={(columns) => commit(resized(saved, columns, saved.rows))}
            />
            <NumberBox
              name="Rows"
              value={saved.rows}
              least={LEVEL_CELLS.min}
              most={LEVEL_CELLS.max}
              isWhole
              less="One row less"
              more="One row more"
              next={(way) => saved.rows + way}
              onSet={(rows) => commit(resized(saved, saved.columns, rows))}
            />
            {saved.columns > shape.columns || saved.rows > shape.rows ? (
              <p className="splat-studio-map-hint">
                The game's window shows {shape.columns} by {shape.rows} cells:
                the part inside the line.
              </p>
            ) : null}
            <div className="splat-studio-field">
              <strong>Where the hero starts</strong>
              <small>
                {starting
                  ? "Press a cell on the map to say where."
                  : saved.hero
                    ? `Column ${saved.hero.column}, row ${saved.hero.row}.`
                    : "Nowhere yet."}
              </small>
              <Button
                pressed={starting}
                onClick={() => {
                  setWhy("");
                  setPlacing(null);
                  setIsHeld(false);
                  setIsStarting(!starting);
                  // Enter on the map says where, too.
                  if (!starting) canvasRef.current?.focus();
                }}
              >
                {saved.hero ? "Move the start" : "Put the start on the map"}
              </Button>
              {saved.hero ? (
                <Button onClick={() => commit(withHero(saved, undefined))}>
                  Take the start away
                </Button>
              ) : null}
            </div>
            {heroPicture ? (
              <>
                <strong>The hero</strong>
                {pictureField("hero", heroPicture)}
              </>
            ) : null}
            <div className="splat-studio-field">
              <strong>Scenery in it</strong>
              {kinds.length ? (
                <ul className="splat-studio-kinds-in">
                  {kinds.map(({ character, name, count }) => (
                    <li key={character}>
                      {named(name)}: {count} {count === 1 ? "cell" : "cells"}
                      {lookOf(fileAt(name)) ? "" : " (it has no picture)"}
                    </li>
                  ))}
                </ul>
              ) : (
                <small>None yet.</small>
              )}
            </div>
          </Box>
        )}

        {TOOLS.map((each) => (
          <Box
            key={each.tool}
            title={each.name}
            icon={each.icon}
            isOpen={!shut.has(each.tool)}
            onTurn={(isOpen) => turn(each.tool, isOpen)}
            onPress={() => workIn(each.tool)}
          >
            {inBox[each.tool]}
          </Box>
        ))}
      </div>

      <SideHandle
        label="Make the boxes wider or narrower"
        least={200}
        most={600}
        side={side}
      />
      <div className="splat-studio-map">
        <div className="splat-studio-map-room" ref={roomRef}>
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="application"
            aria-label={`The map of ${level}, ${map.columns} by ${map.rows} cells. The arrow keys move over it, and Enter presses a cell.`}
            style={{
              width: wide,
              height: high,
              ...(tool === "images" && !starting
                ? { cursor: placing ? "copy" : pointer }
                : {}),
            }}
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
        <div className="splat-studio-map-under">
          {/* Why something couldn't be done is here too: a box may be out of
              sight. */}
          <p className="splat-studio-map-told" aria-live="polite">
            {why ? <strong className="splat-studio-bad">{why} </strong> : null}
            {told}
          </p>
          {/* It isn't any box's, and so it is always in sight. */}
          <Button
            icon={faEraser}
            pressed={tool === "erase"}
            title="Press or drag on the map to erase what is there."
            onClick={() => (tool === "erase" ? stopErasing() : workIn("erase"))}
          >
            Erase
          </Button>
        </div>
      </div>
      {asking ? (
        <NameDialog
          onMake={(name) => onMake(name, asking.file, asking.cell)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {picturing ? (
        <PictureDialog
          title="Its picture"
          hint={`Pick what ${picturing === "hero" ? "the hero" : (pickedThing?.name ?? "it")} looks like.`}
          none="This game has no pictures yet. Press Import, and pick one of your own, or an addon from Splat Labs."
          pictures={pictures.filter(({ file }) => file !== besideIt)}
          unsaid={
            unsaidLook && {
              name:
                unsaid?.from === "family"
                  ? "Its family's"
                  : "The one beside its script",
              look: unsaidLook,
            }
          }
          now={
            itsNow?.from === "script"
              ? itsNow.file === besideIt
                ? null
                : itsNow.file
              : null
          }
          names={names}
          sizes={sizes}
          mark={mark}
          onPick={setPicture}
          onClose={() => setPicturing(null)}
        />
      ) : null}
      {isChoosing ? (
        <PictureDialog
          title="Pick an image"
          hint="Pick one, then press the map to put it there."
          none="This game has no images yet. Press Import, and pick a PNG, a JPEG or a WebP picture."
          // Only those a level.json can name.
          pictures={pictures.filter(({ file }) =>
            isImageFile(pathFrom(folder, file)),
          )}
          names={names}
          sizes={sizes}
          mark={mark}
          onPick={(file) => {
            if (file === null) return;
            setPlacing({ file: pathFrom(folder, file) });
            setPickedImage(null);
            setWhy("");
            setIsChoosing(false);
          }}
          onClose={() => setIsChoosing(false)}
        />
      ) : null}
    </div>
  );
}

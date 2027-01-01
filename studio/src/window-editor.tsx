/**
 * The window of a game as a form, beside a small copy of the window. The
 * script stays what is true: the form reads the settings at its top, and
 * rewrites one line of it (settings.ts). The settings are in a few boxes, by
 * what they are about, as a map's are.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  SCRIPT_WINDOW_LIMITS,
  SCRIPT_WINDOW_PERSPECTIVES,
  SCRIPT_WINDOW_STATES,
  SCRIPT_WINDOW_TITLE_LETTERS,
  scriptWindowColor,
} from "@splatlabsgames/splat-script";
import {
  faTableCells,
  faUpDownLeftRight,
  faWindowMaximize,
} from "@fortawesome/free-solid-svg-icons";
import { PickList, Says, TextBox } from "@splatlabsgames/ui";

import { opensAt, USUAL_MODE } from "../../packages/game-core/src/reading";
import { drawWindow } from "../../packages/web-player/src/draw";
import { pictureAt } from "./backend";
import { Box, useBoxes } from "./box";
import { SideHandle, type Side } from "./handle";
import { NOT_IN_WORDS, type Setting } from "./settings";
import { WINDOW_SETTINGS, type WindowValues } from "./window-settings";

type Key = keyof WindowValues;
type Limits = { min: number; max: number };

/** Colors to pick with one press. Any other can be typed. */
const COLORS = [
  "red",
  "orange",
  "gold",
  "green",
  "lightblue",
  "blue",
  "purple",
  "pink",
  "brown",
  "white",
  "gray",
  "black",
];
const NONE = "None";
/** The room left round the small window, with its edge. */
const AROUND = 24;

const written = <Value,>(setting: Setting<Value> | undefined) =>
  setting?.is === "written" ? setting.value : undefined;

/**
 * What is typed in a box: it shows until the script says something else
 * than it did when that was typed.
 */
function useTyped(now: string) {
  const [typed, setTyped] = useState({ text: now, over: now });
  return [
    typed.over === now ? typed.text : now,
    (text: string, over: string) => setTyped({ text, over }),
  ] as const;
}

/** A line of the form: its name, its box, and what is to be said of it. */
function Row({
  name,
  setting,
  why,
  more,
  children,
}: {
  name: string;
  setting: Setting<unknown> | undefined;
  why?: string;
  /** What is under the box, and isn't the box. */
  more?: React.ReactNode;
  children: React.ReactNode;
}) {
  const note =
    why ??
    (setting?.is === "worked out"
      ? "Set in the script."
      : setting?.is === "wrong"
        ? `The script says ${setting.words}, which won't do.`
        : "");
  return (
    <div className="splat-studio-field">
      <label>
        {name}
        {children}
      </label>
      {more}
      {note ? <small>{note}</small> : null}
    </div>
  );
}

type Field<Value> = {
  name: string;
  setting: Setting<Value> | undefined;
  /** Writes it, or takes it out. It gives what the script then says. */
  onSet: (value: Value | undefined) => string | null;
};

function NumberField({
  name,
  setting,
  usual,
  limits,
  onSet,
}: Field<number> & { usual?: number; limits: Limits }) {
  const now = String(written(setting) ?? "");
  const [text, setText] = useTyped(now);
  const [why, setWhy] = useState<string>();
  return (
    <Row name={name} setting={setting} why={why}>
      <TextBox
        label={name}
        value={text}
        letters={6}
        most={6}
        hint={usual === undefined ? undefined : String(usual)}
        disabled={setting?.is === "worked out"}
        onType={(typed) => {
          const trimmed = typed.trim();
          const value = Number(trimmed);
          const isGood =
            /^-?\d+$/.test(trimmed) &&
            value >= limits.min &&
            value <= limits.max;
          setWhy(
            isGood || !trimmed
              ? undefined
              : `From ${limits.min} to ${limits.max}.`,
          );
          const said =
            isGood || !trimmed ? onSet(trimmed ? value : undefined) : null;
          setText(typed, said ?? now);
        }}
      />
    </Row>
  );
}

function WordsField({
  name,
  setting,
  usual,
  most,
  wrong,
  onSet,
  children,
}: Field<string> & {
  usual?: string;
  most: number;
  /** What is wrong with what is typed, if anything is. */
  wrong: (words: string) => string | undefined;
  children?: React.ReactNode;
}) {
  const now = String(written(setting) ?? "");
  const [text, setText] = useTyped(now);
  const [why, setWhy] = useState<string>();
  return (
    <Row name={name} setting={setting} why={why} more={children}>
      <TextBox
        label={name}
        value={text}
        most={most}
        hint={usual}
        disabled={setting?.is === "worked out"}
        onType={(typed) => {
          const isEmpty = !typed.trim();
          const problem = isEmpty ? undefined : wrong(typed);
          setWhy(problem);
          const said =
            problem === undefined ? onSet(isEmpty ? undefined : typed) : null;
          setText(typed, said ?? now);
        }}
      />
    </Row>
  );
}

function ChoiceField<Value extends string>({
  name,
  setting,
  value,
  from,
  onSet,
}: Field<Value> & { value: string; from: readonly string[] }) {
  return (
    <Row name={name} setting={setting}>
      <PickList
        label={name}
        value={value}
        from={from.includes(value) ? from : [...from, value]}
        disabled={setting?.is === "worked out"}
        onPick={(picked) =>
          onSet(picked === NONE ? undefined : (picked as Value))
        }
      />
    </Row>
  );
}

/** The small copy of the window. */
function Mock({
  title,
  icon,
  width,
  height,
  columns,
  rows,
  tile,
  background,
}: {
  title: string;
  icon: string | undefined;
  width: number;
  height: number;
  columns: number;
  rows: number;
  tile: number;
  background: string;
}) {
  const roomRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
  // As big as there is room for, in the window's own shape, and no bigger
  // than the window is.
  const bar = barRef.current?.offsetHeight ?? 30;
  const scale = Math.max(
    0,
    Math.min(
      (room.width - AROUND) / width,
      (room.height - AROUND - bar) / height,
      1,
    ),
  );
  const wide = Math.floor(width * scale);
  const high = Math.floor(height * scale);
  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const dots = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(wide * dots));
    canvas.height = Math.max(1, Math.round(high * dots));
    drawWindow(
      canvas.getContext("2d")!,
      canvas.width,
      canvas.height,
      { columns, rows, tile },
      { background },
      true,
    );
  }, [wide, high, columns, rows, tile, background]);
  return (
    <div className="splat-studio-mock-room" ref={roomRef}>
      <div
        className="splat-studio-mock"
        role="img"
        aria-label={`The window: “${title}”, ${columns} by ${rows} cells, ${width} by ${height} dots.`}
        style={{ width: wide }}
      >
        <div className="splat-studio-mock-bar" ref={barRef}>
          {icon ? <img src={pictureAt(icon)} alt="" /> : null}
          <span>{title}</span>
          <i aria-hidden="true">– □ ×</i>
        </div>
        <canvas ref={canvasRef} style={{ width: wide, height: high }} />
      </div>
    </div>
  );
}

export function WindowEditor({
  text,
  game,
  pictures,
  onChange,
  side,
}: {
  /** The words of window.splatscript. */
  text: string;
  /** The game's name: the title of a window that has none. */
  game: string;
  /** The PNG files of the game, one of which can be the icon. */
  pictures: readonly string[];
  onChange: (text: string) => void;
  /** How wide the boxes are, beside the window's picture. */
  side: Side;
}) {
  const at = useMemo(() => WINDOW_SETTINGS.read(text), [text]);
  const [why, setWhy] = useState("");
  const [shut, turn] = useBoxes<"bar" | "cells" | "place">("window");

  function field<K extends Key>(key: K, name: string): Field<WindowValues[K]> {
    return {
      name,
      setting: at[key],
      onSet(value) {
        const next =
          value === undefined
            ? WINDOW_SETTINGS.remove(text, key)
            : WINDOW_SETTINGS.write(text, key, value);
        setWhy(next === null ? "That can't be written in the script." : "");
        if (next === null) return null;
        if (next !== text) onChange(next);
        return String(written(WINDOW_SETTINGS.read(next)[key]) ?? "");
      },
    };
  }

  const columns = written(at.columns) ?? USUAL_MODE.columns;
  const rows = written(at.rows) ?? USUAL_MODE.rows;
  const tile = written(at.tileSize) ?? USUAL_MODE.tile;
  const opens = opensAt(columns, rows, tile);
  const background = written(at.background) ?? "";
  const { cells, tileSize, size, place } = SCRIPT_WINDOW_LIMITS;
  const color = field("background", "Background");
  return (
    <div className="splat-studio-design">
      <form
        className="splat-studio-form"
        aria-label="The window's settings"
        onSubmit={(event) => event.preventDefault()}
      >
        <Box
          title="Title and icon"
          icon={faWindowMaximize}
          isOpen={!shut.has("bar")}
          onTurn={(isOpen) => turn("bar", isOpen)}
        >
          <WordsField
            {...field("title", "Title")}
            usual={game}
            most={SCRIPT_WINDOW_TITLE_LETTERS}
            wrong={(words) =>
              NOT_IN_WORDS.test(words)
                ? "A title can't have { or } in it."
                : undefined
            }
          />
          <ChoiceField
            {...field("icon", "Icon")}
            value={written(at.icon) ?? NONE}
            from={[NONE, ...pictures]}
          />
        </Box>
        <Box
          title="Cells and color"
          icon={faTableCells}
          isOpen={!shut.has("cells")}
          onTurn={(isOpen) => turn("cells", isOpen)}
        >
          <div className="splat-studio-fields">
            <NumberField
              {...field("columns", "Columns")}
              usual={USUAL_MODE.columns}
              limits={cells}
            />
            <NumberField
              {...field("rows", "Rows")}
              usual={USUAL_MODE.rows}
              limits={cells}
            />
            <NumberField
              {...field("tileSize", "Tile size")}
              usual={USUAL_MODE.tile}
              limits={tileSize}
            />
          </div>
          <ChoiceField
            {...field("perspective", "Perspective")}
            value={written(at.perspective) ?? USUAL_MODE.perspective}
            from={SCRIPT_WINDOW_PERSPECTIVES}
          />
          <WordsField
            {...color}
            most={30}
            wrong={(words) =>
              scriptWindowColor(words) === undefined
                ? "A color's name, like green, or a code like #ff8800."
                : undefined
            }
          >
            <span className="splat-studio-colors">
              {COLORS.map((each) => (
                <button
                  key={each}
                  type="button"
                  aria-label={each}
                  title={each}
                  aria-pressed={background === each}
                  disabled={color.setting?.is === "worked out"}
                  style={{ background: each }}
                  onClick={() => color.onSet(each)}
                />
              ))}
            </span>
          </WordsField>
        </Box>
        <Box
          title="Size and place"
          icon={faUpDownLeftRight}
          isOpen={!shut.has("place")}
          onTurn={(isOpen) => turn("place", isOpen)}
        >
          <div className="splat-studio-fields">
            <NumberField
              {...field("width", "Width")}
              usual={opens.width}
              limits={size}
            />
            <NumberField
              {...field("height", "Height")}
              usual={opens.height}
              limits={size}
            />
          </div>
          <ChoiceField
            {...field("state", "State")}
            value={written(at.state) ?? SCRIPT_WINDOW_STATES[0]}
            from={SCRIPT_WINDOW_STATES}
          />
          <div className="splat-studio-fields">
            <NumberField {...field("x", "X")} limits={place} />
            <NumberField {...field("y", "Y")} limits={place} />
          </div>
        </Box>
        <Says good={why ? false : undefined}>{why}</Says>
      </form>
      <SideHandle
        label="Make the boxes wider or narrower"
        least={200}
        most={600}
        side={side}
      />
      <Mock
        title={written(at.title) || game}
        icon={written(at.icon)}
        width={written(at.width) ?? opens.width}
        height={written(at.height) ?? opens.height}
        columns={columns}
        rows={rows}
        tile={tile}
        background={background}
      />
    </div>
  );
}

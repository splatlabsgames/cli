/**
 * A game on a page, from its file to the last line: it gets the file, reads
 * it, runs it in a worker and shows it. It keeps nothing by itself. What a
 * game writes is handed to the page, which decides where that lives.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  readGameFile,
  type EndEvent,
  type GameEvent,
  type GameRead,
  type Mode,
  type OpenGame,
  type Saved,
} from "@splatscript/game-core";

import type { Pictures, Seen } from "./draw";
import { browserGame } from "./driver";
import { after, NOTHING, type Playing } from "./playing";
import { GameView } from "./view";

export type GamePlayerProps = {
  /** Where the game's file is: the address of a `.game` file. */
  src?: string;
  /** Or what is in the file. It wins over `src`. */
  file?: Uint8Array;
  /** What the game wrote before, to start with. It is read when a game starts. */
  saved?: Saved;
  /** The game wrote something: all it has written so far. */
  onSaved?(saved: Saved): void;
  /** True when a game starts, and false when it is over. */
  onPlaying?(isPlaying: boolean): void;
  /**
   * A game came to its end, with how: `ended` when it was won, lost or played
   * out, `stopped` when the player stopped it. A game that is taken off the
   * page has no end.
   */
  onEnd?(end: EndEvent): void;
  /** The file isn't a game that can be read. The sentences are shown too. */
  onProblem?(problems: string[]): void;
  /** See `browserGame`. */
  workerUrl?: string | URL;
};

const NOT_LOADED = "The game's file couldn't be loaded.";

/** What is shown of a game that runs. */
type Shown = {
  game: OpenGame;
  playing: Playing;
  mode?: Mode;
  frame?: Seen;
  picture: Pictures;
  answer(text: string): void;
  again(): void;
};

/**
 * What a player is shown of what a game says. A note or a cry is for whoever
 * makes the game, as it is in Splat Studio.
 */
const isForPlayer = (event: GameEvent) =>
  event.is !== "line" || event.kind === "out";

export function GamePlayer(props: GamePlayerProps) {
  const { src, file, workerUrl } = props;
  const source = file ?? src;
  // The newest of what the page gave, for what happens later.
  const given = useRef(props);
  useLayoutEffect(() => {
    given.current = props;
  });

  const [read, setRead] = useState<{ of: unknown; read: GameRead } | null>(
    null,
  );
  const now = read && read.of === source ? read.read : null;
  const game = now && "game" in now ? now.game : null;
  const problems = now && "problems" in now ? now.problems : null;

  useEffect(() => {
    if (source === undefined) return;
    let isWanted = true;
    const take = (read: GameRead) => {
      if (!isWanted) return;
      setRead({ of: source, read });
      if ("problems" in read) given.current.onProblem?.(read.problems);
    };
    if (typeof source !== "string") take(readGameFile(source));
    else
      void fetch(source)
        .then((answer) => {
          if (!answer.ok) throw new Error(NOT_LOADED);
          return answer.arrayBuffer();
        })
        .then(
          (bytes) => take(readGameFile(new Uint8Array(bytes))),
          () => take({ problems: [NOT_LOADED] }),
        );
    return () => {
      isWanted = false;
    };
  }, [source]);

  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    if (!game) return;
    let isOn = true;
    let isPlaying = false;
    let playing = NOTHING;
    let mode: Mode | undefined;
    let frame: Seen | undefined;
    const bitmaps = new Map<string, ImageBitmap>();
    let picture: Pictures = (name) => bitmaps.get(name);
    const told = (next: boolean) => {
      if (next === isPlaying) return;
      isPlaying = next;
      given.current.onPlaying?.(next);
    };
    const show = () => {
      if (isOn)
        setShown({ game, playing, mode, frame, picture, answer, again });
    };
    const driver = browserGame(game, {
      saved: given.current.saved,
      workerUrl,
      onWindow(laid, names) {
        [mode, frame] = [laid, undefined];
        for (const name of names) {
          const bytes = game.pictures.get(name);
          if (!bytes || bitmaps.has(name)) continue;
          // No address is made for a picture: it is drawn from its bytes.
          createImageBitmap(new Blob([bytes as BlobPart])).then(
            (bitmap) => {
              if (!isOn) return bitmap.close();
              bitmaps.set(name, bitmap);
              // A new function, so that the window is drawn again.
              picture = (file) => bitmaps.get(file);
              show();
            },
            // One that can't be read isn't drawn, as in the game's own window.
            () => {},
          );
        }
      },
      onSaved: (saved) => given.current.onSaved?.(saved),
      onEvents(events) {
        for (const event of events) {
          if (event.is === "frame") frame = event.frame;
          if (event.is === "start") told(true);
          if (event.is === "end") {
            told(false);
            given.current.onEnd?.(event);
          }
        }
        playing = after(playing, events.filter(isForPlayer));
        show();
      },
    });
    function answer(text: string) {
      // The game doesn't say what was typed: it is shown as a terminal has it.
      playing = after(playing, [{ is: "answer", text }]);
      show();
      driver.answer(text);
    }
    function again() {
      driver.again();
    }
    return () => {
      isOn = false;
      driver.end();
      told(false);
      for (const bitmap of bitmaps.values()) bitmap.close();
    };
  }, [game, workerUrl]);

  if (problems)
    return (
      <div className="splat-play-note" role="alert">
        {problems.map((problem, at) => (
          <p key={at}>{problem}</p>
        ))}
      </div>
    );
  if (!game || shown?.game !== game)
    return (
      <div className="splat-play-note" role="status">
        Getting the game…
      </div>
    );
  return (
    <GameView
      playing={shown.playing}
      mode={shown.mode}
      frame={shown.frame}
      picture={shown.picture}
      onAnswer={shown.answer}
      onAgain={shown.again}
    />
  );
}

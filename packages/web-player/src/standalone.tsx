/**
 * The player for a page with no build: one file, with React inside.
 *
 *   <div id="game" style="height: 600px"></div>
 *   <script type="module">
 *     import { playGame } from "https://…/standalone.js";
 *     playGame(document.getElementById("game"), { src: "cheese-cellar.game" });
 *   </script>
 */
import { createRoot } from "react-dom/client";
import type { Saved } from "@splatscript/game-core";

import { GamePlayer } from "./player";

/** The player's styles and the ones it needs, which the build puts in. */
declare const __SPLAT_STYLES__: string | undefined;

export type PlayGameOptions = {
  /** The address of the game's `.game` file. */
  src: string;
};

const STYLES = "splat-play-styles";

function addStyles() {
  if (typeof __SPLAT_STYLES__ !== "string" || document.getElementById(STYLES))
    return;
  const styles = document.createElement("style");
  styles.id = STYLES;
  styles.textContent = __SPLAT_STYLES__;
  document.head.append(styles);
}

/** What a game wrote, as the browser kept it. Anything else: nothing. */
function kept(key: string): Saved {
  const saved: Saved = {};
  try {
    const all: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (all && typeof all === "object" && !Array.isArray(all))
      for (const [name, text] of Object.entries(all))
        if (typeof text === "string") saved[name] = text;
  } catch {
    // A browser that keeps nothing, or something kept that isn't ours: the
    // game starts as new.
  }
  return saved;
}

function keep(key: string, saved: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(saved));
  } catch {
    // The browser keeps nothing, or is full: the game goes on, and starts
    // as new the next time.
  }
}

/**
 * Plays the game in `element`, which needs a height. What the game writes
 * is kept in this browser, by the address of its file, so the game finds it
 * the next time. It gives what takes the game away again.
 */
export function playGame(
  element: Element,
  { src }: PlayGameOptions,
): () => void {
  addStyles();
  const key = `splat-game:${new URL(src, location.href).href}`;
  const root = createRoot(element);
  root.render(
    <GamePlayer
      src={src}
      saved={kept(key)}
      onSaved={(saved) => keep(key, saved)}
    />,
  );
  return () => root.unmount();
}

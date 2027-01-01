/** The settings of a game's window, as the top of window.splatscript has them. */
import {
  scriptWindowOpening,
  type ScriptWindowLayout,
  type ScriptWindowSettings,
} from "@splatlabsgames/splat-script";

import { languageFor } from "../../packages/game-core/src/reading";
import { ownerOf } from "../../packages/game-core/src/vocabulary";
import { settingsOf } from "./settings";

export type WindowValues = ScriptWindowLayout & ScriptWindowSettings;

const splat = languageFor([], true);
const owner = ownerOf("window");

export const WINDOW_SETTINGS = settingsOf<WindowValues>(
  splat,
  owner,
  (source) => scriptWindowOpening(splat.parse(source, { owner })),
);

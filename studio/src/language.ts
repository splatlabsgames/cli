/** Splat Script in the code box: its words, and their colors. */
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { splatscript } from "@splatlabsgames/codemirror-lang-splat-script";

import { languageFor } from "../../packages/game-core/src/reading";
import { ENDING } from "./game-tree";

/** Each kind of word has a class, and page.css gives it a color. */
const WORDS = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.keyword, class: "splat-studio-keyword" },
    { tag: tags.function(tags.variableName), class: "splat-studio-step" },
    {
      tag: [tags.special(tags.variableName), tags.labelName],
      class: "splat-studio-variable",
    },
    { tag: tags.string, class: "splat-studio-string" },
    { tag: tags.number, class: "splat-studio-number" },
    { tag: tags.comment, class: "splat-studio-comment" },
  ]),
);

const made = new Map<boolean, Extension>();
const NONE: Extension = [];

/**
 * What the code box knows about a file's words. It is the same object for the
 * same kind of file, so the box can see whether it has it already.
 */
export function languageOf(path: string, hasWindow: boolean): Extension {
  if (!path.endsWith(ENDING)) return NONE;
  const ready = made.get(hasWindow);
  if (ready) return ready;
  // The words that `splat` itself plays this game with.
  const language = [splatscript(languageFor([], hasWindow)), WORDS];
  made.set(hasWindow, language);
  return language;
}

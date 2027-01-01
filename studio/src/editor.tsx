/**
 * The code box. It is CodeMirror, set up as the code-editor repo's
 * (src/editor/code-box.tsx): without what would type for the kid.
 */
import { type Ref, useImperativeHandle, useLayoutEffect, useRef } from "react";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  isolateHistory,
  redo,
  undo,
} from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  indentUnit,
} from "@codemirror/language";
import {
  Annotation,
  Compartment,
  EditorState,
  type StateEffect,
} from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";

import { changesTo } from "./changes";
import { languageOf } from "./language";

const LOOK = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--splat-ink)",
    backgroundColor: "var(--splat-paper)",
    fontSize: "16px",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--splat-studio-mono)",
    lineHeight: "1.6",
  },
  ".cm-content": { padding: "8px 0", caretColor: "var(--splat-ink)" },
  ".cm-cursor": { borderLeftColor: "var(--splat-ink)", borderLeftWidth: "2px" },
  ".cm-gutters": {
    color: "var(--splat-ink-quiet)",
    backgroundColor: "var(--splat-tint)",
    borderRight: "1px solid var(--splat-edge-soft)",
  },
  ".cm-activeLine, .cm-activeLineGutter": {
    backgroundColor: "var(--splat-studio-line)",
  },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
    { backgroundColor: "var(--splat-studio-selected)" },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "var(--splat-accent-soft)",
    outline: "1px solid var(--splat-accent)",
  },
});

/** The page's rules allow the one style that CodeMirror adds, by this. */
const nonce =
  document.querySelector<HTMLMetaElement>('meta[name="nonce"]')?.content ?? "";

/** How long after Escape the Tab key still leaves the box. */
const LEAVE_WITHIN = 10_000;

/** Words that came from outside the box, and weren't typed in it. */
const fromOutside = Annotation.define<boolean>();

/** What the box knows about the file's words, which can change. */
const LANGUAGE = new Compartment();

/** A file that was in the box, to put back as it was left. */
type Left = { state: EditorState; scroll: StateEffect<unknown> };

/**
 * A file to type in, at a line if there is one. A new one is another object,
 * also for the same place.
 */
export type Place = { path: string; line?: number };

/** What can be done to the open file from outside the box. */
export type EditorHandle = {
  /** Puts other words in the file, as typing does: Undo takes them back. */
  type: (text: string) => void;
  undo: () => void;
  redo: () => void;
};

type Props = {
  ref?: Ref<EditorHandle>;
  /** The box is there, and isn't shown: something else shows the file. */
  isHidden?: boolean;
  /** The file in the box. Each has its own undo, and its own place. */
  id: number;
  path: string;
  text: string;
  /** The game has a window of its own, and so has words for it. */
  hasWindow: boolean;
  /** The ids of the files that are still open: the others are forgotten. */
  open: ReadonlySet<number>;
  /** The id of what says how to leave the box with the keyboard. */
  hint: string;
  place: Place | null;
  onType: (text: string) => void;
};

export function Editor(props: Props) {
  const { id, path, text, hasWindow, open, place, isHidden, ref } = props;
  const placeRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const shown = useRef<number | null>(null);
  const left = useRef(new Map<number, Left>());
  const wentTo = useRef<Place | null>(null);
  // The newest callbacks, for a box that is made only once.
  const now = useRef(props);
  useLayoutEffect(() => {
    now.current = props;
  });

  useImperativeHandle(
    ref,
    () => ({
      type(text) {
        const view = viewRef.current;
        const before = view?.state.doc.toString();
        if (view && before !== undefined && before !== text)
          view.dispatch({ changes: changesTo(before, text) });
      },
      undo: () => void (viewRef.current && undo(viewRef.current)),
      redo: () => void (viewRef.current && redo(viewRef.current)),
    }),
    [],
  );

  useLayoutEffect(() => {
    const view = new EditorView({ parent: placeRef.current! });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
      shown.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const view = viewRef.current!;
    const language = languageOf(path, hasWindow);
    const start = () =>
      EditorState.create({
        doc: text,
        extensions: [
          EditorView.cspNonce.of(nonce),
          lineNumbers(),
          history(),
          drawSelection(),
          indentOnInput(),
          indentUnit.of("  "),
          bracketMatching(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          // A long line goes on to the next row, so nothing is off the side.
          EditorView.lineWrapping,
          LANGUAGE.of(language),
          LOOK,
          EditorView.contentAttributes.of(() => ({
            "aria-label": `The words in ${now.current.path}`,
            "aria-describedby": now.current.hint,
          })),
          EditorView.domEventHandlers({
            keydown(event, box) {
              if (event.key !== "Escape" || event.isComposing) return false;
              box.setTabFocusMode(LEAVE_WITHIN);
              return true;
            },
          }),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((one) => one.annotation(fromOutside))
            )
              now.current.onType(update.state.doc.toString());
          }),
        ],
      });

    if (shown.current !== id) {
      if (shown.current !== null)
        left.current.set(shown.current, {
          state: view.state,
          scroll: view.scrollSnapshot(),
        });
      const back = left.current.get(id);
      shown.current = id;
      view.setState(back?.state ?? start());
      if (back) view.dispatch({ effects: back.scroll });
    }
    // The file has another name now, or the game has a window or none.
    if (LANGUAGE.get(view.state) !== language)
      view.dispatch({ effects: LANGUAGE.reconfigure(language) });
    const before = view.state.doc.toString();
    if (before !== text)
      // Undo takes it back, by itself: Format may not be what was wanted.
      view.dispatch({
        changes: changesTo(before, text),
        annotations: [fromOutside.of(true), isolateHistory.of("full")],
      });
    if (place && place !== wentTo.current && place.path === path && !isHidden) {
      wentTo.current = place;
      if (place.line !== undefined) {
        const { doc } = view.state;
        const { from } = doc.line(Math.min(doc.lines, Math.max(1, place.line)));
        view.dispatch({
          selection: { anchor: from },
          effects: EditorView.scrollIntoView(from, { y: "center" }),
        });
      }
      view.focus();
    }
  }, [id, path, text, hasWindow, place, isHidden]);

  useLayoutEffect(() => {
    for (const each of left.current.keys())
      if (!open.has(each)) left.current.delete(each);
  }, [open]);

  return (
    <div className="splat-studio-editor" ref={placeRef} hidden={isHidden} />
  );
}

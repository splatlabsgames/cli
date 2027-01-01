/**
 * The settings written out at the top of a script, such as `my columns = 16`:
 * reading them, and writing one without moving anything else. All of it is
 * done with the language's own reading of a script, which it has for its block
 * editor. There is nothing of a page in here.
 */
import {
  blockSegments,
  firstLine,
  insertWords,
  SCRIPT_PLAIN_AT,
  scriptValueDumped,
  TOP,
  withSlot,
  type BlockLine,
  type ScriptOwner,
  type SplatScript,
} from "@splatlabsgames/splat-script";

/** What a script says of one setting. `line` counts from 1. */
export type Setting<Value> = { line: number } & (
  | { is: "written"; value: Value }
  /** Written out, but it won't do. `words` are as the script has them. */
  | { is: "wrong"; words: string }
  /** Worked out as the game goes, so nothing here can change it. */
  | { is: "worked out" }
);

export type Settings<Values> = {
  /** Each setting the top of a script has. The last of one counts. */
  read(source: string): { [Key in keyof Values]?: Setting<Values[Key]> };
  /**
   * The script with a setting written. Null: it can't be written here, and
   * the script stays as it is.
   */
  write<Key extends keyof Values>(
    source: string,
    key: Key,
    value: Values[Key],
  ): string | null;
  /** The script without a setting's lines, or null if one is worked out. */
  remove(source: string, key: keyof Values): string | null;
};

/** The words a kid can't have in a setting: they mean something to a script. */
export const NOT_IN_WORDS = /[{}]/;

type Step = { line: BlockLine; word?: string };

/**
 * The settings of one kind of script. `decode` gives what a script's top
 * writes out, as the language reads it: for a window, `scriptWindowOpening`.
 */
export function settingsOf<Values extends Record<string, string | number>>(
  splat: SplatScript,
  owner: ScriptOwner,
  decode: (source: string) => Partial<Values>,
): Settings<Values> {
  type Key = keyof Values & string;
  const read = (source: string) => splat.blocks.read(source, owner);
  /** How a line begins, before its value: "my columns = ". */
  const leadOf = ({ line, word }: Pick<Step, "line"> & { word?: string }) => {
    const [lead] = blockSegments(splat, line, word).segments;
    return lead?.type === "words"
      ? lead.text.trim().replace(/\s+/g, " ").toLowerCase()
      : "";
  };
  // Which setting a word is for: the one its own example sets. A line whose
  // value won't do reads as no word at all, so it is known by how it begins.
  const keys = new Map<string, Key>();
  const leads = new Map<string, Key>();
  const examples = new Map<Key, { words: string; id: string }>();
  for (const { id, example } of splat.wordsFor(owner)) {
    const [key] = Object.keys(decode(example)) as Key[];
    const [block] = read(example).blocks;
    if (key === undefined || block?.kind !== "step") continue;
    keys.set(id, key);
    leads.set(leadOf(block), key);
    if (!examples.has(key)) examples.set(key, { words: example, id });
  }

  /** The lines at the top that are settings, in the order written. */
  const steps = (blocks: ReturnType<typeof read>) =>
    blocks.blocks.flatMap((block, at) => {
      if (block.kind !== "step") return [];
      const key =
        block.word === undefined
          ? leads.get(leadOf(block))
          : keys.get(block.word);
      return key === undefined ? [] : [{ at, key, step: block as Step }];
    });
  /** The part of a line that is its value, when it is one plain part. */
  const valueIn = ({ line, word }: Step) => {
    const [, ...rest] = blockSegments(splat, line, word).segments;
    const [value] = rest;
    return rest.length === 1 && value && "end" in value ? value : undefined;
  };
  const settingOf = (key: Key, step: Step): Setting<Values[Key]> => {
    const line = step.line.number;
    const value = decode(step.line.raw)[key];
    if (value !== undefined) return { is: "written", value, line };
    const written = valueIn(step);
    return written && (written.type === "number" || written.type === "text")
      ? { is: "wrong", words: written.text, line }
      : { is: "worked out", line };
  };
  /** A line of its own for a value, made from a word's example. */
  const lineWith = (example: string, words: string) => {
    const [block] = read(example).blocks;
    const slot = block?.kind === "step" ? valueIn(block as Step) : undefined;
    return slot && withSlot(example, slot, words);
  };
  const readAll = (source: string) => {
    const all: { [K in keyof Values]?: Setting<Values[K]> } = {};
    for (const { key, step } of steps(read(source)))
      all[key] = settingOf(key, step);
    return all;
  };

  return {
    read: readAll,
    write(source, key, value) {
      const example = examples.get(key as Key);
      if (!example) return null;
      if (typeof value === "string" && NOT_IN_WORDS.test(value)) return null;
      const words =
        typeof value === "number"
          ? String(value)
          : scriptValueDumped(value.replaceAll("@", SCRIPT_PLAIN_AT));
      const blocks = read(source);
      const all = steps(blocks);
      const last = all.findLast((each) => each.key === key);
      let next: string | undefined;
      if (last) {
        const slot = valueIn(last.step);
        // What the script works out stays the script's.
        if (!slot || settingOf(last.key, last.step).is === "worked out")
          return null;
        last.step.line.raw = withSlot(last.step.line.raw, slot, words);
        next = splat.blocks.write(blocks);
      } else {
        const line = lineWith(example.words, words);
        if (line === undefined) return null;
        const rule = blocks.blocks.findIndex(({ kind }) => kind === "rule");
        const top = all.findLast(({ at }) => rule < 0 || at < rule);
        next = insertWords(splat, source, owner, line, {
          container: TOP,
          index: top ? top.at + 1 : 0,
        })?.source;
      }
      if (next === undefined) return null;
      // Only what reads back as it was asked for is taken.
      // (A number past its limit would read back as the limit.)
      const now = readAll(next)[key as Key];
      const asked =
        typeof value === "number"
          ? value
          : decode(lineWith(example.words, words) ?? "")[key as Key];
      return now?.is === "written" && asked !== undefined && now.value === asked
        ? next
        : null;
    },
    remove(source, key) {
      const blocks = read(source);
      const mine = steps(blocks).filter((each) => each.key === key);
      if (!mine.length) return source;
      if (
        mine.some(({ step }) => settingOf(key as Key, step).is === "worked out")
      )
        return null;
      const gone = new Set(mine.map(({ at }) => at));
      // What comes after the first of them has its empty lines, if those
      // are more. Nothing is left empty at the very top.
      const [first] = mine;
      const after = blocks.blocks[first!.at + 1];
      if (after && !gone.has(first!.at + 1)) {
        const line = firstLine(after);
        const { before } = first!.step.line;
        if (first!.at === 0) line.before = [];
        else if (before.length > line.before.length) line.before = before;
      }
      blocks.blocks = blocks.blocks.filter((_, at) => !gone.has(at));
      const next = splat.blocks.write(blocks);
      return readAll(next)[key as Key] === undefined ? next : null;
    },
  };
}

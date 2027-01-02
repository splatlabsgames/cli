/**
 * What to change in the editor to have a file's new words in it. There is
 * nothing of a page in here.
 */

/** One place to change, by its letters in the old words. */
export type Change = { from: number; to: number; insert: string };

/** The words, and the spaces and line ends before each and after the last. */
const pieces = (text: string) => ({
  words: text.match(/\S+/g) ?? [],
  gaps: text.split(/\S+/),
});

/**
 * The smallest changes there are, so that whoever is typing stays in the same
 * place. Formatting only changes the spaces between words. For anything else,
 * it is the part between what is the same at both ends.
 */
export function changesTo(before: string, after: string): Change[] {
  const old = pieces(before);
  const now = pieces(after);
  if (
    old.words.length === now.words.length &&
    old.words.every((word, at) => word === now.words[at])
  ) {
    const changes: Change[] = [];
    let from = 0;
    old.gaps.forEach((gap, at) => {
      const to = from + gap.length;
      if (gap !== now.gaps[at])
        changes.push({ from, to, insert: now.gaps[at]! });
      from = to + (old.words[at]?.length ?? 0);
    });
    return changes;
  }
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end))
    end += 1;
  return [
    {
      from: start,
      to: before.length - end,
      insert: after.slice(start, after.length - end),
    },
  ];
}

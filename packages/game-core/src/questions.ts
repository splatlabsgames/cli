/**
 * What the player is asked, and what they typed: a number from a list, one
 * of its lines, or enough of one to know which is meant.
 */

/** What the player sees before what they type. */
export const PROMPT = "> ";

/** What there is to pick from, as lines to show. */
export const listed = (answers: readonly string[]) =>
  answers.map((answer, at) => `${at + 1}. ${answer}`);

const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Which of a list was meant, by its place in it, or undefined when it can't
 * be told. `anywhere`: words from the middle of one will do ("rosa" for
 * "Talk to Rosa").
 */
export function pickedFrom(
  answers: readonly string[],
  typed: string,
  anywhere = false,
): number | undefined {
  const said = plain(typed);
  if (!said) return undefined;
  const all = answers.map(plain);
  const same = all.indexOf(said);
  if (same >= 0) return same;
  if (/^\d+\.?$/.test(said)) {
    const at = parseInt(said, 10) - 1;
    return at >= 0 && at < all.length ? at : undefined;
  }
  for (const fits of [
    (answer: string) => answer.startsWith(said),
    (answer: string) => anywhere && ` ${answer}`.includes(` ${said}`),
  ]) {
    const found = all.flatMap((answer, at) => (fits(answer) ? [at] : []));
    if (found.length === 1) return found[0];
    if (found.length) return undefined;
  }
  return undefined;
}

/**
 * What to type for each of a list, so that it is the one picked: its number,
 * or its own words where that number is another one's words. Undefined when
 * one of them can't be picked by either, and then none is given.
 */
export function typedFor(
  answers: readonly string[],
  anywhere = false,
): string[] | undefined {
  const typed = answers.map((answer, at) =>
    [String(at + 1), answer].find(
      (tried) => pickedFrom(answers, tried, anywhere) === at,
    ),
  );
  return typed.every((each) => each !== undefined) ? typed : undefined;
}

/** What was typed, made tidy: no spaces at the ends or doubled. */
export const tidied = (typed: string, letters: number) =>
  Array.from(
    typed
      .replace(/\p{Cc}/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, letters)
    .join("")
    .trim();

/** Whether the player wants to stop playing. */
export const isStop = (typed: string) => ["q", "quit"].includes(plain(typed));

/** What is wrong with an answer that isn't on the list. */
export const notListed = (count: number) =>
  count === 1 ? "Type 1." : `Type a number from 1 to ${count}.`;

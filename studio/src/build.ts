/**
 * The Build panel's problems: what is wrong with the open game, found again
 * each time something in it changes. There is nothing of a page in here.
 */
import type { Checked, Problem } from "./backend";

/** How long after the last change a check begins. */
export const PAUSE = 400;

export type Build = {
  /** Null: no check is over yet. */
  found: Checked | null;
  isChecking: boolean;
};

export const UNKNOWN: Build = { found: null, isChecking: false };

/** What to check. */
type Ask = {
  game: string;
  /** What is typed and not saved, by the files' paths. */
  unsaved: Readonly<Record<string, string>>;
  /** Another one each time the files on the disk may be others. */
  files: unknown;
};

const isSameText = (
  one: Ask["unsaved"],
  other: Ask["unsaved"],
  paths = Object.keys(one),
) =>
  paths.length === Object.keys(other).length &&
  paths.every((path) => one[path] === other[path]);

/**
 * Checks a game once nothing has changed for a moment. One check goes on at a
 * time: when something changes meanwhile, there is another after it.
 */
export class Builder {
  #now = UNKNOWN;
  #asked: Ask | null = null;
  #isDue = false;
  #isGoing = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #check: (game: string, unsaved: Ask["unsaved"]) => Promise<Checked>;
  readonly #show: (now: Build) => void;

  constructor(
    check: (game: string, unsaved: Ask["unsaved"]) => Promise<Checked>,
    show: (now: Build) => void,
  ) {
    this.#check = check;
    this.#show = show;
  }

  /** Something may have changed. With null, no game is open. */
  changed(ask: Ask | null) {
    const before = this.#asked;
    if (
      ask?.game === before?.game &&
      ask?.files === before?.files &&
      isSameText(ask?.unsaved ?? {}, before?.unsaved ?? {})
    )
      return;
    this.#asked = ask;
    this.#isDue = ask !== null;
    const isOther = ask?.game !== before?.game;
    // What was wrong with another game is nothing of this one's.
    if (isOther) this.#tell(UNKNOWN);
    this.#wait(isOther ? 0 : PAUSE);
  }

  /** The page is gone. */
  stop() {
    clearTimeout(this.#timer);
    this.#asked = null;
    this.#isDue = false;
  }

  #tell(now: Build) {
    this.#now = now;
    this.#show(now);
  }

  #wait(time: number) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.#begin();
    }, time);
  }

  async #begin() {
    const ask = this.#asked;
    if (this.#isGoing || !this.#isDue || !ask) return;
    this.#isGoing = true;
    this.#isDue = false;
    this.#tell({ ...this.#now, isChecking: true });
    const found = await this.#check(ask.game, ask.unsaved).catch(
      (error: unknown): Checked => ({
        problems: [],
        error:
          error instanceof Error ? error.message : "The game can't be checked.",
      }),
    );
    this.#isGoing = false;
    if (this.#asked?.game === ask.game)
      this.#tell({ found, isChecking: false });
    // What changed meanwhile has had its pause, if no timer goes on.
    if (this.#timer === undefined) void this.#begin();
  }
}

const isError = ({ severity }: Problem) => severity === "error";

/** The errors first, as a game with one doesn't run. */
export const inOrder = (problems: readonly Problem[]) => [
  ...problems.filter(isError),
  ...problems.filter((problem) => !isError(problem)),
];

const counted = (count: number, what: string) =>
  count ? [`${count} ${what}${count === 1 ? "" : "s"}`] : [];

export const NO_ERRORS = "No errors found";

/** What can be beside that. */
export const FRIENDLY = [
  ..."😀😄😊😎🤩🥳🤗😺🐶🐱🐸🐵🦊🐼🐧🦄🐙🦖🐝🦋🌈🌟🎉🚀🍕🍦🎈🏆👍🙌",
];

/** One of those. `at` is from 0, and under 1. */
export const friendly = (at = Math.random()) =>
  FRIENDLY[Math.floor(at * FRIENDLY.length)]!;

/** How it is with the game, in a few words. */
export function outcome({ problems, error }: Checked) {
  if (error) return { text: "Can't be checked", isGood: false };
  const errors = problems.filter(isError).length;
  return {
    text:
      [
        ...counted(errors, "error"),
        ...counted(problems.length - errors, "warning"),
      ].join(", ") || NO_ERRORS,
    isGood: !errors,
  };
}

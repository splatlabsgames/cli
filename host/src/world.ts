/**
 * What a game folder's game is at: the hero's things, who is hurt, which
 * level is being played. All of it is plain values, so it can be kept as
 * JSON and gone on with.
 */
import {
  SCRIPT_TEST_RULES,
  SCRIPT_WINDOW_EVENTS,
  scriptIdKey,
} from "@splatlabsgames/splat-script";

import type { Color } from "./colors";
import type { Place } from "./messages";

/**
 * What can happen to a game's window: it opens, it is closed, it is put
 * away, it is made as big as the screen, or its size changes. Each is the
 * rule of the language's that starts for it.
 */
export type WindowEvent =
  (typeof SCRIPT_WINDOW_EVENTS)[keyof typeof SCRIPT_WINDOW_EVENTS];

/**
 * The language's five rules for testing a script, by the ids of its words
 * for them: `before testing`, `before test`, `when testing`, `after test` and
 * `after testing`.
 */
export type TestRule =
  "before_testing" | "before_test" | "testing" | "after_test" | "after_testing";

/**
 * `splat test` starts one of a script's rules for testing. `name`: of its
 * tests, the one with this name, and without it the one that has none.
 * `halt`: what the script was doing is stopped first, as it was a test that
 * didn't get done.
 */
export type Testing = { is: TestRule; name?: string; halt?: true };

/** Something that happened to one of them, for its script's next turn. */
export type Happening =
  | {
      is: "talked_to" | "looked_at" | "hurt" | "beaten" | "hero_enters";
    }
  | Testing
  | { is: "thing_beaten"; who: string }
  | { is: WindowEvent };

/** Whether what happened is one of the rules for testing being started. */
export const isTesting = (happening: Happening): happening is Testing =>
  SCRIPT_TEST_RULES.has(happening.is);

export type Body = {
  /** What `my name = …` says. */
  name?: string;
  /** Absent: it has none, so it can't be attacked. */
  health?: number;
  /** The most it has had. */
  most?: number;
  damage?: number;
  /** What its script says is in this, and its name in the menu. */
  color?: Color;
  beaten?: true;
  /** Beaten, and its last rule is over: the others have been told. */
  gone?: true;
  /** A thing that is out of the menu, until it is brought back. */
  hidden?: true;
  /** A level that no menu has the way to. */
  locked?: true;
  /**
   * In a game with a window: the words for its picture, the cell it is in,
   * and the way it faces. It is drawn once it has the first three.
   */
  picture?: string;
  column?: number;
  row?: number;
  direction?: "left" | "right" | "up" | "down";
};

export type BeenTo = {
  /** Its script's ref. */
  ref: string;
  /** Its things have started too. */
  things?: true;
};

/**
 * How far along the start is: the game's script has begun, or the hero's,
 * or the level's, or its things. Then the hero is `in` it.
 */
export type Phase = "game" | "hero" | "level" | "things" | "in";

export type World = {
  phase: Phase;
  /** The level being played, and the one to go to next, by ref. */
  level?: string;
  next?: string;
  /** What the game's script played before the hero's had begun. */
  first?: string;
  /** The levels the hero has been to, in that order. */
  been: BeenTo[];
  /** The ways out each level's script has said, by its ref. */
  leads: Record<string, string[]>;
  bodies: Record<string, Body>;
  coins: number;
  bag: { name: string; count: number }[];
  /** By who it happened to. */
  happened: Record<string, Happening[]>;
  /** How it ended, with the words for it. */
  ending?: string;
  /** What the window's script has set, in a game with a window. */
  window?: {
    background?: string;
    title?: string;
    icon?: string;
    /** Where scripts have put it, and how. The player may have moved it since. */
    place?: Place;
  };
};

/**
 * What happens to a window that was `before` and is now as `now` says, where
 * it says: the rules that start for it. Nothing starts for a window that is
 * moved, or goes back to normal, or whose size wasn't known before.
 */
export function windowEvents(before: Place, now: Place): WindowEvent[] {
  const events: WindowEvent[] = [];
  if (now.state !== undefined && now.state !== (before.state ?? "normal")) {
    if (now.state === "minimized") events.push(SCRIPT_WINDOW_EVENTS.minimize);
    if (now.state === "maximized") events.push(SCRIPT_WINDOW_EVENTS.maximize);
  }
  const resized = (["width", "height"] as const).some(
    (side) =>
      now[side] !== undefined &&
      before[side] !== undefined &&
      now[side] !== before[side],
  );
  if (resized) events.push(SCRIPT_WINDOW_EVENTS.resize);
  return events;
}

export const HERO = "Hero";
export const GAME = "Game";
export const WINDOW = "Window";
/** The health a hero has whose script doesn't say. */
const HERO_HEALTH = 10;

export const newWorld = (): World => ({
  phase: "game",
  been: [],
  leads: {},
  bodies: { [HERO]: { health: HERO_HEALTH, most: HERO_HEALTH } },
  coins: 0,
  bag: [],
  happened: {},
});

export const bodyOf = (world: World, ref: string): Body =>
  (world.bodies[ref] ??= {});

export const countOf = ({ bag }: World, item: string): number =>
  bag.find(({ name }) => scriptIdKey(name) === scriptIdKey(item))?.count ?? 0;

/** Puts something in the bag, or takes one out. False when it isn't there. */
export function changeBag(world: World, item: string, by: 1 | -1): boolean {
  const key = scriptIdKey(item);
  const there = world.bag.find(({ name }) => scriptIdKey(name) === key);
  if (there) there.count += by;
  else if (by < 0) return false;
  else world.bag.push({ name: item, count: 1 });
  world.bag = world.bag.filter(({ count }) => count > 0);
  return true;
}

/**
 * How a sentence names one: a name in small letters gets a "the", so
 * goblin.splatscript is "the goblin", and Rosa.splatscript is "Rosa".
 */
export const called = (name: string) =>
  /^(?:the|an?|my|our) /i.test(name) || !/^\p{Ll}/u.test(name)
    ? name
    : `the ${name}`;

export const capital = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

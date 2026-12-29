/**
 * What a game folder's game is at: the hero's things, who is hurt, which
 * level is being played. All of it is plain values, so it can be kept as
 * JSON and gone on with.
 */
import { scriptIdKey } from "@splatlabsgames/splat-script";

import type { Color } from "./colors";

/** Something that happened to one of them, for its script's next turn. */
export type Happening =
  | { is: "talked_to" | "looked_at" | "hurt" | "beaten" | "hero_enters" }
  | { is: "thing_beaten"; who: string };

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
};

export const HERO = "Hero";
export const GAME = "Game";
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

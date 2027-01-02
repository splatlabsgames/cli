/**
 * What the terminal's words do: a player for its vocabulary. It works on a
 * Stagehand, which is the game being played, and keeps nothing itself.
 */
import {
  isScriptList,
  NOTHING,
  SCRIPT_TEST_RULES,
  scriptPointer,
  scriptValueText,
  type ScriptWindowSettings,
  type SplatScript,
} from "@splatlabsgames/splat-script";
import {
  createScriptPlayer,
  type ScriptLastingStep,
  type ScriptPlayer,
  type ScriptPlayerOptions,
  type ScriptTurn,
} from "@splatlabsgames/splat-script/player";

import { type Color, colorIn, cried, inColor, lineOf } from "./colors";
import type { Member } from "./folder";
import type { AskChoice, Cursor, Line, Mode, Place } from "./messages";
import { listed, notListed, pickedFrom, tidied, typedFor } from "./questions";
import { TESTING } from "./testing";
import { ANSWER_LETTERS, type HasCheck } from "./vocabulary";
import {
  bodyOf,
  called,
  capital,
  changeBag,
  countOf,
  GAME,
  type Happening,
  HERO,
  isTesting,
  WINDOW,
  windowEvents,
  type World,
} from "./world";

export type Words = {
  args: {
    coins?: number;
    health?: number;
    damage?: number;
  };
  kind: "thing" | "level" | "game" | "window";
};

/** Something the player is asked. */
export type Question = {
  /** The script and the step that ask. */
  key: string;
  lines: Line[];
  /** Why an answer won't do, if it won't. */
  wrong(typed: string): string | undefined;
  /** The answers to pick from, when it is one of a list. */
  choices?: AskChoice[];
};

export type Stagehand = {
  world: World;
  /**
   * Those who were there as "splat test" began, by ref: no rule of theirs
   * for the start is started.
   */
  unstarted: ReadonlySet<string>;
  /**
   * A test, or one of the rules around the tests, was still going when
   * another rule took over from it. "waiting": it was put by then, for a
   * rule it had started with a broadcast or a spy, and that rule is the one
   * that was taken over from.
   */
  cut: false | "going" | "waiting";
  /**
   * The scripts, by ID, that had a rule for testing put by as their last
   * turn ended. The language drops what is put by before it says that a
   * rule is let go, so this is how it is known then.
   */
  held: Set<string>;
  /** How the game's window is laid out. Absent: it has none. */
  mode: Mode | undefined;
  /** Where the window is, as far as is known, and how. */
  placed: Place;
  /** Where scripts have put it since the last answer, for whoever has it. */
  moves: Place;
  show(line: Line): void;
  /**
   * Where the terminal's cursor is now, with what was shown since it was
   * last looked at. Undefined when there is no terminal.
   */
  cursor(): Cursor | undefined;
  /** Says that something changed, so a rule may start next tick. */
  stir(): void;
  /** Something happened to one of them: its script hears of it next turn. */
  tell(ref: string, happening: Happening): void;
  /** What the player is asked now: the first question of a tick. */
  question: Question | undefined;
  /** What was typed for the question with this key. */
  answer: { key: string; typed: string } | undefined;
  /** Whom an ID names, from the level being played. */
  find(id: string): Member | undefined;
  levels: readonly Member[];
  /**
   * The things of a family that are in the level being played, by the
   * family's name (scriptIdKey). Undefined: no family has it.
   */
  family(name: string): readonly Member[] | undefined;
  nameOf(ref: string): string;
  /** Takes some health: from the hero, or from a thing. */
  hit(ref: string, by: string): void;
  beat(ref: string): void;
  /** The last rule of one that was beaten is over. */
  gone(ref: string): void;
};

/** Whether a run is of one of the five rules for testing. */
const isForTesting = (
  program: { rules: readonly { event: string }[] },
  run: { rule: number },
) => SCRIPT_TEST_RULES.has(program.rules[run.rule]?.event ?? "");

const MOST_COINS = 999_999;

export function createWords(
  splat: SplatScript,
  hand: Stagehand,
  options: Pick<
    ScriptPlayerOptions<Words>,
    "sources" | "files" | "exit" | "now" | "onError"
  >,
): ScriptPlayer<Words> {
  type Turn = ScriptTurn<Words>;
  const out = (text: string) => hand.show({ kind: "out", text });
  const self = (turn: Turn) => bodyOf(hand.world, turn.world.id ?? "");
  /** The color a value names, or undefined for none, with a remark if it isn't one. */
  const colorOf = (
    turn: Turn,
    value: Parameters<Turn["value"]>[0],
  ): Color | undefined => {
    const held = turn.value(value);
    if (held === NOTHING) return undefined;
    const words =
      typeof held === "string" ? turn.filledIn(held) : scriptValueText(held);
    const color = colorIn(words);
    if (color === undefined)
      turn.report(`"${words}" isn't a color, so it has none`);
    return color === "normal" ? undefined : color;
  };
  /** Moves the cursor to a column or a row, if the value is a number. */
  const moveCursor = (
    turn: Turn,
    value: Parameters<Turn["value"]>[0] | undefined,
    to: "column" | "row",
  ) => {
    const held = value === undefined ? NOTHING : turn.value(value);
    const number =
      typeof held === "string" ? Number(turn.filledIn(held)) : held;
    if (typeof number !== "number" || !Number.isFinite(number)) {
      turn.report(`A ${to} is a number, so the cursor stays where it is`);
      return;
    }
    hand.show({ kind: "cursor", text: "", [to]: Math.round(number) });
  };
  /** Something a script says, in its own color unless another is given. */
  const said = (
    turn: Turn,
    text: string,
    color = hand.world.bodies[turn.world.id ?? ""]?.color,
  ) => lineOf(inColor(turn.filledIn(text), color));
  const pointerTo = ({ kind, ref, id }: Member) =>
    scriptPointer<Words["kind"]>(
      kind === "level" || kind === "game" || kind === "window" ? kind : "thing",
      ref,
      id,
    );

  /**
   * A step that asks: it is over once `take` has used what was typed. `ask`
   * gives the question, with its `words` alone, or what to do in its place
   * when there is nothing to ask. In a test, a spy's answer is taken just
   * as a typed one is, and nobody is asked.
   */
  const asks = (
    ask: (
      turn: Turn,
      args: Parameters<ScriptLastingStep<Words>["going"]>[1],
    ) =>
      | (Omit<Question, "key"> & { words: string; take(typed: string): void })
      | (() => void)
      | undefined,
  ): ScriptLastingStep<Words> => ({
    asks: {
      question(turn, args) {
        const question = ask(turn, args);
        return typeof question === "object" ? question.words : undefined;
      },
      answer(turn, args, answer) {
        const question = ask(turn, args);
        if (typeof question !== "object") return false;
        if (question.wrong(answer) !== undefined) return false;
        question.take(answer);
        return true;
      },
    },
    going(turn, args) {
      const { run } = turn.state;
      const key = `${turn.world.id}|${run?.rule}|${run?.fn ?? ""}|${run?.step}`;
      const question = ask(turn, args);
      if (typeof question === "function") question();
      if (typeof question !== "object") return false;
      if (hand.answer?.key === key) {
        question.take(hand.answer.typed);
        hand.answer = undefined;
        return false;
      }
      const { lines, wrong, choices } = question;
      hand.question ??= { key, lines, wrong, ...(choices ? { choices } : {}) };
      return true;
    },
  });

  /** Hides a thing, or brings it back. */
  const hide = (turn: Turn, ref: string | undefined, hidden: boolean) => {
    const found = ref === undefined ? undefined : hand.find(ref);
    if (found?.kind !== "thing") {
      turn.report(
        `That isn't a thing in a level, so it can't be ${hidden ? "hidden" : "brought back"}`,
      );
      return;
    }
    const body = bodyOf(hand.world, found.ref);
    if (hidden) body.hidden = true;
    else delete body.hidden;
    hand.stir();
  };
  /** Locks a level, or takes its lock off. */
  const lock = (turn: Turn, id: string, locked: boolean) => {
    const found = hand.find(id);
    if (found?.kind !== "level") {
      turn.report(
        `That isn't a level, so it can't be ${locked ? "locked" : "unlocked"}`,
      );
      return;
    }
    const body = bodyOf(hand.world, found.ref);
    if (locked) body.locked = true;
    else delete body.locked;
    hand.stir();
  };

  const end = (turn: Turn, words: string) => {
    hand.world.ending ??= words;
    turn.nextTick();
  };

  /**
   * A game with a window says what its settings do. The words are the
   * language's, which has checked what each is given.
   */
  const { mode } = hand;
  /** Where the window is and how, as far as is known: else as it opened. */
  const known = (): Place => ({
    ...(mode ? { width: mode.width, height: mode.height } : {}),
    state: "normal",
    ...hand.placed,
  });
  /** Puts the window somewhere, or changes how it is. */
  const put = (place: Place) => {
    // Its rules start as for a window that the player changed.
    for (const is of windowEvents(known(), place)) hand.tell(WINDOW, { is });
    const { window = {} } = hand.world;
    hand.world.window = window;
    window.place = { ...window.place, ...place };
    // Read back as it was asked, until the window itself says otherwise.
    Object.assign(hand.placed, place);
    Object.assign(hand.moves, place);
    hand.stir();
  };
  const window: ScriptPlayerOptions<Words>["window"] = mode && {
    is: (id) => id === WINDOW,
    read(_turn, what) {
      switch (what) {
        case "columns":
        case "rows":
          return mode[what];
        case "title":
        case "icon":
        case "background":
          return hand.world.window?.[what];
        default:
          // Where the window is now, which the player may have changed.
          return known()[what];
      }
    },
    set(_turn, setting, value) {
      const set: Partial<ScriptWindowSettings> = { [setting]: value };
      const { title, icon, background, ...place } = set;
      const shows = { title, icon, background };
      for (const key of ["title", "icon", "background"] as const)
        if (shows[key] !== undefined)
          (hand.world.window ??= {})[key] = shows[key];
      if (Object.keys(place).length) put(place);
      else hand.stir();
    },
    // What the hero and a thing say of themselves is kept with the rest of
    // them, and the window draws it (Frame.things).
    placed: {
      read: (_turn, id, what) => hand.world.bodies[id ?? ""]?.[what],
      set(_turn, id, what, value) {
        Object.assign(bodyOf(hand.world, id), { [what]: value });
        hand.stir();
      },
    },
    // (It shows from the start, and nothing hides it yet: `show` does nothing.)
  };

  const starts = {
    script: "when_start",
    game: "game_starts",
    hero: "hero_join",
    level: "level_starts",
    thing: "when_start",
    window: "when_start",
  } as const;

  return createScriptPlayer<Words>(splat, {
    ...options,
    ...(window ? { window } : {}),
    starts(turn) {
      if (!turn.fresh || hand.unstarted.has(turn.world.id ?? "")) return;
      for (const event of new Set(Object.values(starts))) turn.fire(event);
    },
    events(turn) {
      const { happened } = hand.world;
      const mine: Happening[] = happened[turn.world.id ?? ""] ?? [];
      if (!mine.length) return;
      delete happened[turn.world.id ?? ""];
      hand.stir();
      for (const each of mine) {
        if (each.is === "beaten") turn.stop();
        if (each.is === "thing_beaten")
          turn.fire(
            each.is,
            (rule) => turn.thing(turn.ruleArgs(rule).id ?? "") === each.who,
          );
        else if (isTesting(each)) {
          if (each.halt) {
            // Nothing of what was stopped goes on beside what starts now:
            // not its rule, nor those beside it, nor what it asked.
            turn.stop();
            turn.state.tracks = undefined;
            hand.question = undefined;
          }
          // A test by its name as it is written, which is what it is known
          // by. The rules around the tests have none.
          if (each.is === TESTING)
            turn.fire(
              each.is,
              (rule) => turn.program.rules[rule]?.args.text === each.name,
            );
          else turn.fire(each.is);
        } else turn.fire(each.is);
      }
    },
    letGo({ state: { run, paused }, program, world: { id = "" } }) {
      // Nothing was going: what was put by was stopped, and not taken over.
      if (!run) return;
      if (isForTesting(program, run)) hand.cut = "going";
      // A rule that a test waits for, where the test is let go with it. A
      // spy whose time is up lets its rule go too, and the test goes on.
      else if (
        hand.held.has(id) &&
        !paused?.some((held) => isForTesting(program, held.run))
      )
        hand.cut = "waiting";
    },
    only: ({ world: { id = "" } }) =>
      hand.world.bodies[id]?.beaten ? "beaten" : undefined,
    after({ state, program, world: { id = "" } }) {
      if (state.paused?.some((held) => isForTesting(program, held.run)))
        hand.held.add(id);
      else hand.held.delete(id);
      const body = hand.world.bodies[id];
      if (!body?.beaten || body.gone || hand.world.happened[id]) return;
      if (!state.run && !state.tracks?.length) hand.gone(id);
    },
    sender: (turn) => {
      const ref = turn.world.id ?? "";
      return { name: hand.nameOf(ref), id: hand.find(ref)?.id ?? ref, ref };
    },
    // A rule that nobody's line started is sent by the game: `{sender}` is
    // the {Game} there. A script that is run alone has no game to name.
    starter: () => {
      const game = hand.find(GAME);
      return game
        ? { name: hand.nameOf(game.ref), id: game.id, ref: game.ref }
        : { name: "The game", id: "The game" };
    },
    things: {
      find(_turn, ref) {
        const found = hand.find(ref);
        return found && pointerTo(found);
      },
      family(_turn, name) {
        if (name === "levels") return hand.levels.map(pointerTo);
        const hero = hand.find(HERO);
        if (hero && (name === "heroes" || name === "heros"))
          return [pointerTo(hero)];
        return hand.family(name)?.map(pointerTo);
      },
      familyOf: (_turn, id) => hand.find(id)?.family,
      here: (_turn, { pointer, ref }) =>
        pointer !== "thing" ||
        ref === HERO ||
        ref.startsWith(`${hand.world.level}/`),
    },
    checks: {
      has: {
        holds: (turn, { count, item }: HasCheck) =>
          (item === undefined
            ? hand.world.coins
            : countOf(hand.world, turn.filledIn(item))) >= count,
      },
      locked: {
        holds: (_turn, { id = "" }: { id?: string }) =>
          hand.world.bodies[hand.find(id)?.ref ?? ""]?.locked === true,
      },
      hidden: {
        holds: (turn, { id }: { id?: string }) =>
          hand.world.bodies[hand.find(id ?? turn.world.id ?? "")?.ref ?? ""]
            ?.hidden === true,
      },
    },
    properties: {
      health: {
        get: (turn, who) =>
          hand.world.bodies[turn.whose(who) ?? ""]?.health ?? NOTHING,
      },
      coins: {
        get: (turn, who) =>
          turn.whose(who) === HERO ? hand.world.coins : NOTHING,
      },
      level: {
        get() {
          const level = hand.world.level && hand.find(hand.world.level);
          return level ? pointerTo(level) : NOTHING;
        },
      },
      "cursor.column": { get: () => hand.cursor()?.column ?? NOTHING },
      "cursor.row": { get: () => hand.cursor()?.row ?? NOTHING },
    },
    steps: {
      say(turn, { text = "", value }) {
        hand.show(
          value === undefined
            ? said(turn, text)
            : lineOf(inColor(turn.filledIn(text), colorOf(turn, value))),
        );
      },
      cry(turn, { text = "", value }) {
        hand.show(
          cried(
            value === undefined
              ? said(turn, text)
              : lineOf(inColor(turn.filledIn(text), colorOf(turn, value))),
          ),
        );
      },
      clear_screen: () => hand.show({ kind: "clear", text: "" }),
      cursor_column: (turn, { value }) => moveCursor(turn, value, "column"),
      cursor_row: (turn, { value }) => moveCursor(turn, value, "row"),
      ask_answer: asks((turn, args) => {
        const {
          variable,
          text = "",
          answers,
          answerValues,
          answersFrom,
        } = args;
        if (variable === undefined) return undefined;
        const from =
          answersFrom === undefined ? undefined : turn.variable(answersFrom);
        const given =
          from === undefined
            ? (answers ?? []).map((answer, at) => {
                const value = answerValues?.[at] ?? answer;
                return typeof value === "string" ? turn.filledIn(value) : value;
              })
            : isScriptList(from)
              ? from
              : [from];
        const shown = given.map((value, at) =>
          from === undefined && typeof value !== "string"
            ? (answers?.[at] ?? "")
            : scriptValueText(value),
        );
        if (!shown.length)
          return () => {
            turn.report(
              "There are no answers to pick from, so it gives nothing",
            );
            turn.setVariable(variable, NOTHING);
          };
        const toType = typedFor(shown);
        return {
          words: turn.filledIn(text),
          lines: [
            said(turn, text),
            ...listed(shown).map((line) => lineOf({ text: line })),
          ],
          ...(toType
            ? {
                choices: shown.map((text, at) => ({
                  text,
                  answer: toType[at]!,
                })),
              }
            : {}),
          wrong: (typed) =>
            pickedFrom(shown, typed) === undefined
              ? notListed(shown.length)
              : undefined,
          take: (typed) =>
            turn.setVariable(variable, given[pickedFrom(shown, typed) ?? 0]!),
        };
      }),
      ask_typed: asks((turn, { variable, text = "", count, value }) => {
        if (variable === undefined) return undefined;
        return {
          words: turn.filledIn(text),
          lines: [said(turn, text)],
          wrong: () => undefined,
          take(typed) {
            const said = tidied(typed, Math.round(count ?? ANSWER_LETTERS));
            const otherwise = value === undefined ? "" : turn.value(value);
            turn.setVariable(
              variable,
              said ||
                (typeof otherwise === "string"
                  ? turn.filledIn(otherwise)
                  : otherwise),
            );
          },
        };
      }),
      my_name(turn, { text = "" }) {
        self(turn).name = tidied(turn.filledIn(text), 60);
      },
      my_color(turn, { value }) {
        const color = value === undefined ? undefined : colorOf(turn, value);
        if (color) self(turn).color = color;
        else delete self(turn).color;
      },
      my_health(turn, { health = 0 }) {
        const body = self(turn);
        if (body.beaten && turn.world.id !== HERO) return;
        body.health = health;
        body.most = turn.fresh ? health : Math.max(body.most ?? 0, health);
        hand.stir();
        if (health <= 0) hand.beat(turn.world.id ?? "");
        // A hero can be brought back by its own last rule.
        else {
          delete body.beaten;
          delete body.gone;
        }
      },
      my_attack_damage(turn, { damage }) {
        self(turn).damage = damage;
      },
      my_family() {
        // The game read it before it started (reading.ts).
      },
      leads_to(turn, { id = "" }) {
        const to = hand.find(id);
        const ways = (hand.world.leads[turn.world.id ?? ""] ??= []);
        if (to?.kind === "level" && !ways.includes(to.ref)) ways.push(to.ref);
      },
      play(turn, { id = "" }) {
        const to = hand.find(id);
        if (to?.kind !== "level") {
          turn.report("That isn't a level, so it can't be played");
          return;
        }
        hand.world.next = to.ref;
        hand.stir();
        turn.nextTick();
      },
      hide_me: (turn) => hide(turn, turn.world.id, true),
      bring_me_back: (turn) => hide(turn, turn.world.id, false),
      hide_thing: (turn, { id }) => hide(turn, id, true),
      bring_back: (turn, { id }) => hide(turn, id, false),
      lock_thing: (turn, { id = "" }) => lock(turn, id, true),
      unlock_thing: (turn, { id = "" }) => lock(turn, id, false),
      attack: (turn) => hand.hit(HERO, turn.world.id ?? ""),
      give_coins(_turn, { coins = 0 }) {
        const { world } = hand;
        const more = Math.min(coins, MOST_COINS - world.coins);
        if (more <= 0) return;
        world.coins += more;
        hand.stir();
        out(`You get ${more} ${more === 1 ? "coin" : "coins"}.`);
      },
      take_coins(_turn, { coins = 0 }) {
        const { world } = hand;
        const fewer = Math.min(coins, world.coins);
        if (fewer <= 0) return;
        world.coins -= fewer;
        hand.stir();
        out(`You lose ${fewer} ${fewer === 1 ? "coin" : "coins"}.`);
      },
      give_item(turn, { text = "" }) {
        const item = tidied(turn.filledIn(text), 60);
        if (!item) return;
        changeBag(hand.world, item, 1);
        hand.stir();
        out(`You get: ${item}.`);
      },
      take_item(turn, { text = "" }) {
        const item = tidied(turn.filledIn(text), 60);
        if (!item || !changeBag(hand.world, item, -1)) return;
        hand.stir();
        out(`You lose: ${item}.`);
      },
      set_bag_count(turn, { variable, text = "" }) {
        if (variable !== undefined)
          turn.setVariable(variable, countOf(hand.world, turn.filledIn(text)));
      },
      game_won: (turn, { text }) =>
        end(turn, text ? turn.filledIn(text) : "You won!"),
      game_lost: (turn, { text }) =>
        end(turn, text ? turn.filledIn(text) : "You lost."),
    },
  });
}

/** What is said when one attacks another. */
export function hitLine(
  hand: Pick<Stagehand, "world" | "nameOf">,
  ref: string,
  by: string,
): string {
  const { health = 0, most = 0 } = bodyOf(hand.world, ref);
  const who = called(hand.nameOf(ref));
  if (ref === HERO)
    return `${capital(called(hand.nameOf(by)))} hits you. Your health: ${health} of ${most}.`;
  return health > 0
    ? `You hit ${who}. Health left: ${health} of ${most}.`
    : `You beat ${who}.`;
}

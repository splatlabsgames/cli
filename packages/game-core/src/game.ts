/**
 * Plays scripts: one by itself, or a game folder's, in the order they start
 * in. It goes tick by tick until there is something for the player to
 * answer or pick, or it is over.
 */
import {
  SCRIPT_WINDOW_EVENTS,
  scriptIdKey,
  type SplatScript,
} from "@splatlabsgames/splat-script";
import {
  hashText,
  SCRIPT_COMPILER_VERSION,
  type ScriptStage,
  type ScriptStageSave,
  type ScriptState,
} from "@splatlabsgames/splat-script/player";

import { type Color, inColor, lineOf } from "./colors";
import type { Drawn } from "./drawn";
import { type Level, type Member, membersOf, type Plan } from "./folder";
import type {
  Ask,
  AskChoice,
  Cursor,
  FileAnswer,
  FileAsk,
  Frame,
  Going,
  GoOnRequest,
  Line,
  Mode,
  Over,
  Place,
  Shown,
  Tested,
} from "./messages";
import { isStop, notListed, pickedFrom, PROMPT, typedFor } from "./questions";
import {
  AFTER_TEST,
  AFTER_TESTING,
  BEFORE_TEST,
  BEFORE_TESTING,
  both,
  hasRule,
  hasTest,
  type Place as TestPlace,
  type Ran,
  readSubject,
  type Source,
  type Subject,
  subjectsOf,
  TEST_SECONDS,
  testedOf,
  testsOf,
  TESTING,
  type Went,
  WHY,
} from "./testing";
import { type Kind, ownerOf } from "./vocabulary";
import { createWords, hitLine, type Stagehand, type Words } from "./words";
import {
  type Body,
  bodyOf,
  called,
  GAME,
  type Happening,
  HERO,
  newWorld,
  type TestRule,
  WINDOW,
  windowEvents,
  type World,
} from "./world";

/** How long one call goes on starting new ticks, in milliseconds. */
const LONGEST_CALL = 50;
/** The seeds a game can have. */
const SEEDS = 0x7fff_ffff;
/** What a kept game looks like: raised when that changes. */
const KEPT = 1;
/** How long the window's rule for being closed can run, in the game's time. */
const CLOSING_SECONDS = 5;

export type GameOptions = {
  sources(name: string): string | undefined;
  seed: number;
  ticksPerSecond: number;
  /** Show what scripts log and the remarks about them, in a game too. */
  debug: boolean;
  /** The level to begin at, whatever the game's script plays. */
  level?: string;
  /** How the game's window is laid out, when it has one. */
  window?: Mode;
  /** What the window draws: its pictures, and the levels' looks. */
  drawn?: Drawn;
  /** The scripts read or move the cursor (Going.cursor). */
  cursor?: boolean;
  /**
   * This is "splat test": nothing starts but a script's test, and what the
   * scripts say is only shown with `debug`.
   */
  testing?: boolean;
  /** The one of a game's scripts that is tested. */
  subject?: Subject;
  /** The only test to run, when it isn't all of them. */
  at?: TestPlace;
  /**
   * How the script's tests went so far, to which each one that is over is
   * added. The game starts with the first test that isn't in it.
   */
  went?: Went;
};

export type Game = {
  goOn(request: GoOnRequest): Going;
  /** All of it now, as text for `resume`. */
  keep(): string;
};

type Kept = {
  kept: number;
  compiler: number;
  /** Which scripts it was played with (scriptsMark). */
  scripts: string;
  stage: ScriptStageSave<Words>;
  world: World;
};

/** One thing the player can pick from the menu. */
type Choice = {
  /** "Talk to", and whom, who can have a color. */
  does: string;
  who: string;
  color?: Color;
  pick(): void;
};

const labelOf = ({ does, who }: Choice) => `${does} ${who}`;

const within = (number: number, most: number) =>
  Math.min(Math.max(1, number), Math.max(1, most));

/**
 * Where the cursor is after a line is shown, as near as can be told from
 * here. The terminal is looked at again before the next call.
 */
export function cursorAfter(cursor: Cursor, line: Line): Cursor {
  const { columns, rows } = cursor;
  switch (line.kind) {
    case "clear":
      return { ...cursor, column: 1, row: 1 };
    case "cursor":
      return {
        ...cursor,
        column: within(line.column ?? cursor.column, columns),
        row: within(line.row ?? cursor.row, rows),
      };
    default: {
      // Each of its lines, and each time one is too long for the terminal.
      const down = line.text
        .split("\n")
        .map(
          (each, at) => (at === 0 ? cursor.column - 1 : 0) + [...each].length,
        )
        .reduce(
          (sum, letters) => sum + Math.max(1, Math.ceil(letters / columns)),
          0,
        );
      return { ...cursor, column: 1, row: within(cursor.row + down, rows) };
    }
  }
}

/** A mark for a game's scripts, another when any of them changes. */
function scriptsMark(plan: Plan): string {
  const all = JSON.stringify([
    membersOf(plan).map(({ ref, source }) => [ref, source]),
    [...plan.libraries],
    // (Only with families, so a game kept before there were any goes on.)
    ...(plan.families.length
      ? [plan.families.map(({ id, source }) => [id, source])]
      : []),
  ]);
  return `${hashText(all)}-${hashText(`${all.length}${all}`)}-${all.length}`;
}

/**
 * The kept game in a text, if these scripts can go on with it: they must be
 * the ones it was played with, as it stopped in the middle of them.
 */
export function readKept(text: string, plan: Plan): Kept | undefined {
  try {
    const kept = JSON.parse(text) as Kept;
    return kept.kept === KEPT &&
      kept.compiler === SCRIPT_COMPILER_VERSION &&
      kept.scripts === scriptsMark(plan)
      ? kept
      : undefined;
  } catch {
    return undefined;
  }
}

/** A script by itself: the only one on the stage, and it has no menu. */
export const playScript = (
  splat: SplatScript,
  script: { name: string; source: string },
  options: GameOptions,
): Game => play(splat, script, options);

export const playFolder = (
  splat: SplatScript,
  plan: Plan,
  options: GameOptions,
  kept?: Kept,
): Game => play(splat, plan, options, kept);

/**
 * Whether a script has a rule running or waiting, or something to start
 * for, as the language's own stage asks it. One that has had no turn yet
 * has: it is about to.
 */
const isBusy = (state: ScriptState<Words> | undefined) =>
  !state ||
  Boolean(
    state.run ||
    state.tracks ||
    state.waitUntilTick !== undefined ||
    state.modeFor ||
    state.told ||
    state.telling ||
    state.heard ||
    state.paused ||
    state.broadcasting ||
    state.asking ||
    state.loading,
  );

/**
 * Whether a rule of a script waits for a rule it spies on. That rule has
 * the time its spy gives it, in `timeout`, and is stopped then by the
 * language itself.
 */
const isSpying = (state: ScriptState<Words> | undefined) =>
  Boolean(
    state?.spying ||
    state?.paused?.some((held) => held.spying) ||
    state?.tracks?.some((track) => track.spying),
  );

/** A script by itself, for the stage. */
const scriptOf = ({ source }: { source: string }) => ({
  owner: ownerOf("script"),
  source,
});

/**
 * "splat test": a script by itself, or each of a game's scripts that has a
 * test, one after the other in the order of their files' names. `only`
 * names the ones of a game to test, when it isn't all of them. Each script
 * gets a game of its own, begun afresh, and its tests run in that one, in
 * the order they are written, with the rules around them as the language
 * has them: `before testing`, then each test between its `before test` and
 * its `after test`, then `after testing`. A test that was stopped, or that
 * ended its game, leaves a game that can't be gone on with: it is finished
 * off with those two rules for after, the script's tests after it get a new
 * one, and the answer says so with `again`. Each go-on answers
 * for the game that is tested now, and says how a script's tests went as
 * they are over. The last of them is `over`.
 */
export function test(
  splat: SplatScript,
  what: Plan | { name: string; source: string },
  options: GameOptions,
  only?: readonly string[],
): Game {
  /** A script by itself is its own subject, which `play` works out. */
  const subjects: (Subject | undefined)[] =
    "levels" in what
      ? subjectsOf(what, only).filter((subject) =>
          hasTest(readSubject(splat, subject, options.sources), options.at),
        )
      : [undefined];
  let at = 0;
  let game: Game | undefined;
  /** How the tests of the script at hand went, in all its games so far. */
  let went: Went = { tests: [] };
  let failed = false;
  return {
    goOn(request) {
      if (at >= subjects.length)
        return {
          is: "going",
          lines: [],
          ticks: 0,
          tested: { tests: [], skipped: [] },
          over: { code: 0 },
        };
      const subject = subjects[at];
      // What the last game asked for is nothing to this one.
      const first = game === undefined;
      game ??= play(splat, what, {
        ...options,
        testing: true,
        went,
        ...(subject ? { subject } : {}),
      });
      const going = game.goOn(first ? { ...request, files: [] } : request);
      if (!going.over) return going;
      game = undefined;
      // It has tests left, which its next game runs.
      if (!going.tested) return { ...going, over: undefined, again: true };
      failed ||= going.over.code !== 0;
      went = { tests: [] };
      at += 1;
      return at < subjects.length
        ? { ...going, over: undefined }
        : { ...going, over: { code: failed ? 1 : 0 } };
    },
    keep() {
      throw new Error("A game that is tested isn't kept.");
    },
  };
}

function play(
  splat: SplatScript,
  what: Plan | { name: string; source: string },
  options: GameOptions,
  kept?: Kept,
): Game {
  const plan = "levels" in what ? what : undefined;
  const testing = options.testing === true;
  /** A test shows its list of tests, and not what its script says. */
  const quiet = testing && !options.debug;
  const world = kept?.world ?? newWorld();
  /** The script that is tested. */
  const subject: Subject | undefined = !testing
    ? undefined
    : "levels" in what
      ? options.subject
      : { ref: what.name, file: what.name, ...scriptOf(what) };
  // A game that is tested doesn't start: all are there as its test begins,
  // and the hero is in the level of the script that is tested, if it has one.
  if (testing && plan) {
    world.phase = "in";
    if (subject?.level !== undefined) {
      world.level = subject.level;
      world.been.push({ ref: subject.level, things: true });
    }
  }
  /** Those who are there as a test begins: no rule of theirs for the start runs. */
  const unstarted = new Set<string>();
  let lines: Line[] = [];
  /** Files it asks for since the last call. */
  let asks: FileAsk[] = [];
  /** Files it waits for, by token, and what came of them. */
  const files = new Map<string, FileAnswer | undefined>();
  /** The player's clock. */
  let now = 0;
  /** The words of ours changed something in this tick. */
  let stirred = false;
  /** What the player picks from, while the menu is shown. */
  let menu: Choice[] | undefined;
  /** The menu as it is shown. */
  let menuLines: Line[] = [];
  /** The same menu as answers to pick, each with what to type for it. */
  let menuChoices: AskChoice[] | undefined;
  /** Why the player's last answer to what they are asked wouldn't do. */
  let refused: string | undefined;
  let over: Over | undefined;
  /** What the window was last said to show, as text. */
  let shown: string | undefined;
  /** The window is on the screen: what happens to it from now starts rules. */
  let open = false;
  /**
   * The ticks the window's rule for being closed has left. Undefined: the
   * window isn't closed.
   */
  let closing: number | undefined;
  /** The cursor, as it was after the first `counted` of `lines`. */
  let cursor: Cursor | undefined;
  let counted = 0;
  const cursorNow = () => {
    if (cursor)
      for (; counted < lines.length; counted += 1)
        cursor = cursorAfter(cursor, lines[counted]!);
    return cursor;
  };

  const members = plan ? membersOf(plan) : [];
  const byRef = new Map(members.map((one) => [scriptIdKey(one.ref), one]));
  const levels: readonly Level[] = plan?.levels ?? [];
  const families = new Map(
    (plan?.families ?? []).map((family) => [scriptIdKey(family.id), family]),
  );
  const levelOf = (ref: string) => levels.find((level) => level.ref === ref)!;

  const nameOf = (ref: string) =>
    world.bodies[ref]?.name || (byRef.get(scriptIdKey(ref))?.id ?? ref);

  const hand: Stagehand = {
    world,
    unstarted,
    cut: false,
    held: new Set(),
    mode: options.window,
    // A game that is gone on with has its window where its scripts put it.
    placed: { ...world.window?.place },
    moves: { ...world.window?.place },
    levels,
    question: undefined,
    answer: undefined,
    show: (line) => {
      if (quiet) return;
      // (A window that is closed after the game ended can still say goodbye,
      // and so can the rules of a test that go on after it.)
      if (world.ending === undefined || closing !== undefined || testing)
        lines.push(line);
    },
    cursor: cursorNow,
    stir: () => {
      stirred = true;
    },
    tell: (ref, happening) => tell(ref, happening),
    find: (id) =>
      byRef.get(scriptIdKey(id)) ??
      byRef.get(scriptIdKey(`${world.level}/${id}`)),
    family(name) {
      if (!families.has(name)) return undefined;
      return here()
        .map((ref) => byRef.get(scriptIdKey(ref)))
        .filter(
          (one): one is Member =>
            one?.family !== undefined &&
            scriptIdKey(one.family) === name &&
            !world.bodies[one.ref]?.gone,
        );
    },
    nameOf,
    hit(ref, by) {
      const body = bodyOf(world, ref);
      if (body.beaten || body.health === undefined) return;
      const { damage = 1 } = bodyOf(world, by);
      if (damage <= 0) return;
      body.health = Math.max(0, body.health - damage);
      stirred = true;
      hand.show({ kind: "out", text: hitLine(hand, ref, by) });
      if (body.health > 0) tell(ref, { is: "hurt" });
      else hand.beat(ref);
    },
    beat(ref) {
      const body = bodyOf(world, ref);
      if (body.beaten) return;
      body.beaten = true;
      tell(ref, { is: "beaten" });
    },
    gone(ref) {
      bodyOf(world, ref).gone = true;
      if (left(ref)) stage.rest(ref);
      for (const other of here())
        if (other !== ref) tell(other, { is: "thing_beaten", who: ref });
    },
  };

  const player = createWords(splat, hand, {
    ...(splat.features.has("import") ? { sources: options.sources } : {}),
    files: {
      read({ name, token }) {
        const came = answered({ name, token });
        return came?.problem === undefined ? came : { problem: came.problem };
      },
      write({ name, token, text }) {
        const came = answered({ name, token, text });
        if (!came) return undefined;
        return came.problem === undefined
          ? { written: true }
          : { problem: came.problem };
      },
    },
    exit() {
      // The stage has it, in `ended`.
    },
    // The engine's own clock is always UTC, so the time it is given is read
    // as if it were too.
    now: () => new Date(now),
    onError(error) {
      throw error;
    },
  });
  /** What came of a file, once it has. */
  function answered(ask: FileAsk) {
    const { token } = ask;
    const came = files.get(token);
    if (came) files.delete(token);
    else if (!files.has(token)) {
      files.set(token, undefined);
      asks.push(ask);
    }
    return came;
  }
  player.log.listen(({ who, text, said }) => {
    if (quiet) return;
    if (!plan) lines.push({ kind: said ? "out" : "note", text });
    // A game's own log is for whoever writes it. A file that can't be used
    // is for whoever plays it too.
    else if (options.debug)
      lines.push({
        kind: "note",
        text: `${who.replace(/\{.*\//, "{")}: ${text}`,
      });
    else if (!said && /^"[^"]+" (?:can't be read|wasn't written): /.test(text))
      lines.push({ kind: "note", text });
  });

  /** The family a thing is in, if it is in one. */
  const familyOf = ({ family }: Member) =>
    family === undefined ? undefined : families.get(scriptIdKey(family));
  const castOf = (member: Member) => {
    const its = familyOf(member);
    return {
      id: member.ref,
      owner: ownerOf(member.kind as Kind),
      source: member.source,
      // Its family's script is joined to its own.
      ...(its ? { families: [its.id], given: { family: its.source } } : {}),
    };
  };
  /** Who has started: the game, the hero, and those in the levels been to. */
  const startedIn = ({ ref, things }: World["been"][number]) => [
    levelOf(ref),
    ...(things ? levelOf(ref).things : []),
  ];
  const started = (): Member[] =>
    !plan
      ? []
      : [
          // The window is there before the game's own script starts.
          ...(plan.window ? [plan.window] : []),
          plan.game,
          ...(world.phase === "game" ? [] : [plan.hero]),
          ...world.been.flatMap(startedIn),
        ];

  const cast = [
    ...(plan
      ? started().map(castOf)
      : [what as { name: string; source: string }].map((script) => ({
          id: script.name,
          ...scriptOf(script),
        }))),
    // A library is in no game: it is put there to be tested.
    ...(plan && subject?.library
      ? [{ id: subject.ref, owner: subject.owner, source: subject.source }]
      : []),
  ];
  if (testing) for (const { id } of cast) unstarted.add(id);
  const stage: ScriptStage<Words> = player.stage(cast, {
    ticksPerSecond: options.ticksPerSecond,
    random: () => (Math.abs(options.seed) % SEEDS) / SEEDS,
    ...(kept ? { saved: kept.stage } : {}),
  });

  /**
   * Beaten, with its last rule over. It rests from then on: it takes no more
   * turns, so nobody waits for it to do what it is told.
   */
  function left(ref: string): boolean {
    return ref !== HERO && world.bodies[ref]?.gone === true;
  }
  if (testing && world.level !== undefined) putThings(world.level);
  // A game kept before they rested.
  for (const ref of Object.keys(world.bodies)) if (left(ref)) stage.rest(ref);

  const beenTo = (ref: string | undefined) =>
    world.been.find((one) => one.ref === ref);

  /** Everyone whose script runs now, by ref. */
  function here(): string[] {
    const at = beenTo(world.level);
    return [
      ...(plan?.window ? [WINDOW] : []),
      GAME,
      HERO,
      ...(at ? startedIn(at).map(({ ref }) => ref) : []),
    ];
  }

  /** The picture's file that is drawn for the hero or a thing. */
  const pictureOf = (ref: string, { picture, direction }: Body) => {
    const looks = options.drawn?.looks.get(ref);
    const look = picture === undefined ? looks?.own : looks?.named.get(picture);
    return look && ((direction && look.facing[direction]) ?? look.still);
  };

  /**
   * The hero and the things of the level being played that have a picture
   * and a cell, from the top row down. In a row, the hero is over the rest.
   */
  function things(): Shown[] {
    const at = beenTo(world.level);
    const refs = [...(at?.things ? levelOf(at.ref).things : [])]
      .map(({ ref }) => ref)
      .concat(at ? [HERO] : []);
    return refs
      .flatMap((ref, order) => {
        const body = world.bodies[ref] ?? {};
        const { column, row, hidden, gone } = body;
        const file = pictureOf(ref, body);
        return file === undefined ||
          column === undefined ||
          row === undefined ||
          hidden ||
          gone
          ? []
          : [{ order, shown: { picture: file, column, row } }];
      })
      .sort(
        (one, other) =>
          one.shown.row - other.shown.row || one.order - other.order,
      )
      .map(({ shown }) => shown);
  }

  /** What the window shows now. */
  const frame = (): Frame => {
    const level = options.drawn?.levels.get(world.level ?? "")?.scene;
    const over = things();
    return {
      background: world.window?.background ?? "",
      title: world.window?.title ?? "",
      icon: world.window?.icon ?? "",
      ...(level ? { level } : {}),
      ...(over.length ? { things: over } : {}),
    };
  };

  function tell(ref: string, happening: Happening): void {
    (world.happened[ref] ??= []).push(happening);
    stirred = true;
  }

  /**
   * Puts each thing of a level whose script doesn't say where it is in the
   * cell it has on the map, before it starts.
   */
  function putThings(ref: string): void {
    for (const thing of levelOf(ref).things) {
      const cell = options.drawn?.cells.get(thing.ref);
      if (cell) Object.assign(bodyOf(world, thing.ref), cell);
    }
  }

  /** The hero goes to `world.next`. The level left stays as it is. */
  function goTo(ref: string): void {
    delete world.next;
    if (ref === world.level) return;
    const from = beenTo(world.level);
    if (from) for (const one of startedIn(from)) stage.rest(one.ref);
    world.level = ref;
    const back = beenTo(ref);
    if (back) {
      for (const one of startedIn(back))
        if (!left(one.ref)) stage.wake(one.ref);
    } else {
      world.been.push({ ref });
      putThings(ref);
      stage.add(castOf(levelOf(ref)));
    }
    world.phase = back?.things ? "things" : "level";
    // A level's looks say where the hero comes in.
    const start = options.drawn?.levels.get(ref)?.hero;
    if (start) Object.assign(bodyOf(world, HERO), start);
  }

  /** What starts next, now that `settled` says nothing is going on. */
  function proceed(settled: boolean): void {
    if (!plan) {
      if (stage.idle && !stirred) over = { code: 0 };
      return;
    }
    const hero = bodyOf(world, HERO);
    if (hero.gone && settled) {
      world.ending = "You are beaten.";
      return;
    }
    switch (world.phase) {
      case "game":
        if (!settled && world.next === undefined) return;
        world.phase = "hero";
        // What the hero's script plays, it plays now.
        world.first = world.next;
        delete world.next;
        stage.add(castOf(plan.hero));
        return;
      case "hero": {
        if (!settled && world.next === undefined) return;
        const to =
          options.level ??
          world.next ??
          world.first ??
          (levels.length === 1 ? levels[0]!.ref : undefined);
        if (to === undefined) world.phase = "in";
        else goTo(to);
        return;
      }
      case "level":
      case "things":
      case "in":
        if (world.next !== undefined) goTo(world.next);
        else if (settled) arrive();
    }
  }

  function arrive(): void {
    const at = beenTo(world.level);
    if (world.phase === "level" && at) {
      at.things = true;
      for (const thing of levelOf(at.ref).things) stage.add(castOf(thing));
      world.phase = "things";
    } else if (world.phase === "things" && at) {
      tell(GAME, { is: "hero_enters" });
      tell(at.ref, { is: "hero_enters" });
      world.phase = "in";
    } else {
      const choices = choicesNow();
      if (choices.length) showMenu(choices);
      else if (stage.idle) {
        if (world.level === undefined && levels.length)
          lines.push({
            kind: "note",
            text: "No script plays a level, so there is nothing more to do.",
          });
        over = { code: 0, ended: true };
      }
    }
  }

  /** All there is to do in the level: with each thing, then the ways out. */
  function choicesNow(): Choice[] {
    const at = beenTo(world.level);
    if (!at) return [];
    const things = levelOf(at.ref).things.flatMap((thing) => {
      const { ref, source, kind } = thing;
      if (world.bodies[ref]?.beaten || world.bodies[ref]?.hidden) return [];
      // What its family listens for, it listens for too.
      const its = familyOf(thing);
      const { listens } = player.program(
        source,
        ownerOf(kind),
        its && { family: its.source },
      );
      const who = called(nameOf(ref));
      const color = world.bodies[ref]?.color;
      const choices: Choice[] = [];
      const can = (does: string, pick: () => void) =>
        choices.push({ does, who, ...(color ? { color } : {}), pick });
      if (listens.has("talked_to"))
        can("Talk to", () => tell(ref, { is: "talked_to" }));
      if (listens.has("looked_at"))
        can("Look at", () => tell(ref, { is: "looked_at" }));
      if (world.bodies[ref]?.health !== undefined)
        can("Attack", () => hand.hit(ref, HERO));
      return choices;
    });
    const open = (world.leads[at.ref] ?? []).filter(
      (ref) => !world.bodies[ref]?.locked,
    );
    const ways = open.map((ref) => ({
      does: "Go to",
      who: called(levelName(ref)),
      pick: () => {
        world.next = ref;
        stirred = true;
      },
    }));
    return [...things, ...ways];
  }

  /** A level's name, also before its script has had a turn to say it. */
  function levelName(ref: string): string {
    if (beenTo(ref)) return nameOf(ref);
    const { source } = levelOf(ref);
    for (const step of player.program(source, ownerOf("level")).setup)
      if (step.op === "do" && step.word === "my_name" && step.args.text)
        return step.args.text;
    return nameOf(ref);
  }

  function showMenu(choices: Choice[]): void {
    menu = choices;
    const { health = 0, most = 0 } = bodyOf(world, HERO);
    const fights = levelOf(world.level!).things.some(
      ({ ref }) =>
        world.bodies[ref]?.health !== undefined && !world.bodies[ref]?.hidden,
    );
    const has = [
      ...(fights || health !== most ? [`Health: ${health} of ${most}`] : []),
      ...(world.coins ? [`Coins: ${world.coins}`] : []),
      ...(world.bag.length
        ? [
            `Bag: ${world.bag
              .map(({ name, count }) =>
                count === 1 ? name : `${name} (${count})`,
              )
              .join(", ")}`,
          ]
        : []),
    ];
    const out = (text: string): Line => ({ kind: "out", text });
    menuLines = [
      ...(has.length ? [out(has.join("   "))] : []),
      ...choices.map(({ does, who, color }, at) =>
        lineOf({ text: `${at + 1}. ${does} ` }, inColor(who, color)),
      ),
      out("q. Stop playing"),
    ];
    lines.push(out(""), ...menuLines);
    const labels = choices.map(labelOf);
    const toType = typedFor(labels, true);
    // "q" stops the game, unless it is enough of a choice to mean that one.
    const toStop = ["q", "quit"].find(
      (word) => pickedFrom(labels, word, true) === undefined,
    );
    menuChoices = toType && [
      ...choices.map(({ does, who, color }, at) => {
        const { text, parts } = lineOf(
          { text: `${does} ` },
          inColor(who, color),
        );
        return { text, ...(parts ? { parts } : {}), answer: toType[at]! };
      }),
      ...(toStop ? [{ text: "Stop playing", answer: toStop }] : []),
    ];
  }

  /** Uses what the player typed. True when they want to stop. */
  function take(typed: string): boolean {
    const question = hand.question;
    const why = menu
      ? pickedFrom(menu.map(labelOf), typed, true) === undefined
        ? notListed(menu.length)
        : undefined
      : question?.wrong(typed);
    if (why !== undefined) {
      if (plan && isStop(typed)) return true;
      lines.push({ kind: "out", text: why });
      refused = why;
      return false;
    }
    refused = undefined;
    if (menu) {
      const picked = menu[pickedFrom(menu.map(labelOf), typed, true)!]!;
      menu = undefined;
      lines.push({ kind: "out", text: "" });
      picked.pick();
    } else if (question) {
      hand.answer = { key: question.key, typed };
      hand.question = undefined;
    }
    return false;
  }

  const waiting = () => menu !== undefined || hand.question !== undefined;

  /** What the player is asked now, whole. */
  const asking = (): Ask => {
    const choices = menu ? menuChoices : hand.question?.choices;
    return {
      prompt: PROMPT,
      lines: menu ? menuLines : (hand.question?.lines ?? []),
      ...(refused === undefined ? {} : { wrong: refused }),
      ...(choices ? { choices } : {}),
    };
  };

  /**
   * Some ticks for the window's script alone, while the player is asked
   * something. A window is there to be moved and looked at all the while,
   * so its script doesn't wait for the answer as the others do: they rest,
   * and hear nothing it tells them in that time. It gives how many ticks
   * it got through.
   */
  function aside(most: number): number {
    if (!plan?.window || over) return 0;
    const others = here().filter((ref) => ref !== WINDOW && !left(ref));
    for (const ref of others) stage.rest(ref);
    // What the window's own script asks waits its turn, as it is asked
    // each tick until its answer comes.
    const asked = hand.question;
    const until = Date.now() + LONGEST_CALL;
    let ticks = 0;
    while (ticks < most && !over) {
      stage.step();
      ticks += 1;
      hand.question = asked;
      if (stage.ended) over = stage.ended;
      if (asks.length || Date.now() > until) break;
    }
    for (const ref of others) stage.wake(ref);
    return ticks;
  }

  /** The window says where it is and how: its rules start for what changed. */
  function moved(place: Place): void {
    const { window: mode } = options;
    // Until it has opened, this is only how it opens.
    if (open && mode) {
      const before = { width: mode.width, height: mode.height, ...hand.placed };
      for (const is of windowEvents(before, place)) tell(WINDOW, { is });
    }
    Object.assign(hand.placed, place);
  }

  /** Whether the window's rule for being closed is still to start, or runs. */
  function closes(): boolean {
    const window = plan?.window;
    if (!window) return false;
    const is = SCRIPT_WINDOW_EVENTS.close;
    if (world.happened[WINDOW]?.some((each) => each.is === is)) return true;
    const { rules } = player.program(window.source, ownerOf("window"));
    const state = stage.state(WINDOW);
    return [
      state?.run,
      ...(state?.tracks ?? []).map((track) => track.run),
    ].some((run) => run !== undefined && rules[run.rule]?.event === is);
  }

  /**
   * The window is closed. Its script hears of it, and the game goes on until
   * the rule for that is over or has had its time. Nothing is asked of the
   * player, and nothing is over: the game is as it was for whoever keeps it.
   */
  function close(request: GoOnRequest): Going {
    const window = plan?.window;
    if (closing === undefined) {
      const is = SCRIPT_WINDOW_EVENTS.close;
      const listens =
        window !== undefined &&
        !stage.ended &&
        player.program(window.source, ownerOf("window")).listens.has(is);
      closing = listens ? CLOSING_SECONDS * options.ticksPerSecond : 0;
      if (listens) tell(WINDOW, { is });
    }
    const until = Date.now() + LONGEST_CALL;
    let ticks = 0;
    while (closing > 0 && ticks < request.ticks) {
      stage.step();
      ticks += 1;
      closing -= 1;
      // What it asks is asked each tick, and nobody answers.
      hand.question = undefined;
      if (stage.ended || !closes()) closing = 0;
      if (asks.length || Date.now() > until) break;
    }
    const going: Going = {
      is: "going",
      lines,
      ticks,
      ...(asks.length ? { files: asks } : {}),
      ...(closing === 0 ? { closed: true } : {}),
    };
    cursorNow();
    lines = [];
    counted = 0;
    asks = [];
    hand.moves = {};
    return going;
  }

  /**
   * Each `test if` line that ran, by whose script ran it and then by its
   * words: true every time, or not.
   */
  const ran = new Map<string, Map<string, boolean>>();
  if (testing)
    player.tests.listen(({ who, text, passed }) => {
      const theirs = ran.get(who) ?? new Map<string, boolean>();
      ran.set(who, theirs.set(text, (theirs.get(text) ?? true) && passed));
    });
  /** The script as it is read, for which of its lines are tests. */
  const read = subject && readSubject(splat, subject, options.sources);
  /** Another of the game's scripts, by who it is: "{first/Cat}". */
  function other(who: string): Source | undefined {
    const member = byRef.get(scriptIdKey(who.replace(/^\{|\}$/g, "")));
    if (member?.file === undefined) return undefined;
    return {
      file: member.file,
      parsed: splat.parse(member.source, {
        owner: ownerOf(member.kind),
        sources: options.sources,
      }),
    };
  }
  /**
   * A game that is tested goes on as a game does, but for its menu: nobody
   * picks from one. So a test can play a level, and it starts.
   */
  function advance(settled: boolean): void {
    if (bodyOf(world, HERO).gone && settled) world.ending = "You are beaten.";
    else if (world.next !== undefined) goTo(world.next);
    else if (settled && (world.phase === "level" || world.phase === "things"))
      arrive();
  }
  /**
   * Whether no script but the one tested has anything under way. A level's
   * things start once its own start is done, and a test that plays a level
   * is still going itself then, so the stage is never `settled` for it.
   */
  const othersSettled = () =>
    !stirred &&
    here()
      .filter((ref) => ref !== subject!.ref && !left(ref))
      .every((ref) => !isBusy(stage.state(ref)));
  /** Whether nothing is going on in a test's game, or about to. */
  function still(): boolean {
    if (!stage.settled || stirred || world.next !== undefined) return false;
    if (plan && world.phase !== "in") return false;
    return ![subject!.ref, ...(plan ? here() : [])].some(
      (ref) => world.happened[ref]?.length,
    );
  }
  /** Whether the script that is tested has nothing under way itself. */
  const idle = () =>
    !world.happened[subject!.ref]?.length && !isBusy(stage.state(subject!.ref));
  /** The script's tests, and how those that are over went. */
  const tests = read ? testsOf(read, options.at) : [];
  const went: Went = options.went ?? { tests: [] };
  /** The one of the five rules that is going, once the first has started. */
  let phase: TestRule | undefined;
  /** The ticks the rule that is going has had. */
  let spent = 0;
  /** The ticks in a row that nothing was going on. */
  let calm = 0;
  /** Why the test at hand failed, when it isn't for a check. */
  let why: string | undefined;
  /**
   * This game can't be gone on with: a rule was stopped, or the game is
   * over. No test starts in it any more, only the rules for after.
   */
  let spoiled = false;
  /** What the script is doing is stopped as the next rule starts. */
  let halting = false;
  /** The game has been won or lost, which is taken in once. */
  let ended = false;
  let tested: Tested | undefined;

  /**
   * "splat test": starts the script's rules for testing, one after the
   * other, in the order the language gives: `before testing`; then for each
   * test `before test`, the test and `after test`; then `after testing`.
   * Each goes on until nothing is going on any more, or it has had its
   * time, and is over before the next starts. The rules for after start
   * whatever happened. After the last, it says how the tests went. Nobody
   * picks from a menu, and nobody answers what is asked.
   */
  function test(request: GoOnRequest): Going {
    const report = () => {
      tested = testedOf(`{${subject!.ref}}`, read!, went, other, options.at);
      over = { code: tested.tests.every(({ passed }) => passed) ? 0 : 1 };
    };
    /** The `test if` lines that ran since this was last asked. */
    const taken = (): Ran => {
      const lines = new Map(ran);
      ran.clear();
      return lines;
    };
    /**
     * Starts one of the five rules. One the script doesn't have is over at
     * once, and so is any when a script has ended the game with `exit`, as
     * no script has a turn from then on.
     */
    const begin = (rule: TestRule): void => {
      phase = rule;
      spent = 0;
      calm = 0;
      if (stage.ended || !(rule === TESTING || hasRule(read!, rule)))
        return end();
      const name =
        rule === TESTING ? tests[went.tests.length]!.name : undefined;
      tell(subject!.ref, {
        is: rule,
        ...(name === undefined ? {} : { name }),
        ...(halting ? { halt: true } : {}),
      });
      halting = false;
    };
    /**
     * The rule that is going is over, and the next one starts. `stopped`:
     * it didn't get done, and why. `spoil`: this game can't be gone on
     * with, as it is when a rule was stopped: what it was doing may still
     * be going.
     */
    const end = (stopped?: string, spoil = stopped !== undefined): void => {
      // In a game that was spoiled before, a rule for after that doesn't
      // get done may be held up by what spoiled it.
      const blame = spoiled ? undefined : stopped;
      const whose = blame === undefined ? {} : { why: blame };
      if (spoil) {
        spoiled = true;
        halting = true;
      }
      hand.cut = false;
      if (phase === BEFORE_TESTING) {
        went.before = both(went.before, { ran: taken(), ...whose });
        if (!spoiled) return begin(BEFORE_TEST);
        // What its tests need may not be there, in this game or in another.
        while (went.tests.length < tests.length)
          went.tests.push({
            ran: new Map(),
            why: WHY.unstarted(BEFORE_TESTING, blame),
          });
        return begin(AFTER_TESTING);
      }
      if (phase === BEFORE_TEST) {
        if (!spoiled) return begin(TESTING);
        why = WHY.unstarted(BEFORE_TEST, blame);
        return begin(AFTER_TEST);
      }
      if (phase === TESTING) {
        why = blame;
        return begin(AFTER_TEST);
      }
      if (phase === AFTER_TEST) {
        why ??= blame === undefined ? undefined : WHY.after(blame);
        went.tests.push({
          ran: taken(),
          ...(why === undefined ? {} : { why }),
        });
        why = undefined;
        return begin(
          spoiled || went.tests.length >= tests.length
            ? AFTER_TESTING
            : BEFORE_TEST,
        );
      }
      went.after = both(went.after, { ran: taken(), ...whose });
      if (went.tests.length >= tests.length) report();
      // The tests that are left get another game (`test` above).
      else over = { code: 1 };
    };
    // A script with no test has none of the rules around them started.
    if (phase === undefined && !over) {
      if (went.tests.length < tests.length) begin(BEFORE_TESTING);
      else report();
    }
    const until = Date.now() + LONGEST_CALL;
    let ticks = 0;
    while (ticks < request.ticks && !over) {
      stirred = false;
      stage.step();
      ticks += 1;
      // The time a rule waits for one it spies on is the spy's to give.
      if (!isSpying(stage.state(subject!.ref))) spent += 1;
      if (plan && !hand.question && world.ending === undefined)
        advance(othersSettled());
      // What a spoiled game has going on beside the script is left to go
      // on, and what is asked in it is no rule's fault.
      if (spoiled) hand.question = undefined;
      // Two ticks, as a rule can start in the tick after what started it.
      calm = (spoiled ? idle() : still()) ? calm + 1 : 0;
      if (stage.ended) end(undefined, true);
      else if (world.ending !== undefined && !ended) {
        // As in a game, where nothing goes on once it is won or lost.
        ended = true;
        end(idle() ? undefined : WHY.over, true);
      } else if (hand.question) end(WHY.asked);
      else if (hand.cut) end(hand.cut === "waiting" ? WHY.waiting : WHY.cut);
      else if (calm > 1) end();
      else if (spent >= TEST_SECONDS * options.ticksPerSecond) end(WHY.long);
      if (asks.length || Date.now() > until) break;
    }
    const going: Going = {
      is: "going",
      lines,
      ticks,
      ...(asks.length ? { files: asks } : {}),
      ...(over ? { over } : {}),
      ...(over && tested ? { tested } : {}),
    };
    lines = [];
    counted = 0;
    asks = [];
    return going;
  }

  return {
    goOn(request) {
      now = request.now;
      if (request.cursor) cursor = request.cursor;
      for (const answer of request.files) files.set(answer.token, answer);
      if (testing) return test(request);
      if (request.closing || closing !== undefined) return close(request);
      if (request.window) moved(request.window);
      if (request.opened && plan?.window && !open) {
        open = true;
        tell(WINDOW, { is: SCRIPT_WINDOW_EVENTS.open });
      }
      const stop =
        waiting() && request.answer !== undefined && take(request.answer);
      const until = Date.now() + LONGEST_CALL;
      // Asked to go on while the player is still asked something: only the
      // window has that time.
      let ticks =
        waiting() && request.answer === undefined ? aside(request.ticks) : 0;
      while (ticks < request.ticks && !over && !waiting()) {
        stirred = false;
        stage.step();
        ticks += 1;
        // Shown once, though it is asked each tick until its answer comes.
        if (hand.question) lines.push(...hand.question.lines);
        if (stage.ended) over = stage.ended;
        else if (world.ending === undefined && !hand.question)
          proceed(stage.settled && !stirred);
        if (world.ending !== undefined)
          over ??= { code: 0, words: world.ending, ended: true };
        if (asks.length || Date.now() > until) break;
      }
      const showing = options.window && JSON.stringify(frame());
      const changed = showing !== shown;
      shown = showing;
      const going: Going = {
        is: "going",
        lines,
        ticks,
        ...(changed && showing !== undefined ? { frame: frame() } : {}),
        ...(Object.keys(hand.moves).length ? { place: hand.moves } : {}),
        ...(asks.length ? { files: asks } : {}),
        ...(waiting() && !over && !stop ? { ask: asking() } : {}),
        ...(stop ? { stop } : {}),
        ...(over ? { over } : {}),
        ...(options.cursor ? { cursor: true } : {}),
      };
      cursorNow();
      lines = [];
      counted = 0;
      asks = [];
      hand.moves = {};
      return going;
    },
    keep: () =>
      JSON.stringify({
        kept: KEPT,
        compiler: SCRIPT_COMPILER_VERSION,
        scripts: scriptsMark(plan!),
        stage: stage.save(),
        world,
      } satisfies Kept),
  };
}

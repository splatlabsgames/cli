/** A game that is stopped, kept, and gone on with by another host. */
import assert from "node:assert/strict";
import test from "node:test";

import { createHost, type Host } from "../src/host";
import type { FileAnswer, Going, Response } from "../src/messages";
import {
  asWritten,
  readShared,
  requestFor,
  type Scripts,
} from "./support/shared";

const SECONDS = 200;

type Table = {
  host: Host;
  /** The files there are, and those it wrote. */
  disk: Map<string, string>;
  files: FileAnswer[];
  written: string[];
};

function begin(
  scripts: Scripts,
  more: { kept?: string; seed?: number; level?: string } = {},
  disk = new Map<string, string>(),
): { answer: Response; table: Table } {
  const { kept, ...options } = more;
  const host = createHost();
  const answer = host.ask({
    ...requestFor(scripts, options),
    do: "start",
    ...(kept === undefined ? {} : { kept }),
  });
  return { answer, table: { host, disk, files: [], written: [] } };
}

/** Goes on for some ticks, or until it asks something. */
function goOn(table: Table, ticks: number, answer?: string): Going {
  let typed = answer;
  let going: Going | undefined;
  for (let tick = 0; tick < ticks; tick += 1) {
    const said = table.host.ask({
      do: "go-on",
      ticks: 1,
      now: 0,
      files: table.files,
      ...(typed === undefined ? {} : { answer: typed }),
    });
    assert.equal(said.is, "going");
    going = said as Going;
    typed = undefined;
    table.written.push(...going.lines.map((line) => asWritten(line).text));
    table.files = (going.files ?? []).map(({ token, name, text }) => {
      if (text !== undefined) table.disk.set(name, text);
      return {
        token,
        text: text === undefined ? (table.disk.get(name) ?? null) : null,
      };
    });
    if (going.ask || going.over || going.stop) break;
  }
  return going!;
}

function keep({ host }: Table): string {
  const said = host.ask({ do: "keep" });
  assert.equal(said.is, "kept");
  return (said as { text: string }).text;
}

const game = (all: Record<string, string>): Scripts =>
  new Map(Object.entries(all));

const HALL = game({
  game: `when the game starts
  @who = the typed answer to "Name?"
  play the {hall}
end`,
  "levels/hall/level": `my name = "Hall"
when the level starts
  wait 2 seconds
  say "The clock strikes, @who."
end`,
  "levels/hall/cat": `my @pats = 0
when the {Hero} talks to me
  my @pats = my @pats + 1
  say "Pats: @pats"
end`,
});

// Three Medals isn't here: a chance goes by its tick, and asking again takes one.
for (const name of ["fight", "order", "questions", "resting", "two-ask"].concat(
  ["family", "lost", "saved-hero", "stolen-colors", "tell-beaten"],
  ["two-levels"],
))
  test(`game/${name} is the same when it is kept at every answer`, () => {
    const { wanted, scripts, files } = readShared(`game/${name}`);
    const { answers = [], prints = [], over } = wanted;
    let { table } = begin(scripts, {}, new Map(files));
    let going = goOn(table, 60 * SECONDS);
    for (const answer of answers) {
      const { written, disk } = table;
      const next = begin(scripts, { kept: keep(table) }, disk);
      assert.equal(next.answer.is, "going");
      table = next.table;
      // What it asked is asked again.
      // (But not why an answer before it wouldn't do: that isn't kept.)
      const { prompt, lines, choices } = going.ask!;
      assert.deepEqual(goOn(table, 60 * SECONDS).ask, {
        prompt,
        lines,
        ...(choices ? { choices } : {}),
      });
      assert.ok(table.written.length > 0);
      table.written = written;
      going = goOn(table, 60 * SECONDS, answer);
    }
    assert.deepEqual(
      table.written,
      prints.map(({ text }) => text),
    );
    assert.deepEqual(going.over, over);
  });

test("a wait goes on for the rest of its time", () => {
  const { table } = begin(HALL);
  goOn(table, SECONDS);
  goOn(table, SECONDS, "Ann");
  assert.deepEqual(table.written, ["Name?"]);
  const next = begin(HALL, { kept: keep(table) }).table;
  goOn(next, 0.9 * SECONDS);
  assert.deepEqual(next.written, []);
  goOn(next, 0.2 * SECONDS);
  assert.equal(next.written[0], "The clock strikes, Ann.");
});

test("a player who stops sees the same menu after", () => {
  const { table } = begin(HALL);
  goOn(table, SECONDS);
  goOn(table, 3 * SECONDS, "Ann");
  goOn(table, SECONDS, "1");
  const menu = table.written.slice(-3);
  assert.deepEqual(menu, ["", "1. Talk to the cat", "q. Stop playing"]);
  assert.equal(goOn(table, SECONDS, "q").stop, true);
  const next = begin(HALL, { kept: keep(table) }).table;
  goOn(next, SECONDS);
  assert.deepEqual(next.written, menu);
  goOn(next, SECONDS, "talk to the cat");
  assert.ok(next.written.includes("Pats: 2"));
});

test("a game whose scripts were changed can't be gone on with", () => {
  const { table } = begin(HALL);
  goOn(table, SECONDS);
  const kept = keep(table);
  const changed = new Map([
    ...HALL,
    ["levels/hall/cat", `when the {Hero} talks to me\n  say "Meow"\nend`],
  ]);
  assert.deepEqual(begin(changed, { kept }).answer, { is: "changed" });
  for (const wrong of ["", "{}", "null", "[]", kept.slice(0, 40)])
    assert.deepEqual(begin(HALL, { kept: wrong }).answer, { is: "changed" });
  assert.equal(begin(HALL, { kept }).answer.is, "going");
});

test("a level that isn't there is said, with the ones that are", () => {
  const { answer } = begin(HALL, { level: "cellar" });
  assert.equal(answer.is, "refused");
  const [problem] = (answer as { problems: { message: string }[] }).problems;
  assert.equal(
    problem!.message,
    'There is no level called "cellar". The levels are: hall.',
  );
});

test("nothing typed is no words at all", () => {
  const asks = game({
    game: `when the game starts
  @name = the typed answer to "Name?"
  if @name == ""
    say "Nobody"
  end
end`,
  });
  const { table } = begin(asks);
  goOn(table, SECONDS);
  goOn(table, SECONDS, "");
  assert.deepEqual(table.written, ["Name?", "Nobody"]);
});

test("a game whose family's script was changed can't be gone on with", () => {
  const { scripts } = readShared("game/family");
  const { table } = begin(scripts);
  goOn(table, SECONDS);
  const kept = keep(table);
  const changed = new Map([
    ...scripts,
    [
      "families/goblins",
      scripts.get("families/goblins")!.replace("Grr", "Boo"),
    ],
  ]);
  assert.deepEqual(begin(changed, { kept }).answer, { is: "changed" });
  assert.equal(begin(scripts, { kept }).answer.is, "going");
});

/** What an answer says of what the player is asked, for a window of its own. */
import assert from "node:assert/strict";
import test from "node:test";

import { createHost } from "../src/host";
import type { Going } from "../src/messages";
import { pickedFrom, typedFor } from "../src/questions";
import { requestFor } from "./support/shared";

function play(scripts: Record<string, string>) {
  const host = createHost();
  const started = host.ask({
    ...requestFor(new Map(Object.entries(scripts)), {}),
    do: "start",
  });
  assert.equal(started.is, "going");
  /** Goes on until it asks something, or is over. */
  return (answer?: string): Going => {
    let typed = answer;
    for (let tick = 0; tick < 1000; tick += 1) {
      const going = host.ask({
        do: "go-on",
        ticks: 1,
        now: 0,
        files: [],
        ...(typed === undefined ? {} : { answer: typed }),
      }) as Going;
      typed = undefined;
      if (going.ask || going.over || going.stop) return going;
    }
    throw new Error("it never asked");
  };
}

const words = (going: Going) => going.ask?.lines.map(({ text }) => text);

test("a menu is asked whole, with its colors, and without what was said", () => {
  const goOn = play({
    game: "when the game starts\n  play the {hall}\nend",
    "levels/hall/level": 'when any {Heroes} enters\n  say "Hello."\nend',
    "levels/hall/cat": `my color = "red"
when the {Hero} talks to me
  say "Purr."
end`,
  });
  const menu = ["1. Talk to the cat", "q. Stop playing"];
  const asked = goOn();
  assert.deepEqual(words(asked), menu);
  assert.deepEqual(asked.ask!.lines[0]!.parts?.at(-1), {
    text: "the cat",
    color: "red",
  });
  assert.equal(asked.ask!.prompt, "> ");
  assert.equal(asked.ask!.wrong, undefined);
  // A terminal is still shown all of it.
  const shown = asked.lines.map(({ text }) => text);
  assert.deepEqual(shown.slice(-3), ["", ...menu]);

  // Each can be picked without typing: its words, and what to type for it.
  const choices = [
    {
      text: "Talk to the cat",
      parts: [{ text: "Talk to " }, { text: "the cat", color: "red" }],
      answer: "1",
    },
    { text: "Stop playing", answer: "q" },
  ];
  assert.deepEqual(asked.ask!.choices, choices);

  const wrong = goOn("9");
  assert.deepEqual(words(wrong), menu);
  assert.deepEqual(wrong.ask!.choices, choices);
  assert.equal(wrong.ask!.wrong, wrong.lines[0]!.text);
  assert.equal(wrong.lines.length, 1);
  // The next time it is asked is another time.
  const again = goOn("1");
  assert.deepEqual(words(again), menu);
  assert.equal(again.ask!.wrong, undefined);
});

test("a question is asked whole, and says why an answer won't do", () => {
  const goOn = play({
    game: `when the game starts
  say "Hm."
  @soup = the answer to "Soup?" with yes, no
  @who = the typed answer to "Name?"
end`,
  });
  const soup = goOn();
  assert.equal(words(soup)![0], "Soup?");
  assert.ok(!words(soup)!.includes("Hm."));
  const wrong = goOn("perhaps");
  assert.deepEqual(words(wrong), words(soup));
  assert.equal(wrong.ask!.wrong, wrong.lines[0]!.text);
  // The answers of a list can be picked, and the one that is typed can't.
  assert.deepEqual(soup.ask!.choices, [
    { text: "Yes", answer: "1" },
    { text: "No", answer: "2" },
  ]);
  assert.deepEqual(wrong.ask!.choices, soup.ask!.choices);
  const name = goOn("yes");
  assert.deepEqual(words(name), ["Name?"]);
  assert.equal(name.ask!.wrong, undefined);
  assert.equal(name.ask!.choices, undefined);
  assert.ok(goOn("Ann").over);
});

test("what is typed for an answer picks that one, whatever the others say", () => {
  assert.deepEqual(typedFor(["Ann", "Bob"]), ["1", "2"]);
  // "2" typed is the first one's own words, so the second has its words.
  const typed = typedFor(["2", "x"])!;
  assert.deepEqual(typed, ["1", "x"]);
  typed.forEach((each, at) => assert.equal(pickedFrom(["2", "x"], each), at));
  // Two that say the same can't be told apart, so none is given.
  assert.equal(typedFor(["2", "2"]), undefined);
});

test("a choice that q means is picked by q, and the game is stopped by quit", () => {
  const goOn = play({
    game: "when the game starts\n  play the {hall}\nend",
    "levels/hall/queen": `when the {Hero} talks to me
  say "Hm."
end`,
  });
  const asked = goOn();
  assert.deepEqual(asked.ask!.choices, [
    { text: "Talk to the queen", answer: "1" },
    { text: "Stop playing", answer: "quit" },
  ]);
  assert.ok(goOn("quit").stop);
});

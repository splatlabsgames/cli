import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { checkAddon } from "../src/addon";
import { planFolder } from "../src/folder";
import { addCoders, bytesOf, Decoder, Encoder } from "../src/web";

const examples = "node_modules/@splatlabsgames/addon-format/examples";

/** An example that comes with the format, as Go sends it. */
function example(name: string) {
  const files: Record<string, string> = {};
  for (const file of readdirSync(`${examples}/${name}`))
    if (file !== "addon.json")
      files[file] = readFileSync(`${examples}/${name}/${file}`, "base64");
  const text = readFileSync(`${examples}/${name}/addon.json`, "utf8");
  return { do: "addon" as const, text, files };
}

test("every example of the format can be imported, but a pointer", async () => {
  const names = readdirSync(examples);
  assert.ok(names.length > 10);
  for (const name of names) {
    const given = example(name);
    const { addon, problems } = await checkAddon(given);
    if (name === "pointer") {
      assert.equal(addon, undefined);
      assert.match(problems.at(-1)!.message, /Export the addon itself/);
      continue;
    }
    assert.deepEqual(problems, [], name);
    assert.deepEqual([...addon!.files].sort(), Object.keys(given.files).sort());
    assert.ok(addon!.name);
  }
});

test("an addon that is wrong isn't given", async () => {
  const sword = example("sword");
  const wrong = [
    { ...sword, text: "{" },
    { ...sword, text: "{}" },
    { ...sword, files: {} },
    { ...sword, files: { "sword.png": btoa("not a picture") } },
    { ...sword, text: sword.text.replace(/"kind": "\w+"/, '"kind": "spoon"') },
  ];
  for (const each of wrong) {
    const { addon, problems } = await checkAddon(each);
    assert.equal(addon, undefined);
    assert.ok(problems.length > 0);
  }
});

test("a game doesn't read the scripts of its addons", () => {
  const script = (name: string) => ({ name, source: "" });
  const plan = planFolder({
    scripts: [
      script("game"),
      script("addons/baker/baker"),
      script("addonsish/maths"),
    ],
    folders: ["addons", "addons/baker", "addonsish"],
  });
  assert.deepEqual([...plan.libraries.keys()], ["addonsish/maths"]);
  assert.deepEqual(plan.problems, []);
});

test("the engine's text and bytes are as a browser's", () => {
  const coders: { TextEncoder?: unknown; TextDecoder?: unknown } = {};
  addCoders(coders);
  assert.equal(coders.TextEncoder, Encoder);
  assert.equal(coders.TextDecoder, Decoder);
  addCoders(globalThis);
  assert.notEqual(globalThis.TextEncoder, Encoder);

  for (const text of ["", "a", "ab", "abc", "50% é 猫 🐈\n\0"]) {
    const bytes = new TextEncoder().encode(text);
    assert.deepEqual(new Encoder().encode(text), bytes);
    assert.equal(new Decoder().decode(bytes), text);
    assert.deepEqual(bytesOf(Buffer.from(bytes).toString("base64")), bytes);
  }
  const all = Uint8Array.from({ length: 256 }, (_, at) => at);
  assert.deepEqual(bytesOf(Buffer.from(all).toString("base64")), all);
  assert.throws(() => new Decoder().decode(Uint8Array.of(0xff)));
  assert.throws(() => new Decoder().decode(Uint8Array.of(0xe7, 0x8c)));
});

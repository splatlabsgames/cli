import assert from "node:assert/strict";
import { test } from "node:test";

import { WINDOW_SETTINGS as at } from "../src/window-settings";

const SCRIPT = `# My window
my title = "Cheese Cellar" # its name
  my columns = 20
my rows = @many
my tile size = 10 + 6
my background = "blurple"

# When it opens
when I open
  my width = 300
  say "hi"
end
`;

test("the top of a script is read, and what is in a rule isn't", () => {
  assert.deepEqual(at.read(SCRIPT), {
    title: { is: "written", value: "Cheese Cellar", line: 2 },
    columns: { is: "written", value: 20, line: 3 },
    rows: { is: "worked out", line: 4 },
    tileSize: { is: "worked out", line: 5 },
    background: { is: "wrong", words: '"blurple"', line: 6 },
  });
  assert.deepEqual(at.read(""), {});
  // The last one counts, as when the game is played.
  assert.equal(at.read("my columns = 3\nmy columns = 4\n").columns?.line, 2);
});

test("one line changes, and nothing else moves", () => {
  const lines = (source: string | null) => source!.split("\n");
  const changed = (next: string | null) =>
    lines(next).flatMap((line, at) =>
      line === lines(SCRIPT)[at] ? [] : [`${at + 1}: ${line}`],
    );
  assert.deepEqual(changed(at.write(SCRIPT, "title", 'The "Big" Cellar')), [
    '2: my title = "The \\"Big\\" Cellar" # its name',
  ]);
  assert.deepEqual(changed(at.write(SCRIPT, "columns", 16)), [
    "3:   my columns = 16",
  ]);
  assert.deepEqual(changed(at.write(SCRIPT, "background", "Light Blue")), [
    '6: my background = "Light Blue"',
  ]);
  assert.equal(at.read(at.write(SCRIPT, "title", "a@b")!).title?.is, "written");
});

test("a new setting goes under the last one at the top", () => {
  assert.equal(
    at.write(SCRIPT, "perspective", "side"),
    SCRIPT.replace('"blurple"\n', '"blurple"\nmy perspective = "side"\n'),
  );
  assert.equal(at.write("", "rows", 9), "my rows = 9\n");
  assert.equal(
    at.write("when I open\n  show\nend\n", "rows", 9),
    "my rows = 9\nwhen I open\n  show\nend\n",
  );
  // A script with a mistake in it can still be changed.
  assert.equal(
    at.write('my title = "x"\nwhen I open\n  say "hi"\n', "rows", 9),
    'my title = "x"\nmy rows = 9\nwhen I open\n  say "hi"\n',
  );
});

test("what can't be written leaves the script as it is", () => {
  // Worked out in the script.
  assert.equal(at.write(SCRIPT, "rows", 9), null);
  // It wouldn't read back as it was asked for.
  assert.equal(at.write(SCRIPT, "columns", 500), null);
  assert.equal(at.write(SCRIPT, "columns", 1.5), null);
  assert.equal(at.write(SCRIPT, "background", "blurple"), null);
  assert.equal(at.write(SCRIPT, "title", "a {b}"), null);
  assert.equal(at.write(SCRIPT, "perspective", "below" as "side"), null);
});

test("a setting is taken out", () => {
  assert.equal(
    at.remove(SCRIPT, "columns"),
    SCRIPT.replace("  my columns = 20\n", ""),
  );
  assert.equal(
    at.remove('my title = "x"\n\nmy rows = 3\n\nwhen I open\nend\n', "rows"),
    'my title = "x"\n\nwhen I open\nend\n',
  );
  assert.equal(at.remove(SCRIPT, "rows"), null);
  assert.equal(at.remove(SCRIPT, "height"), SCRIPT);
});

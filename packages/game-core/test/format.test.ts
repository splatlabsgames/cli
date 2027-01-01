/** What `splat format` makes of a script's file. */
import assert from "node:assert/strict";
import test from "node:test";

import { formatFile } from "../src/format";
import { createHost } from "../src/host";

const TIDY = `# Counts the visits.
my @visits = 0

when I start
  say "Hello!"
  wait 1 second

  say "Bye!"
end

when the hero says "hi"
  if @visits > 2
    say "You again?"
  else
    say "Hi!"
  end
end
`;

const MESSY = `# Counts the visits.
my   @visits = 0
when I start
      say "Hello!"

  wait   1 second
  say "Bye!"
end



when the hero says "hi"
if @visits > 2
say "You again?"
  else
        say "Hi!"
end
  end


`;

test("a messy script is laid out the standard way", () => {
  assert.equal(formatFile(MESSY), TIDY);
});

test("a formatted script stays as it is", () => {
  assert.equal(formatFile(TIDY), TIDY);
});

test("a file ends with one new line", () => {
  assert.equal(formatFile('say "Hi"'), 'say "Hi"\n');
  assert.equal(formatFile('say "Hi"\n\n\n'), 'say "Hi"\n');
});

test("a file with nothing in it stays empty", () => {
  assert.equal(formatFile(""), "");
  assert.equal(formatFile("\n  \n"), "");
});

test("what is in quotes is left alone", () => {
  assert.equal(formatFile('say   "a   b"'), 'say "a   b"\n');
});

test("a script with mistakes is formatted too, and keeps its words", () => {
  assert.equal(
    formatFile('when I start\n      dance   wildly\n  say "Hi\nend'),
    'when I start\n  dance wildly\n  say "Hi\nend\n',
  );
});

test("the host formats a script it is sent", () => {
  assert.deepEqual(createHost().ask({ do: "format", source: MESSY }), {
    is: "formatted",
    source: TIDY,
  });
});

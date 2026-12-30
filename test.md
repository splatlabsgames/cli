# Tests for scripts: the plan so far

A plan, as of 2026-12-30. The first two steps are built: `splat test` runs the
`when testing` rule of one script, of every script in a folder, and of a game's
scripts with the game around them (see "In what order"). Nothing after them
is. It says what was decided, what is only proposed, what was tried, and what
is still open.

## The aim

A script can test itself, and the command runs its tests:

```bash
splat test maths.splatscript    Runs the tests in one script
splat test my-game              Runs the tests in every script of a folder
splat test                      The same, for the folder you are in
```

```splatscript
learn double with @n
  give back @n * 2
end

when testing
  test "doubles 20" if (double with 20) == 40
  test "doubles 0" if (double with 0) == 0
end
```

The command starts the `when testing` rule, shows how each `test if` line went,
and ends with 0 only when all of them passed.

Every script here is an example. What the words are, and what they mean, belongs
in [splat-script](https://github.com/splatlabsgames/splat-script), as for the
rest of the language.

## What is there already

- **`test if` is in the language.** `test if @coins == 3` reports whether a
  check is true, and `test "starts with 3" if @coins == 3` gives it a name. It
  never changes what a script does.
- **Nothing here listens to it.** Tried with the command as it is built today:
  `splat check` finds no problem with a `test if` line, and `splat run` runs
  past one without a word, whether it would pass or fail.
- **Splat Labs shows them.** Its code widget and its builder list each `test if`
  line with a tick or a cross. There the tests sit under a game's own rules,
  like `when the game is over`, and a player plays the game. Nobody plays in
  `splat test`, so it needs a rule of its own to start.
- **The folder `tests` is something else.** It holds this command's own tests,
  each with a `test.json`. Nothing in this plan changes what they are for.

## The five rules

**Decided:** a script may have these, and only `splat test` starts them.

| Rule             | Starts                    | For                                    |
| ---------------- | ------------------------- | -------------------------------------- |
| `before testing` | Once, before any test     | What all the tests need                |
| `before test`    | Before each test          | Setting up what one test needs, a mock |
| `when testing`   | The test itself           | The `test if` lines                    |
| `after test`     | After each test           | Taking away what `before test` set up  |
| `after testing`  | Once, after all the tests | Taking away what `before testing` made |

For a script with two tests, the order is:

1. `before testing`
2. `before test`, the first `when testing`, `after test`
3. `before test`, the second `when testing`, `after test`
4. `after testing`

**Proposed:**

- **`after test` and `after testing` always run,** also when a test failed or
  ran out of time. What they take away is taken away either way.
- **A `test if` line in one of the four counts too.** If setting up went wrong,
  that is worth knowing.
- **`splat run` never starts any of them,** and `splat check` reads them like any
  other rule.

## What a test is

**Proposed:** a test is one `when testing` rule. Its `test if` lines are its
checks. It passes when every one of them ran and was true.

Splat Labs calls each `test if` line a test, and counts those. Here the rule
has to be the test, because `before test` and `after test` need something to
stand around. This is open (see below).

### More than one in a script

**Proposed:** a test can have a name, so a script can have several:

```splatscript
when testing "the sword hurts more"
  take the sword
  test if my attack damage == 3
end

when testing "a meal heals"
  eat a meal
  test if my health == 10
end
```

It is needed because of a rule the language already has. In a script that runs
one rule at a time, two rules with the same first line are a mistake, and only
the first is used. Tried: two `when I start` rules in one script get the warning
"There's already a "when I start" on line 1. Only that one is used."

A test without a name is shown by its script's name.

## What runs, and what doesn't

**Proposed:**

- **The game doesn't start.** Each script's settings are read, as always. But
  none of the starts in the README run: not `when the game starts`, not
  `when I join`, not `when the level starts`, not `when I start`. A test that
  has to answer a menu first isn't a test.
- **After that, everything works as in a game.** A test can tell another script
  to do something, send a trigger, or `play the {first}`. That starts the level
  and the things in it, as it would in a game.
- **No clock.** Ticks go by as fast as they can, so `wait 2 seconds` takes no
  time to watch. A test is over when nothing is going on any more, which the
  game already knows how to tell. One that is still going after 10 seconds of
  its own time is stopped, and has failed.
- **Nobody answers.** A question asked in a test fails it, with words that say
  so. It never waits for the keyboard. Mocks may change this (see below).
- **What a script says isn't shown,** so the list of tests stays easy to read.
  `--debug` shows it, with what the scripts log.
- **Nothing is kept.** `splat test` reads no game that was stopped, and writes
  nothing in `.save`. What a test writes to a file is gone when it is over.
- **The same chances each time.** The seed is 1 unless `--seed` gives another,
  as in the tests of this command.

### One game for each script

**Proposed:** each script with tests gets a game of its own, begun afresh. Its
tests run in that one game, in the order they are written. So one script's
tests can't spoil another's, and `before test` and `after test` have real work:
what a test changes is still changed for the next one unless they put it back.

The other way is a new game for each test. Then no test can spoil another, and
`after test` has almost nothing to do.

## Mocks

### A mock of a rule

**Decided:** a test starts a rule through a mock of it. The rule has its own
`test if` lines, and the mock is a record of how the run went.

```splatscript
when I start
  say "Hi there!"
  test if no == no
  test if "hi" == "goodbye"
end

when testing
  @m = mock when I start
  trigger @m

  # Did the rule come to its end?
  test if @m.happy

  # Did it get to any of its own tests?
  test if the number of @m.tests > 0

  if @m.tests.1.happy
    say "The first test passed"
  end
  if @m.tests.2.happy
    say "The second test passed"
  end
end
```

- **`@m = mock when I start`** makes a mock of one rule, named by its first
  line, and keeps it in a variable.
- **`trigger @m`** starts it. `@m` is a record from the first line on, and
  `trigger` fills it in.

### Rules test themselves

**Decided:** the checking is done by the rule's own `test if` lines. A rule may
say many things and do much more, and a mock can't have a question ready for
all of it. So what a rule should have done is written in the rule, where its
values are.

Those lines count for the test whose mock ran them. In the script above, the
test fails because `"hi" == "goodbye"` is false, whatever else it asks.

The mock is for looking at the rule and its tests, and that is all. It has no
questions about what a rule said or did: no `test @m said "Hi there!"`, and no
`test` in front of a step.

### What the record holds

**Decided:**

| In the record      | Holds                                               |
| ------------------ | --------------------------------------------------- |
| `@m.timeout`       | How many seconds the rule may run. The test sets it |
| `@m.happy`         | Yes or no: whether the rule came to its end         |
| `@m.error`         | Why it isn't happy, in words, like `"Timed out"`    |
| `@m.tests`         | A list, with a record for each `test if` that ran   |
| `@m.tests.1.happy` | Yes or no: whether the first of them passed         |

- **`happy` is about the run, and not about its tests.** It is no when the rule
  didn't end as it should: it was stopped by an error, or the like. A `test if`
  line that failed doesn't change it.
- **It is a record, so it needs no new words to ask.** Tried, with a record
  made by hand: `test if @m.happy`, `test if the number of @m.tests > 0`,
  `if @m.tests.1.happy` and `repeat for @test in @m.tests` all have no problems
  today, and run.
- **It may hold more later.**

**Proposed:** each test's record also has `words`, its name or its check as it
is written, and `line`, the line it is on.

### When a rule takes too long

**Decided:** the test says how long a mocked rule may run, before it starts it.
A rule that is still going then is stopped. It is not happy, and its `error`
says why.

```splatscript
when testing
  @m = mock when I start
  @m.timeout = 10
  trigger @m

  # happy is no when the rule timed out
  test if @m.happy
  test if @m.error != "Timed out"
end
```

`timeout` is in seconds, like the language's own times (`wait 2 seconds`).

**Proposed:**

- **Without a `timeout`, it is 10 seconds.**
- **The time is the game's own,** in ticks, and not the clock's. So a rule that
  waits 5 seconds is done at once, and still never times out at 10.
- **A rule that timed out doesn't fail the test by itself.** The test asks, as
  above. One that expects a rule to go on for good can say so.
- **`error` is nothing when the rule is happy.**

### Why a mock

The mock is the scope. What it holds is what happened in that one run of that
one rule, and the variable says which:

```splatscript
when testing
  @start = mock when I start
  @hurt = mock when I get hurt
  trigger @start
  trigger @hurt

  test if @start.happy
  test if the number of @hurt.tests == 2
end
```

It would show like this:

```text
guard.splatscript
  failed  greets
            passed  no == no (line 3)
            failed  "hi" == "goodbye" (line 4)
            passed  @m.happy
            passed  the number of @m.tests > 0
```

**Proposed:**

- **`trigger @m` waits,** as `trigger "alarm"` does, and then the test goes
  on. In a script that runs one rule at a time, a rule that starts takes over
  from the one that is running, and only a trigger is different. Tried: a rule
  that sends a trigger to another rule of its own script goes on after it.
- **A `test if` line that wasn't come to is no failure,** as for any under a
  rule that isn't a test's own (see What it shows). Otherwise a test that takes
  one side of an `if` would fail for the other side. It isn't in `@m.tests`.
- **A mock is only for tests.** Outside the five rules, the line is an error.

**Decided:** a mocked rule runs for real. `say` says its words, `patrol` walks
and `attack` takes health, as in a game. A test of steps that weren't done
would say nothing about the rule.

So a rule with a step that never ends runs until its time is up (see When a
rule takes too long).

### Setting mocks up in `before test`

**Decided:** a mock can be made in `before test`, for the tests to trigger. It
is made with `local`, which is new for a rule.

```splatscript
before test
  local @m = mock when I start
  @m.timeout = 5
end

when testing "greets"
  trigger @m
  test if @m.happy
end

when testing "has two tests"
  trigger @m
  test if the number of @m.tests == 2
end
```

`before test` runs before each test, so each one gets a mock that nothing has
triggered yet.

### `local`

**Decided:** `local` is how a test keeps from changing a global by accident. It
gets two new meanings, both changes in splat-script.

**In any rule,** `local` makes the variable the rule's own, as it does in a
function today:

```splatscript
when I start
  local @foo = "bar"
  @foo = "bee"
  say @foo
end
```

- It hides a global `@foo`, if there is one.
- Setting `@foo` after that changes the local, and never the global.
- It is gone when the rule ends.

**In the five rules for testing,** a `local` reaches further than its own rule,
and only there. It is local to all of the script's testing: one made in
`before test` can be read and set in `when testing` and in `after test`. That
is what lets `before test` make a mock for a test to trigger.

**Decided:** it lasts for all of a script's testing. One that a test makes is
still there for the next test. What should not be carried on is taken away in
`after test`, or in `after testing` for what `before testing` made:

```splatscript
before test
  local @m = mock when I start
end

when testing
  trigger @m
end

after test
  @m = nothing
end
```

A rule that a mock starts is not one of the five. It doesn't see the tests'
locals, and so it reads and sets the globals as it would in a game.

Tried: `local` in a rule is an error today. It says that `local` only goes
inside a function, and to leave it out everywhere else.

### What the words there are can do

`before test` and `after test` can set a test up with the words there are:

```splatscript
before test
  my health = 10
  {Game} give 5 coins to the {Hero}
end

after test
  {Game} take 5 coins from the {Hero}
end
```

They can't stand in for:

- what the player answers,
- what a file holds,
- the time on the clock.

**Open:** which of these get words, and what the words are. One for answers
might read `the next answer is "yes"`. Until then, a script is easiest to test
when its questions are in one rule and its sums are in functions.

## In a game's folder

**Proposed:**

- **A file is tested with its game around it.** `splat test hero.splatscript`
  reads the whole folder, so `{Game}` and the hero's imports are there. Then it
  runs only the hero's tests. This is unlike `splat run`, which runs a file by
  itself.
- **A folder runs every script that has a `when testing`,** in the order of
  their names, each in its own game.
- **A script's own four rules run for its tests,** and so do those in
  `game.splatscript`, which are for the whole game. Another thing's
  `before test` does not run.
- **A library can have tests.** `splat test treasure.splatscript` tests its
  functions, and the scripts that import it are not bothered (see below).

## What it shows

**Proposed:**

```text
maths.splatscript
  passed  doubling
  failed  halving
            passed       halves 8
            failed       halves 7 (line 14)
            not checked  rounds down (line 15)

hero.splatscript
  passed  the sword hurts more

3 tests: 2 passed, 1 failed
```

- **A test that passed is one line.** One that didn't shows each of its checks.
- **Not checked** is a `test if` line that was never reached, such as one under
  an `if` that was false. It is not a pass, as in Splat Labs, so its test has
  failed.
- **A `test` line under another rule,** like `when I am beaten`, belongs to
  the test that made it run. If none did, it is listed as skipped, and is no
  failure.
- **With no tests at all** it says so.

| The command ends with | When                                                    |
| --------------------- | ------------------------------------------------------- |
| 0                     | Every test passed, or there were none                   |
| 1                     | A test failed or wasn't checked, or a script has errors |
| 2                     | The command was written wrong, as now                   |

A script with errors isn't run, as with `splat run`. Its problems are shown.

## What it needs from the language

These were tried with the command as it is built today, which carries
splat-script 0.8.0.

| Line             | What `splat check` says                                |
| ---------------- | ------------------------------------------------------ |
| `when testing`   | `I don't know "testing".` It is read as a rule.        |
| `after testing`  | `I don't know "testing".` A time is wanted after it.   |
| `after test`     | `I don't know "test".`                                 |
| `before testing` | `This end has no open block.` It isn't read as a rule. |
| `before test`    | The same.                                              |

So:

- **`when testing` needs nothing new.** A game may add its own events after
  `when`, and this command's are in `host/src/vocabulary.ts`.
- **`before` can't start a rule.** The grammar has `when`, `every` and `after`.
  This needs a change in splat-script.
- **`after` wants a time,** as in `after 3 seconds`. `after test` and
  `after testing` need a change there too, or a way for a game to take the line
  first.

Four lines that would need no change, if the language shouldn't grow:
`when testing starts`, `when a test starts`, `when a test ends` and
`when testing ends`.

The lines of a mock were tried the same way:

| Line                                 | What `splat check` says                             |
| ------------------------------------ | --------------------------------------------------- |
| `@m = mock when I start`             | `To remember something, write "@m = 3"`, and on     |
| `trigger @m`                         | `Name the trigger in quotes, like trigger "alarm".` |
| `test if @m.happy`                   | No problems.                                        |
| `test if the number of @m.tests > 0` | No problems.                                        |
| `if @m.tests.1.happy`                | No problems.                                        |

So:

- **`trigger` takes only a name in quotes,** or `my family`. A variable after
  it needs a change in splat-script.
- **`mock when I start` may need none.** A game's word may start with the
  variable it sets, as `@reply = the answer to "Ready?"` does here. But `when`
  is a word the language keeps for itself, so it has to be found out whether a
  game's word may have it in the middle.
- **Asking the mock needs none,** as it is a record.
- **`local` in a rule is new.** Today it only goes inside a function. In the
  five rules for testing it also has to reach from one rule to the others.

**To find out, in splat-script:**

- Whether `when testing "one"` and `when testing "two"` count as two different
  first lines, or get the "already" warning.
- Whether a `test if` line's result can say which line it is. Today it has the
  words, who ran it, pass or fail, and the time. Two tests with the same words
  can't be told apart.
- How to keep the import warning quiet. Tried: a library with a rule gets
  "Only functions come in from "maths". Its rules and settings do nothing
  here." The five rules should be left out of that.

## How it would be built

- **`internal/cli/cli.go`:** the `test` command, with `--seed`, `--debug` and
  `--disable`. Its help, and the README.
- **A new `internal/test`:** finds the scripts, as `internal/scripts` does for
  `run`, and asks the host to run them. It keeps no clock and reads no keys.
  It writes the list and picks the code to end with.
- **`host/src/messages.ts` and `internal/engine/messages.go`:** a request to
  test, which names the script whose tests to run, and an answer with each test
  and its checks. Change both together.
- **`host/src/vocabulary.ts`:** the five events, for every kind of script.
- **`host/src/game.ts`:** a way to begin without the starts, to start one rule
  and go on until nothing is going on, and to listen to `test if` lines. The
  language's player has the listener already (`createScriptTests`). The
  language's `scriptTestLines` lists the lines of a script, for the ones that
  were not checked.
- **The mock, in `host/src/game.ts` and `host/src/words.ts`:** a way to start
  one rule and wait for it, and a record of how it went, with its tests, put in
  the variable. How much of this the language's player can do, and how much needs a
  change in it, is to find out.
- **`internal/files`:** nothing new to open. Files a test writes go nowhere.
- **`tests`:** a `test.json` gets a way to say that the folder is run with
  `splat test`, and what each test should come to. Both halves then run them,
  as for the rest.

### In what order

1. `when testing` in one script, with the list and the code. It needs nothing
   new from the language. **Built**, and in the README under "Testing". What it
   does that the plan didn't say:
   - A check under another rule or in a function counts for the test when the
     test gets there, as with a trigger. One it never got to is `skipped`.
   - A script by itself does one rule at a time, so a timer or a `when` rule
     that starts while the test is going takes over from it. The test then
     fails and says so. A rule for a trigger doesn't take over.
   - Checks are told apart by their words. Two `test if` lines with the same
     words count as one, which passes when both did.
2. A game's folder, and a file with its game around it. **Built**, and in the
   README under "A folder" and "In a game". What was settled in building it:
   - **Which game a file is in:** the nearest folder above it that `splat run`
     would play, which is one with a `game.splatscript` or a `levels` folder.
     A game reads every script under its folder, so every one of them is
     tested with that game. Any other script is tested by itself.
   - **A folder that isn't a game** has each script in it tested by itself,
     and each game in it as a game.
   - **A thing in a level:** the command puts the hero in that level, with the
     level and its things there and nothing started. The same for a level's
     own script. For the game's, the hero's, the window's and a library's, no
     level is being played, and a test can `play` one, which then starts.
   - **A library** is put in the game for its test. It is read as a library
     is, with the words every kind of script has.
   - **A family's test** is run as each of its things, unless a thing has a
     test of its own, as the language joins a family's rules to its things'.
   - **A check that another script runs** counts for the test that made it
     run, and says which file it is in when it fails.
   - **A game that ends under a test** fails it, with words that say so.
   - **Errors:** a game with an error in any script isn't tested. In a folder
     that isn't a game, a script with errors and no test is left alone.
   - **Things do one rule at a time,** as a script by itself does, so a timer
     in a thing takes over from its test. The game's, the hero's and a level's
     rules go side by side, and nothing takes over there.
3. Names for tests, once it is known how the language counts them.
4. The four rules around the tests, once their words are settled in
   splat-script.
5. A mock of a rule.
6. Stand-ins for answers, files and the clock.

The specification comes before each step that needs new words. The manual and
a tutorial come after each step that people can use.

## Outside this repo

The command is one part of it. The words have to be in the language, and
people have to be told.

### The specification

In [splat-script](https://github.com/splatlabsgames/splat-script), where the
language is. Each change comes with its examples, which that package's tests
read, and with its problems and their words.

| Chapter       | What changes                                              |
| ------------- | --------------------------------------------------------- |
| 2, Shape      | `before` starts a rule, and `after` may have no time      |
| 3, Values     | `local` in a rule, and how far it reaches in testing      |
| 6, Steps      | `test`: what counts as a test, and who starts them        |
| 7, Triggers   | `trigger` with a mock in a variable                       |
| 9, Running    | The five rules, their order, and what a mock's record has |
| 11, Problems  | The new problems, and `local`'s old one                   |
| 12, Reference | The grammar, with all of the above                        |

Then a new version of the package, the highlighter and the VS Code extension,
so the new words get their colors.

### This command

A new version of the language is taken in as CONTRIBUTING says: raise the
version in `package.json`, run `pnpm spec:tests ../splat-script`, then
`pnpm check`. The README gets `splat test` and the words for testing, and the
CHANGELOG says what is new.

### splatscript.com

In [splatscript.com](https://splatscript.com)'s own repo:

- **The specification** is copied there by `pnpm spec`, once the new version is
  out.
- **The manual** has a page for each word. `test`, `local` and `trigger` have
  one already, and each needs the new part. New pages: `mock`, `when testing`,
  `before test`, `after test`, `before testing` and `after testing`.
  `pnpm manual:check` runs every example, so the site needs the new versions of
  the language and of this command first.

### Tutorials

On splatscript.com, each a file in `_tutorials` with `runs_in: terminal`. Each
needs a poster picture, 1200 by 675, which is also what shows when it is
shared, and a picture of its tests running in a terminal
(`assets/tutorials/<slug>-run.webp`).

**Proposed:** three, in this order.

1. **Test a function.** `when testing`, `test if`, and `splat test`. What
   passed, failed and not checked look like.
2. **Get ready, clean up.** The four rules around a test, and `local`, so a
   test changes nothing it shouldn't.
3. **Test a rule.** A mock: `trigger @m`, `@m.happy`, `@m.tests`, and a
   `timeout` for a rule that never ends.

### A blog post

**Decided:** a post about testing on the Splat Labs blog
([blog.splatlabs.games](https://blog.splatlabs.games)), which is `apps/blog` in
the chickensplat repo. Its featured picture is made with Codex's imagegen.

As that blog's README and its other posts have it:

- **The post** is `_posts/YYYY-MM-DD-<slug>.md`, with a `title`, a
  `description`, an `image` and an `image_alt`. What is above `<!--more-->` is
  its summary on the home page.
- **Its scripts** go in code blocks marked `splatscript`. The blog colors them
  with the public highlighter, so it needs the version that knows the new
  words:
  `pnpm --filter blog update --latest @splatlabsgames/splat-script-highlight`.
- **The picture** is made with the built-in imagegen tool through `codex exec`,
  as the other posts' pictures were. It is 16:9, saved as
  `assets/posts/sources/<slug>-art.png`, and resized to
  `assets/posts/<slug>.webp` at 1600 by 900.
- **The prompt is kept** beside it, in `assets/posts/sources/<slug>-prompt.md`,
  with the pictures it was given to go by. Cooper is drawn from the brand's
  own pictures of him, so he looks as he does everywhere else.

**Proposed:** the post shows one script from start to finish: a function with a
test, then `before test` and `after test`, then a mock of a rule. It links to
the tutorials for the rest. It comes out with the release that has mocks, so
nothing in it is still to come.

**To find out:** how the blog goes live.

### The scripting guide on Splat Labs

**Decided:** real docs in the scripting guide at
[splatlabs.games/help/character-scripting](https://splatlabs.games/help/character-scripting):
a new page named "Testing", right after "The hero script".

The guide is in the chickensplat repo, in
`apps/website/src/help/character-scripting`, with a Markdown file for each
page. A page's place comes from `order` in its front matter.

- **The page** is `testing.md`, with the title "Testing". "The hero script" has
  order 13, so this one gets 14, and "Bosses made of parts" and "Recipes &
  Tips" each move one on.
- **What is there already moves in.** "Getting started" has a part called
  "Testing a game", with `test if`, the Tests script and the Test results
  drawer. It goes to the new page and leaves a link behind. Its places keep
  their names (`scripts.tests`, `scripts.tests-script`, `scripts.tests.show`),
  as the builder's help buttons and two other pages point at them.
- **What is new is added:** `when testing`, the four rules around it, `local`,
  mocks and their record, and `splat test`.
- **"Every word"** gets the new words too.

**Proposed:**

- **It joins the nav's Rules group,** as "Testing". A page has to be in a
  group, with a `nav` name, to show in the guide's nav row.
- **Scripts that only `splat test` can run are shown to read,** in
  `splatscript read` fences. A plain fence there is a live code box, which
  would have nothing to start them.

The page is docs only. Nothing in this plan changes Splat Labs itself: the
five rules are started by `splat test`, and the page says so where it matters.

### Publishing

**Decided:** carrying out this plan includes publishing it. Sean asked for
this on 2026-12-30: Claude, doing the work of the plan, also pushes the changes
to GitHub and puts the new versions on npm. It isn't left for someone to do by
hand afterwards.

In this order, as each later one needs the one before:

1. **The language.** It is changed in the private Splat Labs repo
   (chickensplat) first, in its copy of the package, with the specification.
   Then the change is copied to
   [splat-script](https://github.com/splatlabsgames/splat-script) and pushed,
   with notes under `## Unreleased`. Then its **Publish to npm** workflow is
   run for the language and for the highlighter, and **Publish the VS Code
   extension** for the extension. Its CONTRIBUTING has the list to go through
   first, under "When the language changes".
2. **This command.** The new language version is taken in and the work is
   pushed, with what changed under `## Unreleased`. Then the **Release**
   workflow is run on `main`. It publishes `splatscript` and the package for
   each system on npm, and puts the downloads on GitHub.
3. **splatscript.com.** The specification, the manual and the tutorials are
   pushed to its repo, once the two above are on npm, as `pnpm manual:check`
   needs them. The push is what puts them on the site.
4. **The scripting guide's Testing page** is pushed with the chickensplat
   repo.

5. **The blog post** is pushed with the chickensplat repo, once what it shows
   can be installed.

**Proposed:**

- **A dry run first, each time.** All three workflows have one. A version that
  is on npm can't be taken back, so the real run comes only after the dry run
  and `pnpm check` are clean.
- **One release for each step of "In what order" that people can use,** and
  not one at the very end.
- **While a version starts with `0.`, a breaking change is a `minor`,** as
  splat-script's CONTRIBUTING says. `local` and the new rule words add to the
  language and break nothing, so they are a `minor` too.

## Still open

- **A rule that takes over from a test.** As built, the test fails. The other
  way is that nothing takes over from a testing rule, which would make a script
  behave differently under test than when it runs.
- **The words of the four rules.** `before` and `after` as asked for, which
  needs the language to change, or the four `when` lines above, which doesn't.
- **What is counted.** A test as a `when testing` rule, as here, or as a
  `test if` line, as in Splat Labs. The list above counts the rules, and shows
  the lines of one that failed.
- **One game for each script, or for each test** (see above).
- **Whose `before test` runs** in a game: the script's own and the game's, as
  proposed, or every script's.
- **The other words `error` can hold,** besides `"Timed out"`.
- **What else a mock's record holds,** later.
- **A mock that is triggered twice:** whether it knows both runs, or the last.
- **Other stand-ins:** which of answers, files and the clock get words (see
  Mocks).
- **Testing a whole game by playing it,** with answers written down
  beforehand. The `test.json` files do this for the command's own tests. It
  could be opened to everyone later, and nothing here stands in its way.

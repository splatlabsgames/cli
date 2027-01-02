# Tests for scripts: the plan so far

A plan, as of 2026-12-30. It says what was decided, what is only proposed, what
was tried, and what is still open.

It changed that evening: **every new word goes in the language, and none in
this command** (see the next part). What was built before that put
`when testing` among the command's own words, so it has to move. "Where it
stands" says what is built, and "In what order" what comes next.

**The words for starting a rule changed after this was built.** `trigger @spy` is
now `do @spy`, `trigger "alarm"` is `broadcast "alarm"`, and what a message
brought is `message 1st value`, where this plan has `trigger 1st value`. A spy
gives its values to any rule, and not only to a `when "alarm"`. The plan below
keeps the words it was built with. The [README](../README.md) has today's.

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

## Everything is in the language

**Decided:** this command invents no syntax. Sean said so on 2026-12-30: "I
don't want this cli app inventing ANY new syntax. EVERYTHING goes in the
language."

So every new word and line in this plan is a word of Splat Script itself, in
[splatscript-language](https://github.com/splatlabsgames/splatscript-language), with its part of
the specification:

1. `when testing`, and `when testing "a name"`.
2. `before testing`, `before test`, `after test` and `after testing`, written
   like that.
3. `local` in a rule, and how far it reaches in the rules for testing.
4. Spies: `@spy = spy on when I start`, and `trigger @spy`.
5. Mocked answers, and spies on functions (step 9).
6. Anything else that testing turns out to need, like mocks for a file or
   the clock.

What is left for this command is to run them: to find the scripts, start the
rules in their order, and show how the `test if` lines went. It adds nothing to
`packages/game-core/src/vocabulary.ts` for testing, and the `testing` word that is there now
comes out.

That a line "needs no change in the language" is no reason to choose it. Where
this plan weighed that before, it no longer counts.

## Where it stands

- **Released, in 0.6.0:** `splat test` for one script, a folder and a game
  (steps 1 and 2 of "In what order"). There `when testing` was a word of this
  command's, and the language didn't have it.
- **Released, in the language 0.11.0:** the five rules as the language's own
  words, with their part of the specification (step 3).
- **Built here, and committed:** this command with the language at 0.11.0
  and no `testing` word of its own (step 4).
- **Built here, and committed:** a script's tests run by their names (step
  5).
- **Built here, and committed:** the four rules around the tests are started
  (step 6).
- **Released, in the language 0.12.0:** `local` in a rule, and how far it
  reaches in the five rules (the language's half of step 7).
- **Built here, and committed:** this command with the language at 0.12.0
  (the other half of step 7).
- **Released, in the language 0.14.0:** spies in the language (the
  language's half of step 8), on 2026-12-31. The Splat Labs vocabulary and
  the highlighter were released with it, both at 0.12.0, and the VS Code
  extension at 0.11.0.
- **Renamed on 2026-12-31,** at Sean's word: what was built as a mock,
  `@m = mock when I start`, is a spy, `@spy = spy on when I start`. Only the
  words changed.
- **Released, in 0.8.0:** this command's half of step 8, with the language
  at 0.14.0.
- **Written, and committed:** the scripting guide's Testing page, in the
  chickensplat repo, on 2026-12-31. With it: the link left in "Getting
  started", the two pages after it moved one on, the table in "Every word",
  the guide's part on `local`, which still said it was only for functions,
  the page's picture, and the links to the part that moved, the blog post's
  among them. Splat Labs was raised to the language 0.14.0 and the vocabulary
  0.12.0 for it, and that raise is committed and pushed there.
- **Built and released on 2026-12-31:** step 9, mocked answers and spies on
  functions. The language is 0.15.0, the vocabulary and the highlighter
  0.13.0, the VS Code extension 0.12.0, and this command 0.9.0. Written for
  it: on splatscript.com the specification, the manual's pages for
  `spy on`, `trigger`, `when testing` and `learn`, and a step in the tutorial
  "Put it to the test"; in Splat Labs' guide the Testing page and the table
  in "Every word", with Splat Labs raised to those versions. Mocks for files
  and the clock are not designed.
- **Thrown away on 2026-12-30,** at Sean's word, to start afresh: a first try
  at names for tests in this repo, which put `when testing {text}` among this
  command's words, and a start on the five rules in the splat-script repo,
  which broke off halfway and was never checked. Neither was committed. Both
  repos are as their last commit has them, but for this plan.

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

**Decided:** a script may have these, written like this. They are words of the
language, and no game starts them: only something that tests the script does,
which here is `splat test`.

| Rule             | Starts                    | For                                    |
| ---------------- | ------------------------- | -------------------------------------- |
| `before testing` | Once, before any test     | What all the tests need                |
| `before test`    | Before each test          | Setting up what one test needs, a spy  |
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
- **The order is the language's to say,** in the specification, so that every
  tool that tests a script runs them alike.

## What a test is

**Built:** a test is one `when testing` rule. Its `test if` lines are its
checks. It passes when every one of them ran and was true.

Splat Labs calls each `test if` line a test, and counts those. Here the rule
has to be the test, because `before test` and `after test` need something to
stand around. This is open (see below).

### More than one in a script

**Decided:** a test can have a name, so a script can have several:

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

The name is part of the language's `when testing`, like the rule itself. Tried,
with `when testing {text}` among this command's words, where it doesn't
belong: `when testing "one"` and `when testing "two"` are two rules, as the
language tells rules apart by their first line's words and what is in its
slots. Two with the same name get the "already" warning. It will be the same
with the word in the language.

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
  so. It never waits for the keyboard. A spy answers for the rule or the
  function it starts (see "Mocked answers, and spies on functions").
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

One case would get a new game: a test that was stopped. Its rule may still be
going, or waiting for an answer, or the game is over, so nothing after it
could be trusted in that game. The script's other tests begin in a new one.

## Spies

### A spy on a rule

**Decided:** a test starts a rule through a spy on it. The rule has its own
`test if` lines, and the spy is a record of how the run went.

```splatscript
when I start
  say "Hi there!"
  test if no == no
  test if "hi" == "goodbye"
end

when testing
  @spy = spy on when I start
  trigger @spy

  # Did the rule come to its end?
  test if @spy.happy

  # Did it get to any of its own tests?
  test if the number of @spy.tests > 0

  if @spy.tests.1.happy
    say "The first test passed"
  end
  if @spy.tests.2.happy
    say "The second test passed"
  end
end
```

- **`@spy = spy on when I start`** makes a spy on one rule, named by its first
  line, and keeps it in a variable.
- **`trigger @spy`** starts it. `@spy` is a record from the first line on, and
  `trigger` fills it in.
- **Both lines are the language's,** with what a spy's record holds, so the
  specification says what they mean.

### Rules test themselves

**Decided:** the checking is done by the rule's own `test if` lines. A rule may
say many things and do much more, and a spy can't have a question ready for
all of it. So what a rule should have done is written in the rule, where its
values are.

Those lines count for the test whose spy ran them. In the script above, the
test fails because `"hi" == "goodbye"` is false, whatever else it asks.

The spy is for looking at the rule and its tests, and that is all. It has no
questions about what a rule said or did: no `test @spy said "Hi there!"`, and no
`test` in front of a step.

### What the record holds

**Decided:**

| In the record        | Holds                                               |
| -------------------- | --------------------------------------------------- |
| `@spy.timeout`       | How many seconds the rule may run. The test sets it |
| `@spy.happy`         | Yes or no: whether the rule came to its end         |
| `@spy.error`         | Why it isn't happy, in words, like `"Timed out"`    |
| `@spy.tests`         | A list, with a record for each `test if` that ran   |
| `@spy.tests.1.happy` | Yes or no: whether the first of them passed         |

- **`happy` is about the run, and not about its tests.** It is no when the rule
  didn't end as it should: it was stopped by an error, or the like. A `test if`
  line that failed doesn't change it.
- **It is a record, so it needs no new words to ask.** Tried, with a record
  made by hand: `test if @spy.happy`, `test if the number of @spy.tests > 0`,
  `if @spy.tests.1.happy` and `repeat for @test in @spy.tests` all have no problems
  today, and run.
- **It may hold more later.**

**Proposed:** each test's record also has `words`, its name or its check as it
is written, and `line`, the line it is on.

### When a rule takes too long

**Decided:** the test says how long a rule that is spied on may run, before it starts it.
A rule that is still going then is stopped. It is not happy, and its `error`
says why.

```splatscript
when testing
  @spy = spy on when I start
  @spy.timeout = 10
  trigger @spy

  # happy is no when the rule timed out
  test if @spy.happy
  test if @spy.error != "Timed out"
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

### Why a spy

The spy is the scope. What it holds is what happened in that one run of that
one rule, and the variable says which:

```splatscript
when testing
  @start = spy on when I start
  @hurt = spy on when I get hurt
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
            passed  @spy.happy
            passed  the number of @spy.tests > 0
```

**Proposed:**

- **`trigger @spy` waits,** as `trigger "alarm"` does, and then the test goes
  on. In a script that runs one rule at a time, a rule that starts takes over
  from the one that is running, and only a trigger is different. Tried: a rule
  that sends a trigger to another rule of its own script goes on after it.
- **A `test if` line that wasn't come to is no failure,** as for any under a
  rule that isn't a test's own (see What it shows). Otherwise a test that takes
  one side of an `if` would fail for the other side. It isn't in `@spy.tests`.
- **A spy is only for tests.** Outside the five rules, the line is an error.

**Decided:** a rule that is spied on runs for real. `say` says its words, `patrol` walks
and `attack` takes health, as in a game. A test of steps that weren't done
would say nothing about the rule.

So a rule with a step that never ends runs until its time is up (see When a
rule takes too long).

### Setting spies up in `before test`

**Decided:** a spy can be made in `before test`, for the tests to trigger. It
is made with `local`, which is new for a rule.

```splatscript
before test
  local @spy = spy on when I start
  @spy.timeout = 5
end

when testing "greets"
  trigger @spy
  test if @spy.happy
end

when testing "has two tests"
  trigger @spy
  test if the number of @spy.tests == 2
end
```

`before test` runs before each test, so each one gets a spy that nothing has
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
is what lets `before test` make a spy for a test to trigger.

**Decided:** it lasts for all of a script's testing. One that a test makes is
still there for the next test. What should not be carried on is taken away in
`after test`, or in `after testing` for what `before testing` made:

```splatscript
before test
  local @spy = spy on when I start
end

when testing
  trigger @spy
end

after test
  @spy = nothing
end
```

A rule that a spy starts is not one of the five. It doesn't see the tests'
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

They can't mock:

- what the player answers,
- what a file holds,
- the time on the clock.

**Decided on 2026-12-31:** the player's answers are mocked by a spy (the next
part). **Open:** mocks for a file and for the clock. Nothing needs them yet.

### Mocked answers, and spies on functions

**Decided on 2026-12-31,** by Sean: the spy does the mocking, and a spy can
be on a function. This is step 9.

```splatscript
learn to ask for a name
  local @typed = the typed answer to "What is your name?"
  give back @typed
end

when I start
  @name = ask for a name
  say "Hi, @name!"
end

when testing "the start greets by name"
  @spy = spy on when I start
  @spy.answers = ["Sean"]
  trigger @spy
  test if @spy.happy
  test if @spy.asked.1 == "What is your name?"
  test if the number of @spy.answers == 0
end

when testing "ask for a name gives the name back"
  @s = spy on ask for a name
  @s.answers = ["Sean"]
  trigger @s
  test if @s.gave == "Sean"
end
```

- **`@s = spy on` and a function's name** makes a spy on a function. The
  first word after `spy on` decides: one that starts a rule (`when`, `after`,
  `every`) is a rule, and anything else is a function's name.
- **No values on that line.** `spy on pay with 3` is an error, which says to
  give them at the trigger.
- **`trigger @s with 3`,** and `trigger @s with @price = 3`: values after
  `with`, written as a trigger's are. `and go` stays an error.
- **Both lines still go only in the five rules for testing.**

What a spy holds, with the new names:

| Name      | Holds                                           | Before the trigger | Set by       |
| --------- | ----------------------------------------------- | ------------------ | ------------ |
| `rule`    | A spy on a rule: the rule's first line          | The same           | `spy on`     |
| `learned` | A spy on a function: the function's name        | The same           | `spy on`     |
| `timeout` | Seconds the run may take                        | `10`               | the test     |
| `answers` | The answers its questions take, the first first | An empty list      | the test     |
| `happy`   | Whether it came to its end                      | `no`               | each trigger |
| `error`   | Why it isn't happy                              | `nothing`          | each trigger |
| `gave`    | A spy on a function: what `give back` gave      | `nothing`          | each trigger |
| `asked`   | The questions it asked, as words, in order      | An empty list      | each trigger |
| `tests`   | A record for each `test if` it came to          | An empty list      | each trigger |

A spy has `rule` or `learned`, never both, and only a spy on a function has
`gave`.

- **A question takes the first of `answers`,** and that answer leaves the
  list. What is left after the run is still in `@spy.answers`, so a test can
  check that all were used. A later trigger uses the list as it stands.
- **Whose questions:** those of the rule or function that is spied on, of
  the functions it uses, and, where rules run one at a time, of a
  `when "alarm"` that runs while it is paused for it. As built, that is so
  with `and go` too: one at a time, the rule that sent a trigger is paused
  for the trigger's rule either way. Side by side, a rule it sets off is
  another run, and its questions are the game's.
- **An answer is what the player would give,** as words. A number or a yes
  or no counts as its words. The game's word decides whether it will do, as
  it does for a player's: one of the choices for `the answer to … with`, and
  any words for `the typed answer to`.
- **An `answers` that isn't a list** counts as empty.
- **A question outside a spy is as it was.** In `splat test` it still fails
  the test.
- **Values:** a function gets them as a call does, by place or by name. A
  `when "alarm"` gets them as what the trigger brought.
- **A function that is spied on runs as a rule does:** a run of its own,
  with the same `timeout`, `happy`, `error` and `tests`, and without what the
  rules for testing made `local`.

`error` has four more words:

| `error`              | When                                                           |
| -------------------- | -------------------------------------------------------------- |
| `"No answer"`        | It asked, and `answers` was empty. It is stopped               |
| `"Wrong answer"`     | The game wouldn't take the answer. It is stopped               |
| `"No such function"` | The script has no function named by `learned`                  |
| `"Wrong values"`     | Values the function doesn't take, or values for a rule that no |
|                      | trigger starts. Nothing is started                             |

Problems when a script is read: `spy.no-function` and `spy.function-values`
are new. `spy.needs-rule` and `spy.trigger-alone` keep their names and get
new words.

**How a game's word asks.** The question words are each game's own (this
command's and Splat Labs' both have `the answer to` and `the typed answer
to`). So the language gives a word that waits for an answer a way to take a
spy's: given the answer, it does what the player's would do and says whether
it will do, and it gives the question's words for `asked`. A word can also
say that it has nothing to ask this time, like `the answer to` with an empty
list, and then no answer is used. This command's two question words use it. Splat Labs starts no tests, so its words need nothing.

**Not part of it:** `the next answer is "yes"` for a question that a test
asks without a spy. It can be added later without clashing.

## In a game's folder

**Proposed:**

- **A file is tested with its game around it.** `splat test hero.splatscript`
  reads the whole folder, so `{Game}` and the hero's imports are there. Then it
  runs only the hero's tests. This is unlike `splat run`, which runs a file by
  itself.
- **A folder runs every script that has a `when testing`,** in the order of
  their names, each in its own game.
- **A script's own four rules run for its tests,** and no other script's.
  As first proposed, those in `game.splatscript` ran for every script's
  tests too. That is not what the specification says, so it is not built
  (see step 6 of "In what order").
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

All of it (see "Everything is in the language"). This part says what the
language does with each line today, which is what has to change.

These were tried with the command when it carried splat-script 0.8.0.

| Line             | What `splat check` says                                |
| ---------------- | ------------------------------------------------------ |
| `when testing`   | `I don't know "testing".` It is read as a rule.        |
| `after testing`  | `I don't know "testing".` A time is wanted after it.   |
| `after test`     | `I don't know "test".`                                 |
| `before testing` | `This end has no open block.` It isn't read as a rule. |
| `before test`    | The same.                                              |

So, in splat-script:

- **`when testing` becomes one of the language's own words,** with its name in
  quotes. A game may add its own events after `when`, which is how this
  command came to have it. That was the wrong place for it.
- **`before` has to start a rule.** The grammar has `when`, `every` and
  `after`.
- **`after` has to take `test` and `testing`** where it now wants a time, as in
  `after 3 seconds`.

The four lines are written as asked for. Other lines that the language can
read today, like `when testing starts`, were thought of to spare it a change,
and are not wanted.

The lines of a spy were tried the same way, when its word was still `mock`.
With `spy on`, the first line gets the same answer from 0.12.0:

| Line                                   | What `splat check` says                             |
| -------------------------------------- | --------------------------------------------------- |
| `@spy = spy on when I start`           | `To remember something, write "@spy = 3"`, and on   |
| `trigger @spy`                         | `Name the trigger in quotes, like trigger "alarm".` |
| `test if @spy.happy`                   | No problems.                                        |
| `test if the number of @spy.tests > 0` | No problems.                                        |
| `if @spy.tests.1.happy`                | No problems.                                        |

So, in splat-script:

- **`trigger` has to take a variable that holds a spy.** Today it takes only
  a name in quotes, or `my family`.
- **`spy on` and a rule's first line become a value of the language's.** It is
  not made a word of this command's, though a game's word may start with the
  variable it sets, as `@reply = the answer to "Ready?"` does here.
- **Asking the spy needs nothing new,** as it is a record. What the record
  holds is still the language's to say.
- **`local` in a rule is new.** Today it only goes inside a function. In the
  five rules for testing it also has to reach from one rule to the others.

**To find out, in splat-script:**

- ~~Whether `when testing "one"` and `when testing "two"` count as two
  different first lines, or get the "already" warning.~~ Found out in the
  first try: they are two.
- Whether a `test if` line's result can say which line it is. Today it has the
  words, who ran it, pass or fail, and the time. Two tests with the same words
  can't be told apart.
- How to keep the import warning quiet. Tried: a library with a rule gets
  "Only functions come in from "maths". Its rules and settings do nothing
  here." The five rules should be left out of that.
- What `before` at the start of a line breaks. Once it starts a rule, a
  function of one's own can't begin with it, as none can begin with `when` or
  `after`.
- How a tool starts the rules: by their names, as this command starts
  `testing` today, or by something the language's player gives it, so that the
  order is kept in one place.

## How it would be built

- **`shared/cli/cli.go`:** the `test` command, with `--seed`, `--debug` and
  `--disable`. Its help, and the README.
- **A new `shared/test`:** finds the scripts, as `shared/scripts` does for
  `run`, and asks the host to run them. It keeps no clock and reads no keys.
  It writes the list and picks the code to end with.
- **`packages/game-core/src/messages.ts` and `shared/engine/messages.go`:** a request to
  test, which names the script whose tests to run, and an answer with each test
  and its checks. Change both together.
- **`packages/game-core/src/vocabulary.ts`:** nothing. The five rules are the language's, and
  the `testing` word that is there now is taken out.
- **`packages/game-core/src/game.ts`:** a way to begin without the starts, to start one rule
  and go on until nothing is going on, and to listen to `test if` lines. The
  language's player has the listener already (`createScriptTests`). The
  language's `scriptTestLines` lists the lines of a script, for the ones that
  were not checked.
- **The spy:** its lines are read by the language, and its record is the
  language's. What is left for `packages/game-core/src/game.ts` is whatever the language's
  player can't do by itself to start one rule and wait for it. How much that
  is, is to find out.
- **`shared/files`:** nothing new to open. Files a test writes go nowhere.
- **`tests`:** a `test.json` gets a way to say that the folder is run with
  `splat test`, and what each test should come to. Both halves then run them,
  as for the rest.

### In what order

The first two were built before every word had to be in the language. How
they run and show tests stands. Where `when testing` comes from is put right
in steps 3 and 4.

1. `when testing` in one script, with the list and the code. **Built**, with
   the word in the wrong place, and in the README under "Testing". What it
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
3. **The five rules in the language.** In splat-script: `when testing` with
   its name, the four rules around it, `before` as a word that starts a rule,
   and their part of the specification. A library's five rules get no import
   warning. Then a release of the language, the highlighter and the VS Code
   extension. **Built and released on 2026-12-30:** the language is 0.11.0, the Splat Labs vocabulary 0.9.0, the highlighter 0.9.0 and the VS Code extension 0.9.0. What was settled in building it:
   - **The five are words of the language's own:** `testing`,
     `before_testing`, `before_test`, `after_test` and `after_testing`.
     `SCRIPT_TEST_RULES` has their ids, for a tool to go by.
   - **`before` starts a rule, and is a reserved word.** A line that begins
     with it and is neither of the two is an error, and a function's name
     can't begin with it (`learn.name-shape-word`), as with `when` and
     `after`. `after 3 seconds` reads as it did.
   - **A test's name** is 1 to 1000 letters in quotes, taken as written.
   - **The specification says the order,** in chapter 6, "Tests": a tool must
     keep it, and should start `after test` and `after testing` whatever
     happened. When a script is tested, and how the results are shown, is
     left to the tool.
   - **The language starts none of them.** A tool starts each rule by its
     word, as this command starts `testing` today. Nothing was added to the
     language's player for it.
   - **Splat Labs reads them and offers none.** Its vocabulary has to place
     every word of the language's, so the five are placed there for every
     script, and left out of its word lists.
   - **No new problems.** The ones there are say what is wrong: a rule
     written twice, a name without quotes, a word after `before` that isn't
     known.
4. **This command takes that in.** It raises the language's version and takes
   `testing` out of its own words. **Built.** `pnpm check` passes with the
   language at 0.11.0.
   - A script written for 0.6.0 is tested as before.
   - A library with a test no longer gets the import warning, so four of the
     shared tests no longer expect it.
   - **Until step 6, this command reads more than it runs.** The language
     reads the four rules around the tests, so `splat check` finds no problem
     with them, but `splat test` starts none of them. Tried: a script whose
     test needs its `before test` fails. So this command should not be
     released before step 6.
5. **Names for tests.** A script's tests run one after the other and are
   listed by their names. **Built**, and in the README under "More than one
   test". What was settled in building it, after looking again
   at the first try:
   - **A test is the rules for `when testing` with one name,** or those with
     none. A lone script and a thing have one rule for each. A game's, a
     hero's and a level's script run rules side by side, so two rules with
     one name there are one test, and both run.
   - **A test is started by its name as it is written,** which is what the
     specification says a name is. A `@variable` in one isn't filled in.
   - **One game for each script.** Its tests run in it in the order they are
     written, as the specification has it, so what one changes is still
     changed for the next.
   - **A check counts for the test that was going when it ran.** The language
     says who ran a `test if` line and not which line it was, so the lines
     that ran are kept apart test by test, and told apart by their words
     within one. A check under another rule is skipped only when no test of
     the script got to it.
   - **A test that was stopped ends its game:** one that took too long, asked,
     had a rule take over from it, or ended the game. Its rule may still be
     going, so nothing after it could be trusted there. The tests after it
     get a new game, with none of the files the script wrote before.
   - **A thing has its family's tests after its own,** but for those with a
     name one of its own has, as the language joins a family's rules to its
     things'. Before, a thing with any test of its own had none of its
     family's.
6. **The four rules around the tests,** started in the order the
   specification gives. **Built**, and in the README under
   "Before and after a test". This command only starts the rules: it adds no
   word. What was settled in building it:
   - **Each rule is over before the next starts,** as the specification
     says: when nothing is going on any more, or after 10 seconds of its own
     time, as for a test.
   - **Only the rules of the script that is tested start.** The
     specification says the four go around "a script's tests", so the game's
     `before test` does not start for the hero's tests. Starting the game's
     too, as this plan proposed, would be this command adding to the
     language. If it is wanted, the specification says so first. A thing has
     its family's four rules, but for those it has itself, as with any rule.
   - **`before test` and `after test` are part of the test.** Their checks
     count for it, and one that was never come to fails it.
   - **`before testing` and `after testing` are listed only when one
     failed,** and counted apart from the tests: "2 tests: 2 passed, and 1
     rule around them failed".
   - **A rule that didn't get done.** After `before testing`, no test starts,
     and each has failed. After `before test`, its test doesn't start. Either
     way the rules for after start.
   - **The rules for after start whatever happened,** as the specification
     asks. What the script was still doing is stopped first, by the host:
     its rule, those beside it, and what it asked. Only after `exit` nothing
     starts, as the language gives no script a turn then.
   - **A game per run of the order.** A test that was stopped still ends its
     game (step 5), once its `after test` and `after testing` are done there.
     The next game starts with `before testing` again. So "once" is once in
     each game, which is more than once for a script whose test was stopped.
   - **A game that is won or lost under a test** fails it unless it was
     done, as in 0.6.0, and the rules for after still start. So a test whose
     last step wins the game fails. This is as it was, and is open below.
7. **`local` in a rule,** in splat-script first, with how far it reaches in the
   five rules. Then this command takes it in. **The language's half is
   released, in 0.12.0**: the reader, the checks, the player, the
   specification (chapters 2, 3, 6 and 11), and tests. The vocabulary and
   the highlighter were released again at 0.10.0, only to take the language
   at 0.12. **This command's half is built, and committed:** the language
   at 0.12.0, the README, a shared test, and the test from the
   specification's new example. What was settled in building it:
   - **In a rule, `local` works as in a function.** The variable is the
     rule's from that line until the rule ends, each start makes a new one,
     and a function the rule calls doesn't see it.
   - **In the five rules it is kept in the script's state,** apart from the
     script's own and the shared variables. Only the lines of the five rules
     read and set it. A function one of them calls doesn't, like any
     function with any local, and nor does a rule a test sets off.
   - **It is there from the line that makes it,** as in a function, and not
     from the start of testing. A `local` line for one that is there already
     only sets it, so `before test` can set it afresh for each test.
   - **A tool starts with none of them,** the specification says. This
     command does, as each of its games starts afresh. So what the tests
     made local is gone too after a test that was stopped (step 5).
   - **The error keeps its code,** `local.outside-function`, for a `local`
     outside any rule or function. Its message now names both.
   - **Nothing changes in the vocabulary, the highlighter or VS Code:**
     `local` was colored wherever it is written.
   - **This command needed no change to run it,** only the new version of
     the language.
8. **A spy on a rule,** in splat-script first: `spy on`, `trigger @spy` and the
   record. Then this command takes it in. **The language's half is built
   and released, in 0.14.0:** the reader, the checks, the player, the specification
   (a part "Spies" in chapter 6, and chapters 2, 3, 7, 9, 11 and 12), tests,
   the word's place in the Splat Labs vocabulary, and its colors in the
   highlighter and VS Code. That repo's `pnpm check` passes. What was
   settled in building it, all of it in the specification:
   - **The spy's line is a step that sets a variable,** with the word
     `set_spy`. So `local` goes in front of it with nothing new, and it is
     read as a record by the checks.
   - **The rule is read as a first line is,** so it names the rule that the
     same line would start, however it is spaced. It is one the script has,
     its own or its family's, and not one of the five.
   - **Both lines go only in the five rules' own lines,** as proposed, and
     not in a function. Outside them `trigger @spy` is what it was: a trigger
     with no name.
   - **`trigger @spy` takes nothing after it:** no `and go`, and no values.
   - **The record also holds `rule`,** the rule's first line. `trigger`
     finds the rule by it.
   - **Each test's record has `happy`, `words` and `line`,** as proposed.
   - **Without a `timeout` it is 10 seconds, of the game's time,** as
     proposed. A rule may take all of its time, and is stopped in the first
     tick after it.
   - **`error` holds `"Timed out"`, `"Stopped"` or `"No such rule"`,** and
     nothing when the rule is happy.
   - **A spy that is triggered twice knows the last run.** Each trigger
     fills `happy`, `error` and `tests` in afresh.
   - **The test is put by while the rule runs,** as for a trigger, where a
     script does one rule at a time. So a rule that starts meanwhile takes
     over from both. Side by side, the rule runs beside the test.
   - **Nothing comes with a rule that is spied on.** In a `when "alarm"`, what a
     trigger would have brought is nothing. Values for it could come later,
     after `trigger @spy with`.
   - **The `test if` lines of a rule that is spied on are the game's as ever,** so they
     count for the test with no change here.

   **This command's half is built, and committed.** A test with a spy ran
   and was listed as this plan shows with no change here, only the new
   version of the language. What was settled in building the rest:
   - **The time a test waits for a spy is not the test's.** The 10 seconds
     a test may take don't run while a rule it spies on does. The spy gives
     that rule its time, so one that goes on for good is stopped by the
     spy, with "Timed out", and the test goes on. A test that dawdles after
     its spy is still stopped at its own 10 seconds.
   - **A rule that takes over from a rule a test waits for** fails the
     test with its own reason: "Another rule started while it waited for a
     rule it had started, and took over from both." It is the same for a
     rule the test started with a plain `trigger`, where the list had been
     as silent.
   - **The specification's examples of spies are not among this repo's
     tests.** `pnpm spec:tests` takes the examples that write lines when
     they are played, and these are tests, which nothing starts then.
   - It has the language at 0.14.0, a part in the README, and five shared
     tests: a spy and what it holds, a spy's time, the two ways of being
     taken over from, and a thing in a game with a spy on its family's
     rule.

9. **Mocked answers, and spies on functions** (see "Mocked answers, and
   spies on functions"). In splat-script first, like the rest:
   - the language, with the specification and its tests, released as 0.15.0
     with the vocabulary and the highlighter at 0.13.0 and the VS Code
     extension at 0.12.0;
   - this command on that version: its two question words take a spy's
     answer, with shared tests, the README and the changelog, released as
     0.9.0;
   - splatscript.com: the specification, the manual's pages for `spy on`,
     `trigger` and `when testing`, and one more step in the tutorial;
   - the Testing page in Splat Labs' guide, with the versions raised there.

   Mocks for files and the clock are not in it.

Every step that has new words is done in the language first, with the
specification, and released. This command only ever takes in a version of the
language that is on npm. The manual and a tutorial come after each step that
people can use.

## Outside this repo

The command is the smaller part of it. The words are the language's, and
people have to be told.

### The specification

In [splatscript-language](https://github.com/splatlabsgames/splatscript-language), where the
language is. Each change comes with its examples, which that package's tests
read, and with its problems and their words.

| Chapter       | What changes                                                   |
| ------------- | -------------------------------------------------------------- |
| 2, Shape      | `before` starts a rule, and `after` may have no time           |
| 3, Values     | `local` in a rule, and how far it reaches in testing           |
| 4, Functions  | A library may have the five rules, with no warning             |
| 6, Steps      | The words `testing` and the four around it, with a test's name |
| 7, Triggers   | `trigger` with a spy in a variable                             |
| 9, Running    | The five rules, their order, who starts them, a spy's record   |
| 11, Problems  | The new problems, and `local`'s old one                        |
| 12, Reference | The grammar, with all of the above                             |

Then a new version of the package, the highlighter and the VS Code extension,
so the new words get their colors.

### This command

A new version of the language is taken in as CONTRIBUTING says: raise the
version in `package.json`, run `pnpm spec:tests`, then
`pnpm check`. The README gets `splat test` and the words for testing, and the
CHANGELOG says what is new.

### splatscript.com

In [splatscript.com](https://splatscript.com)'s own repo:

- **The specification** is copied there by `pnpm spec`, once the new version is
  out.
- **The manual** has a page for each word. **Written, and live since
  2026-12-31:** new pages for `spy on`, `when testing`, `before test`,
  `after test`, `before testing` and `after testing`, and the new parts in
  `test`, `local` and `trigger`. The page for `local` still said it was an
  error outside a function, which 0.12.0 had changed. `pnpm manual:check`
  could only play an example, so it got one more form, "Tested, it says:",
  which runs an example's tests with `splat test`.

### Tutorials

On splatscript.com, each a file in `_tutorials` with `runs_in: terminal`. Each
needs a poster picture, 1200 by 675, which is also what shows when it is
shared, and a picture of its tests running in a terminal
(`assets/tutorials/<slug>-run.webp`).

**Written, and live since 2026-12-31:** one tutorial, at Sean's word, and
not the three below: "Put it to the test", the 17th, at
`/tutorial/put-it-to-the-test/`. It has what the three would have had, but
for `local`. The site took in the language 0.14.0 with its specification,
the highlighter 0.12.0 and this command 0.8.0 with it.

**Proposed before that:** three, in this order.

1. **Test a function.** `when testing`, `test if`, and `splat test`. What
   passed, failed and not checked look like.
2. **Get ready, clean up.** The four rules around a test, and `local`, so a
   test changes nothing it shouldn't.
3. **Test a rule.** A spy: `trigger @spy`, `@spy.happy`, `@spy.tests`, and a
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
  `pnpm --filter blog update --latest @splatscript/highlight`.
- **The picture** is made with the built-in imagegen tool through `codex exec`,
  as the other posts' pictures were. It is 16:9, saved as
  `assets/posts/sources/<slug>-art.png`, and resized to
  `assets/posts/<slug>.webp` at 1600 by 900.
- **The prompt is kept** beside it, in `assets/posts/sources/<slug>-prompt.md`,
  with the pictures it was given to go by. Cooper is drawn from the brand's
  own pictures of him, so he looks as he does everywhere else.

**Proposed:** the post shows one script from start to finish: a function with a
test, then `before test` and `after test`, then a spy on a rule. It links to
the tutorials for the rest. It comes out with the release that has spies, so
nothing in it is still to come.

**Written, and live since 2026-12-31:** "New in Splat Script: Scripts That
Test Themselves", `_posts/2026-12-31-scripts-that-test-themselves.md`, with
its picture, the picture's source and its prompt. It follows one script
about a hero's hearts, and links to the tutorial.

**Found out:** the blog goes live when chickensplat's `main` is pushed. The
post was there about two minutes after the push. Nothing in the repo says
so.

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
  spies and their record, and `splat test`.
- **"Every word"** gets the new words too. **Found out:** its tables are made
  from the Splat Labs vocabulary's word list, and the vocabulary keeps the
  five rules and the spy out of that list on purpose, as no game starts them.
  That list is also what the builder's script window offers. So the page got
  a short table of its own under the made ones, "Words only for testing",
  written by hand, and the vocabulary is as it was.

**Proposed:**

- **It joins the nav's Rules group,** as "Testing". A page has to be in a
  group, with a `nav` name, to show in the guide's nav row.
- **Scripts that only `splat test` can run are shown to read,** in
  `splatscript read` fences. A plain fence there is a live code box, which
  would have nothing to start them.

The page is docs only. Nothing in this plan changes what Splat Labs does. The
five rules are the language's, so it reads them once it has the new version,
but it starts none of them: `splat test` does, and the page says so where it
matters.

### Publishing

**Decided:** carrying out this plan includes publishing it. Sean asked for
this on 2026-12-30: Claude, doing the work of the plan, also pushes the changes
to GitHub and puts the new versions on npm. It isn't left for someone to do by
hand afterwards.

In this order, as each later one needs the one before:

1. **The language.** It is changed in
   [splatscript-language](https://github.com/splatlabsgames/splatscript-language), with the
   specification, and pushed, with notes under `## Unreleased`. Then its
   **Publish to npm** workflow is run for the language and for the
   highlighter, and **Publish the VS Code extension** for the extension. Its
   CONTRIBUTING has the list to go through first, under "When the language
   changes".

   Until 2026-12-30 the language was changed in the private Splat Labs repo
   (chickensplat) first, and copied over. Seen that evening: chickensplat has
   no copy of the package any more, and takes the language from npm (its
   commit "Use Splat Script and its vocabulary from npm"). So a change starts
   in splat-script, and Splat Labs gets it by raising the version.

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
  language, so they are a `minor` too. `before` as a word that starts a rule
  may break a script that has a function beginning with it.

## Still open

- **A rule that takes over from a test.** As built, the test fails. The other
  way is that nothing takes over from a testing rule, which would make a script
  behave differently under test than when it runs.
- **What is counted.** A test as a `when testing` rule, as built, or as a
  `test if` line, as in Splat Labs. The list counts the rules, and shows the
  lines of one that failed.
- **One game for each script, or for each test.** As built, one for each
  script, so a test starts with what the tests before it left. A game for
  each test would start each one clean, and `before test` is the language's
  way to do that.
- **A test that was stopped.** As built, the tests after it get a new game,
  with none of the files the script wrote before.
- **A thing's tests and its family's.** As built, a thing has both, but for a
  family's test with a name one of its own has. In 0.6.0 a thing with any
  test of its own had none of its family's.
- **Whose `before test` runs** in a game. As built, only the tested script's
  own. Rules in `game.splatscript` that go around every script's tests would
  be a change to the specification first.
- **`before testing` more than once.** As built, it starts again in each new
  game a script's tests need. The other way is to go on in one game after a
  stopped test, now that the host can stop what it was doing, and to begin a
  new one only when the game is over.
- **A test that wins the game as its last step.** As built since 0.6.0, it
  has failed: "The game was over before it was done." It could count as
  done.
- **What else a spy's record holds,** later. As built: `rule` or `learned`,
  `timeout`, `answers`, `happy`, `error`, `gave`, `asked` and `tests`.
- **Mocks for a file and for the clock.** Not designed, and nothing needs
  them yet.
- **A question that a test asks without a spy** still fails the test. A line
  like `the next answer is "yes"` could mock it later.
- **Testing a whole game by playing it,** with answers written down
  beforehand. The `test.json` files do this for the command's own tests. It
  could be opened to everyone later, and nothing here stands in its way.

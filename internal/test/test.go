// Package test is "splat test": it runs the test a script has for itself,
// the rule "when testing", and says how each "test if" line went.
package test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/files"
	"github.com/splatlabsgames/cli/internal/screen"
	"github.com/splatlabsgames/cli/internal/scripts"
)

// Options are what the command line asks for.
type Options struct {
	// Disable are the parts of the language to turn off.
	Disable []string
	// Seed picks the script's chances: the same number, the same test.
	Seed int32
	// Debug shows what the script says and logs, which a test leaves out.
	Debug bool
}

const (
	// ticksAtOnce is how many ticks the engine is asked for at a time. A test
	// keeps no clock: it goes as fast as it can. The engine gives fewer when
	// they take long, so the program can still be stopped.
	ticksAtOnce = 2000
	// interrupted is the code for a program that was stopped with Ctrl+C.
	interrupted = 130
	// under is what goes in front of the lines under a test that failed.
	under = "            "
)

// tester runs one script's test.
type tester struct {
	out    *screen.Screen
	host   *engine.Engine
	script *scripts.Script
	// written are the files the test wrote, by name. They are kept here and
	// not in the game's folder, so a test changes nothing.
	written map[string]string
}

// Path runs the test of the script at a path. It gives the exit code: 0 when
// every test passed or there were none, and 1 when one failed.
func Path(out *screen.Screen, path string, options Options) int {
	if info, err := os.Stat(path); err == nil && info.IsDir() {
		return scripts.Fail(out, files.Mistake("splat test can test one script so far, and not a folder. Name the script, like: splat test maths.splatscript"))
	}
	script, err := scripts.Open(path, options.Disable)
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer script.Close()
	script.Start.Seed = options.Seed
	script.Start.Debug = options.Debug
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer host.Close()
	stop, end := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer end()

	answer, err := script.Send(host.Test)
	if err != nil {
		return scripts.Fail(out, err)
	}
	if answer.Is == engine.Refused {
		script.Show(out, answer.Problems)
		return 1
	}
	t := &tester{out: out, host: host, script: script, written: map[string]string{}}
	tested, err := t.run(stop)
	if err != nil {
		return scripts.Fail(out, err)
	}
	if tested == nil {
		return interrupted
	}
	return report(out, script.Shown(script.Start.Script.Name), *tested)
}

// run goes on with the test until it is over. It gives nil when the program
// was stopped first.
func (t *tester) run(stop context.Context) (*engine.Tested, error) {
	var turn engine.Turn
	for stop.Err() == nil {
		turn.Ticks, turn.Now = ticksAtOnce, time.Now()
		answer, err := t.host.GoOn(turn)
		if err != nil {
			return nil, err
		}
		t.show(answer.Lines)
		turn = engine.Turn{Files: t.files(answer.Files)}
		if answer.Over == nil {
			continue
		}
		if answer.Tested == nil {
			return nil, errors.New("the engine said nothing about the tests")
		}
		return answer.Tested, nil
	}
	return nil, nil
}

// show writes what the script said and logged, which only comes with Debug.
// A test doesn't clear the screen or move about on it.
func (t *tester) show(lines []engine.Line) {
	for _, line := range lines {
		switch line.Kind {
		case "out":
			if line.Parts != nil {
				t.out.SayParts(line.Parts)
			} else {
				t.out.Say(line.Text)
			}
		case "cry":
			t.out.Cry(line.Text, line.Parts)
		case "clear", "cursor":
		default:
			t.out.Note(line.Text)
		}
	}
}

// files finds the files a test asked for, and keeps the ones it wrote. It
// reads what the script came with, and never what a game wrote by being
// played. What it writes it can read again, and then it is gone.
func (t *tester) files(asked []engine.FileAsk) []engine.FileAnswer {
	var answers []engine.FileAnswer
	for _, ask := range asked {
		answer := engine.FileAnswer{Token: ask.Token}
		switch written, has := t.written[ask.Name]; {
		case ask.Text != nil && !files.Writable(ask.Name):
			answer.Problem = "a script can't write it"
		case ask.Text != nil:
			t.written[ask.Name] = *ask.Text
		case has:
			answer.Text = &written
		default:
			text, err := t.script.ReadOwn(ask.Name)
			answer.Text = text
			if err != nil {
				answer.Problem = err.Error()
			}
		}
		answers = append(answers, answer)
	}
	return answers
}

// report writes how the tests of the script in a file went, and gives the
// exit code.
func report(out *screen.Screen, file string, tested engine.Tested) int {
	if len(tested.Tests) == 0 {
		out.Say(fmt.Sprintf("%s has no tests. A test is a rule that begins with: when testing", file))
		return 0
	}
	out.Say(file)
	passed, failed := 0, 0
	for _, test := range tested.Tests {
		if test.Passed {
			passed++
			out.SayParts(marked("  ", "passed", "green", "  "+test.Name))
			continue
		}
		failed++
		out.SayParts(marked("  ", "failed", "red", "  "+test.Name))
		if test.Why != "" {
			out.Say(under + test.Why)
		}
		for _, check := range test.Checks {
			out.SayParts(checked(check))
		}
	}
	for _, skipped := range tested.Skipped {
		out.SayParts(marked("  ", "skipped", "gray", "  "+at(skipped.Text, skipped.Line)))
	}
	out.Say("")
	out.Say(summary(passed, failed))
	if failed > 0 {
		return 1
	}
	return 0
}

// checked is the line for one check of a test that failed. Only one that
// passed goes without its line: nobody has to go and look at it.
func checked(check engine.Check) []engine.Part {
	switch check.Is {
	case engine.Passed:
		return marked(under, "passed", "green", "       "+check.Text)
	case engine.Failed:
		return marked(under, "failed", "red", "       "+at(check.Text, check.Line))
	}
	return marked(under, "not checked", "red", "  "+at(check.Text, check.Line))
}

// at is a check's words with the line it is on, when it has one here.
func at(text string, line int) string {
	if line <= 0 {
		return text
	}
	return fmt.Sprintf("%s (line %d)", text, line)
}

// marked is a line with one word of it in a color, where there are colors.
func marked(before, word, color, after string) []engine.Part {
	return []engine.Part{{Text: before}, {Text: word, Color: color}, {Text: after}}
}

// summary counts the tests: "3 tests: 2 passed, 1 failed".
func summary(passed, failed int) string {
	tests := "tests"
	if passed+failed == 1 {
		tests = "test"
	}
	var parts []string
	if passed > 0 {
		parts = append(parts, fmt.Sprintf("%d passed", passed))
	}
	if failed > 0 {
		parts = append(parts, fmt.Sprintf("%d failed", failed))
	}
	return fmt.Sprintf("%d %s: %s", passed+failed, tests, strings.Join(parts, ", "))
}

// Package test is "splat test": it runs the tests a script has of itself,
// the rules that begin with "when testing", and says how each "test if"
// line went. It tests one script, or every script of a folder.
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

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// Options are what the command line asks for.
type Options struct {
	// Disable are the parts of the language to turn off.
	Disable []string
	// Seed picks the scripts' chances: the same number, the same test.
	Seed int32
	// Debug shows what the scripts say and log, which a test leaves out.
	Debug bool
	// Line is where the only test to run begins, in the one script that is
	// named. 0 runs them all.
	Line int
	// JSON writes it all for another program to read (report.go).
	JSON bool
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
	// what a test is, for someone who has none.
	whatItIs = "A test is a rule that begins with: when testing"
)

// tester runs the tests of all that was named, and counts them.
type tester struct {
	out     *screen.Screen
	host    *engine.Engine
	options Options
	stop    context.Context
	// one says that one script was named, and not a folder.
	one bool
	// passed and failed count the tests so far.
	passed, failed int
	// around counts the rules around the tests that failed: a script's
	// "before testing" and its "after testing".
	around int
	// shown says that a script's tests have been listed already.
	shown bool
	// broken are the scripts and games that have errors, so that they
	// weren't tested.
	broken []string
	// code is what to end with, but for the tests that failed.
	code int
}

// Path runs the test of the script at a path, or of every script in the
// folder there. It gives the exit code: 0 when every test passed or there
// were none, and 1 when one failed or a script has errors.
func Path(out *screen.Screen, path string, options Options) int {
	tested, one, err := files.Tests(path)
	if err != nil {
		return scripts.Fail(out, err)
	}
	if options.Line > 0 && !one {
		return scripts.Fail(out, files.Mistake("--line needs the name of one script."))
	}
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	stop, end := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer end()
	t := &tester{out: out, host: host, options: options, stop: stop, one: one}
	defer func() { t.host.Close() }()
	for _, each := range tested {
		if stop.Err() != nil {
			break
		}
		if err := t.test(each); err != nil {
			t.code = max(t.code, scripts.Fail(out, err))
			// An engine that was stopped halfway may not answer again.
			t.host.Close()
			if t.host, err = engine.New(); err != nil {
				return scripts.Fail(out, err)
			}
		}
	}
	if stop.Err() != nil {
		return interrupted
	}
	return t.end(path)
}

// test runs the tests of a script by itself, or of a game's scripts.
func (t *tester) test(tested files.Tested) error {
	script, err := scripts.Open(tested.Path, t.options.Disable)
	if err != nil {
		return err
	}
	defer script.Close()
	script.Start.Seed = t.options.Seed
	script.Start.Debug = t.options.Debug
	script.Start.Line = t.options.Line
	switch {
	case tested.Only != "":
		script.Start.Only = []string{tested.Only}
	case tested.Under != "":
		for _, each := range script.Start.Folder.Scripts {
			if strings.HasPrefix(each.Name, tested.Under+"/") {
				script.Start.Only = append(script.Start.Only, each.Name)
			}
		}
		if script.Start.Only == nil {
			return nil
		}
	}
	answer, err := script.Send(t.host.Test)
	if err != nil {
		return err
	}
	if answer.Is == engine.Refused {
		// A folder is looked through for tests, and not for mistakes.
		if !t.one && answer.Untested {
			return nil
		}
		if t.options.JSON {
			script.Tell(t.out, answer.Problems)
		} else {
			script.Show(t.out, answer.Problems)
		}
		t.code = max(t.code, 1)
		t.broken = append(t.broken, files.Short(script.ShownPath(strings.TrimSuffix(nameOf(script, tested), "/"))))
		return nil
	}
	// The files a script's tests wrote, by name. They are kept here and not
	// in the game's folder, so a test changes nothing. Each script's tests
	// begin with none, and so does each new game they get.
	written := map[string]string{}
	var turn engine.Turn
	for t.stop.Err() == nil {
		turn.Ticks, turn.Now = ticksAtOnce, time.Now()
		answer, err := t.host.GoOn(turn)
		if err != nil {
			return err
		}
		t.show(answer.Lines)
		turn = engine.Turn{Files: answerFiles(script, written, answer.Files)}
		if answer.Tested != nil {
			t.report(script, *answer.Tested)
		}
		if answer.Tested != nil || answer.Again {
			written = map[string]string{}
		}
		if answer.Over == nil {
			continue
		}
		if answer.Tested == nil {
			return errors.New("the engine said nothing about the tests")
		}
		return nil
	}
	return nil
}

// nameOf is what was tested, from its folder: a game is its whole folder.
func nameOf(script *scripts.Script, tested files.Tested) string {
	switch {
	case tested.Only != "":
		return tested.Only + files.Ending
	case tested.Under != "":
		return tested.Under
	case tested.Game:
		return ""
	}
	return script.Start.Script.Name + files.Ending
}

// show writes what the scripts said and logged, which only comes with Debug.
// A test doesn't clear the screen or move about on it.
func (t *tester) show(lines []engine.Line) {
	for _, line := range lines {
		if t.options.JSON {
			if line.Kind != "clear" && line.Kind != "cursor" {
				scripts.Tell(t.out, jsonLine{Is: "line", Kind: line.Kind, Text: line.Text})
			}
			continue
		}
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

// answerFiles finds the files a test asked for, and keeps the ones it wrote.
// It reads what the script came with, and never what a game wrote by being
// played. What it writes it can read again, and then it is gone.
func answerFiles(script *scripts.Script, written map[string]string, asked []engine.FileAsk) []engine.FileAnswer {
	var answers []engine.FileAnswer
	for _, ask := range asked {
		answer := engine.FileAnswer{Token: ask.Token}
		switch text, has := written[ask.Name]; {
		case ask.Text != nil && !files.Writable(ask.Name):
			answer.Problem = "a script can't write it"
		case ask.Text != nil:
			written[ask.Name] = *ask.Text
		case has:
			answer.Text = &text
		default:
			text, err := script.ReadOwn(ask.Name)
			answer.Text = text
			if err != nil {
				answer.Problem = err.Error()
			}
		}
		answers = append(answers, answer)
	}
	return answers
}

// report writes how the tests of one script went, and counts them. A script
// with none is left out.
func (t *tester) report(script *scripts.Script, tested engine.Tested) {
	if len(tested.Tests) == 0 {
		return
	}
	shown := func(name string) string { return files.Short(script.Shown(name)) }
	if t.options.JSON {
		for _, test := range tested.Tests {
			t.count(test)
		}
		t.tellTested(tested, shown)
		return
	}
	if t.shown {
		t.out.Say("")
	}
	t.shown = true
	t.out.Say(shown(tested.Tests[0].Script))
	for _, test := range tested.Tests {
		t.count(test)
		if test.Passed {
			if test.Around {
				continue
			}
			t.out.SayParts(marked("  ", "passed", "green", "  "+test.Name))
			continue
		}
		t.out.SayParts(marked("  ", "failed", "red", "  "+test.Name))
		if test.Why != "" {
			t.out.Say(under + test.Why)
		}
		for _, check := range test.Checks {
			t.out.SayParts(checked(check, shown))
		}
	}
	for _, skipped := range tested.Skipped {
		t.out.SayParts(marked("  ", "skipped", "gray", "  "+at(skipped.Text, skipped.Line, "")))
	}
}

// count adds a test to the ones so far.
func (t *tester) count(test engine.Test) {
	switch {
	case test.Passed && !test.Around:
		t.passed++
	case !test.Passed && test.Around:
		t.around++
	case !test.Passed:
		t.failed++
	}
}

// end writes how many tests passed and failed, and gives the exit code.
func (t *tester) end(path string) int {
	if t.options.Line > 0 && t.code == 0 && t.passed+t.failed+t.around == 0 {
		return scripts.Fail(t.out, files.Mistake(fmt.Sprintf("No test begins on line %d of %s. %s", t.options.Line, path, whatItIs)))
	}
	switch {
	case t.options.JSON:
		scripts.Tell(t.out, jsonEnd{Is: "end", Passed: t.passed, Failed: t.failed, Around: t.around, NotTested: append([]string{}, t.broken...)})
	case t.passed+t.failed > 0:
		t.out.Say("")
		t.out.Say(summary(t.passed, t.failed, t.around))
	case t.code != 0:
		// What went wrong is said already.
	case t.one:
		t.out.Say(fmt.Sprintf("%s has no tests. %s", path, whatItIs))
	default:
		t.out.Say(fmt.Sprintf("There are no tests in %s. %s", files.ShownFolder(path), whatItIs))
	}
	if !t.options.JSON && !t.one && len(t.broken) > 0 {
		whose := "its"
		if len(t.broken) > 1 {
			whose = "their"
		}
		t.out.Say(fmt.Sprintf("Not tested, for %s errors: %s", whose, strings.Join(t.broken, ", ")))
	}
	if t.failed > 0 || t.around > 0 {
		return max(t.code, 1)
	}
	return t.code
}

// checked is the line for one check of a test that failed. Only one that
// passed goes without its line: nobody has to go and look at it.
func checked(check engine.Check, shown func(string) string) []engine.Part {
	file := ""
	if check.Script != "" {
		file = shown(check.Script)
	}
	switch check.Is {
	case engine.Passed:
		return marked(under, "passed", "green", "       "+check.Text)
	case engine.Failed:
		return marked(under, "failed", "red", "       "+at(check.Text, check.Line, file))
	}
	return marked(under, "not checked", "red", "  "+at(check.Text, check.Line, file))
}

// at is a check's words with the line it is on, when it has one here, and
// the file that is in, when it is another than the test's.
func at(text string, line int, file string) string {
	switch {
	case line <= 0 && file == "":
		return text
	case line <= 0:
		return fmt.Sprintf("%s (in %s)", text, file)
	case file == "":
		return fmt.Sprintf("%s (line %d)", text, line)
	}
	return fmt.Sprintf("%s (line %d of %s)", text, line, file)
}

// marked is a line with one word of it in a color, where there are colors.
func marked(before, word, color, after string) []engine.Part {
	return []engine.Part{{Text: before}, {Text: word, Color: color}, {Text: after}}
}

// summary counts the tests: "3 tests: 2 passed, 1 failed". A script's "before
// testing" and "after testing" are no tests, so one that failed is counted
// after them: "3 tests: 3 passed, and 1 rule around them failed".
func summary(passed, failed, around int) string {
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
	counted := fmt.Sprintf("%d %s: %s", passed+failed, tests, strings.Join(parts, ", "))
	them := "them"
	if passed+failed == 1 {
		them = "it"
	}
	switch around {
	case 0:
		return counted
	case 1:
		return fmt.Sprintf("%s, and 1 rule around %s failed", counted, them)
	default:
		return fmt.Sprintf("%s, and %d rules around %s failed", counted, around, them)
	}
}

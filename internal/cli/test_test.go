package cli

import (
	"os"
	"strings"
	"testing"
)

const doubles = "learn double with @n\n  give back @n * 2\nend\n\n"

// tested is a script with a rule for its start, which a test leaves alone,
// and a test with these steps.
func tested(steps ...string) string {
	return doubles + start(`say "It began"`, `test "under start" if 1 == 1`) + "\nwhen testing\n  " + strings.Join(steps, "\n  ") + "\nend\n"
}

func TestTest(t *testing.T) {
	games(t, map[string]string{
		"good.splatscript":     tested(`say "Testing"`, `test "doubles 20" if (double with 20) == 40`, `test if (double with 0) == 0`),
		"bad.splatscript":      tested(`@x = double with 20`, `test "doubles 20" if @x == 40`, `test if @x == 41`, `if @x == 1`, `  test "never reached" if @x == 2`, `end`),
		"none.splatscript":     start(`say "Hi"`),
		"wrong.splatscript":    "when testing\n  dance\nend\n",
		"asks.splatscript":     "when testing\n  @name = the typed answer to \"Who?\"\n  test \"has a name\" if @name == \"Ada\"\nend\n",
		"forever.splatscript":  "when testing\n  repeat forever\n    wait 1 second\n  end\nend\n",
		"files.splatscript":    "when testing\n  write the json of 5 to \"n.json\"\n  @n = the json of \"n.json\"\n  test \"reads what it wrote\" if @n == 5\n  @t = the text of \"notes.txt\"\n  test \"reads a file\" if @t == \"Hello\"\n  @kept = the json of \"kept.json\"\n  test \"doesn't read what a game kept\" if @kept == nothing\nend\n",
		"notes.txt":            "Hello",
		".save/kept.json":      "7",
		"lib/more.splatscript": start(`say "Hi"`),
	})
	for _, test := range []struct {
		args     string
		code     int
		out, err string // all of it
		has      string // a part of stderr
	}{
		{args: "test good.splatscript", out: "good.splatscript\n  passed  good\n  skipped  under start (line 7)\n\n1 test: 1 passed\n"},
		{args: "test good.splatscript --debug", out: "Testing\ngood.splatscript\n  passed  good\n  skipped  under start (line 7)\n\n1 test: 1 passed\n"},
		{args: "test good.splatscript --seed 7", out: "good.splatscript\n  passed  good\n  skipped  under start (line 7)\n\n1 test: 1 passed\n"},
		{args: "test bad.splatscript", code: 1, out: "bad.splatscript\n  failed  bad\n" +
			"            passed       doubles 20\n" +
			"            failed       @x == 41 (line 13)\n" +
			"            not checked  never reached (line 15)\n" +
			"  skipped  under start (line 7)\n\n1 test: 1 failed\n"},
		{args: "test asks.splatscript", code: 1, out: "asks.splatscript\n  failed  asks\n" +
			"            It asked a question, and nobody answers in a test.\n" +
			"            not checked  has a name (line 3)\n\n1 test: 1 failed\n"},
		{args: "test forever.splatscript", code: 1, out: "forever.splatscript\n  failed  forever\n" +
			"            It was still going after 10 seconds, so it was stopped.\n\n1 test: 1 failed\n"},
		{args: "test none.splatscript", out: "none.splatscript has no tests. A test is a rule that begins with: when testing\n"},
		{args: "test files.splatscript", out: "files.splatscript\n  passed  files\n\n1 test: 1 passed\n"},
		{args: "test wrong.splatscript", code: 1, has: "wrong.splatscript:2:3: error: "},
		{args: "test good.splatscript --disable import", out: "good.splatscript\n  passed  good\n  skipped  under start (line 7)\n\n1 test: 1 passed\n"},

		{args: "test", code: 2, has: "one script so far, and not a folder"},
		{args: "test lib", code: 2, has: "one script so far, and not a folder"},
		{args: "test nothing.splatscript", code: 2, has: "no file called nothing.splatscript"},
		{args: "test good.splatscript bad.splatscript", code: 2, has: "Only one script"},
		{args: "test good.splatscript --new", code: 2, has: "--new is only for run"},
		{args: "test good.splatscript --level a", code: 2, has: "--level is only for run"},
		{args: "test good.splatscript --seed x", code: 2, has: "--seed needs a whole number"},
		{args: "check good.splatscript --debug", code: 2, has: "--debug is only for run and test"},
		{args: "format --seed 1", code: 2, has: "--seed is only for run and test"},
	} {
		t.Run(test.args, func(t *testing.T) {
			code, out, err := splat(strings.Fields(test.args)...)
			if code != test.code {
				t.Errorf("code %d, not %d", code, test.code)
			}
			if out != test.out {
				t.Errorf("stdout %q", out)
			}
			if test.has == "" && err != test.err || !strings.Contains(err, test.has) {
				t.Errorf("stderr %q", err)
			}
		})
	}

	// A test keeps nothing: what it wrote is gone, and what was kept is as it was.
	if _, err := os.Stat(".save/n.json"); err == nil {
		t.Error("a test wrote a file")
	}
	if written(t, ".save/kept.json") != "7" {
		t.Error("a test changed a file that was kept")
	}

	// The scripts still check and run as they did: the test is left alone.
	if code, out, err := splat("check", "good.splatscript"); code != 0 || out != "No problems found.\n" || err != "" {
		t.Errorf("check gave %d, %q, %q", code, out, err)
	}
	if code, out, err := splat("run", "good.splatscript"); code != 0 || out != "It began\n" || err != "" {
		t.Errorf("run gave %d, %q, %q", code, out, err)
	}
}

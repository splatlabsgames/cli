package cli

import (
	"os"
	"path/filepath"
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
		"names.splatscript":    "my @n = 0\n\nwhen testing \"counts up\"\n  @n = @n + 1\n  write the json of @n to \"n.json\"\n  test if @n == 1\nend\n\nwhen testing\n  @was = the json of \"n.json\"\n  test \"goes on from the last\" if @n == 1 and @was == 1\n  wait 20 seconds\nend\n\nwhen testing \"begins again\"\n  @was = the json of \"n.json\"\n  test if @n == 0\n  test \"its files are gone\" if @was == nothing\n  test \"fails\" if @n == 1\nend\n",
		"twice.splatscript":    "when testing \"same\"\n  test \"first\" if 1 == 1\nend\n\nwhen testing \"same\"\n  test \"second\" if 1 == 2\nend\n",
		"around.splatscript":   "my @coins = 0\nmy @tidied = 0\n\nbefore testing\n  @coins = 10\nend\n\nbefore test\n  @coins = @coins + 1\nend\n\nwhen testing \"has what was set up\"\n  test if @coins == 11\nend\n\nwhen testing \"is set up again\"\n  test \"was tidied\" if @tidied == 1\n  test if @coins == 11\nend\n\nafter test\n  @coins = 10\n  @tidied = @tidied + 1\nend\n\nafter testing\n  test \"was tidied after each\" if @tidied == 3\nend\n",
		"unready.splatscript":  "before testing\n  wait 20 seconds\nend\n\nwhen testing \"never starts\"\n  test if 1 == 1\nend\n",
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
		{args: "test names.splatscript", code: 1, out: "names.splatscript\n  passed  counts up\n  failed  names\n" +
			"            It was still going after 10 seconds, so it was stopped.\n" +
			"            passed       goes on from the last\n" +
			"  failed  begins again\n" +
			"            passed       @n == 0\n" +
			"            passed       its files are gone\n" +
			"            failed       fails (line 19)\n\n3 tests: 1 passed, 2 failed\n"},
		{args: "test twice.splatscript", out: "twice.splatscript\n  passed  same\n\n1 test: 1 passed\n"},
		{args: "check twice.splatscript", has: "There's already a"},
		{args: "test around.splatscript", code: 1, out: "around.splatscript\n  passed  has what was set up\n  passed  is set up again\n" +
			"  failed  after testing\n            failed       was tidied after each (line 27)\n" +
			"\n2 tests: 2 passed, and 1 rule around them failed\n"},
		{args: "test unready.splatscript", code: 1, out: "unready.splatscript\n  failed  before testing\n" +
			"            It was still going after 10 seconds, so it was stopped.\n" +
			"  failed  never starts\n" +
			"            It wasn't started: \"before testing\" didn't get done. It was still going after 10 seconds, so it was stopped.\n" +
			"            not checked  1 == 1 (line 6)\n" +
			"\n1 test: 1 failed, and 1 rule around it failed\n"},
		{args: "test none.splatscript", out: "none.splatscript has no tests. A test is a rule that begins with: when testing\n"},
		{args: "test files.splatscript", out: "files.splatscript\n  passed  files\n\n1 test: 1 passed\n"},
		{args: "test wrong.splatscript", code: 1, has: "wrong.splatscript:2:3: error: "},
		{args: "test good.splatscript --disable import", out: "good.splatscript\n  passed  good\n  skipped  under start (line 7)\n\n1 test: 1 passed\n"},

		{args: "test lib", out: "There are no tests in lib. A test is a rule that begins with: when testing\n"},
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

// A game with a test in its game's script, its hero's, a thing's and a
// library's. The rat tells the hero to do something that has a check.
var tests = map[string]string{
	"game.splatscript":                "when the game starts\n  say \"It began\"\n  play the {cellar}\nend\n\nwhen testing\n  test \"is a game\" if 1 == 1\nend\n",
	"hero.splatscript":                "import \"lib/maths\"\n\nlearn to take the sword\n  @sword = yes\n  test \"the sword is taken\" if @sword\nend\n\nwhen testing\n  write the json of 5 to \"n.json\"\n  test \"doubles\" if (double with 4) == 9\nend\n",
	"levels/cellar/level.splatscript": "my name = \"The cellar\"\n",
	"levels/cellar/rat.splatscript":   "when I start\n  say \"Squeak\"\nend\n\nwhen testing\n  {Hero} take the sword\n  @n = the json of \"n.json\"\n  test \"reads nothing another test wrote\" if @n == nothing\nend\n",
	"levels/cellar/cat.splatscript":   "when I start\n  say \"Meow\"\nend\n",
	"lib/maths.splatscript":           "learn to double with @n\n  give back @n * 2\nend\n\nwhen testing\n  test \"doubles 4\" if (double with 4) == 8\nend\n",
}

const (
	gameTest  = "game.splatscript\n  passed  game\n"
	heroTest  = "hero.splatscript\n  failed  hero\n            failed       doubles (line 10)\n  skipped  the sword is taken (line 5)\n"
	mathsTest = "lib/maths.splatscript\n  passed  maths\n"
)

func ratTest(file string) string { return file + "\n  passed  rat\n" }

func TestTestGame(t *testing.T) {
	games(t, tests)
	rat := filepath.Join("levels", "cellar", "rat.splatscript")
	maths := strings.ReplaceAll(mathsTest, "lib/maths", filepath.Join("lib", "maths"))
	for _, test := range []struct {
		args string
		code int
		out  string
	}{
		{args: "test", code: 1, out: gameTest + "\n" + heroTest + "\n" + ratTest(rat) + "\n" + maths + "\n4 tests: 3 passed, 1 failed\n"},
		{args: "test .", code: 1, out: gameTest + "\n" + heroTest + "\n" + ratTest(rat) + "\n" + maths + "\n4 tests: 3 passed, 1 failed\n"},
		{args: "test game.splatscript", out: gameTest + "\n1 test: 1 passed\n"},
		{args: "test hero.splatscript", code: 1, out: heroTest + "\n1 test: 1 failed\n"},
		{args: "test " + rat, out: ratTest(rat) + "\n1 test: 1 passed\n"},
		{args: "test levels", out: ratTest(rat) + "\n1 test: 1 passed\n"},
		{args: "test lib", out: maths + "\n1 test: 1 passed\n"},
		{args: "test " + filepath.Join("levels", "cellar", "cat.splatscript"), out: filepath.Join("levels", "cellar", "cat.splatscript") + " has no tests. A test is a rule that begins with: when testing\n"},
		{args: "test game.splatscript --debug", out: gameTest + "\n1 test: 1 passed\n"},
	} {
		t.Run(test.args, func(t *testing.T) {
			if code, out, err := splat(strings.Fields(test.args)...); code != test.code || out != test.out || err != "" {
				t.Errorf("gave %d, %q, %q", code, out, err)
			}
		})
	}
	if _, err := os.Stat(".save"); err == nil {
		t.Error("a test kept something")
	}

	// From a folder of the game, a script still has its game around it.
	t.Chdir(filepath.Join("levels", "cellar"))
	if code, out, err := splat("test", "rat.splatscript"); code != 0 || out != ratTest("rat.splatscript")+"\n1 test: 1 passed\n" || err != "" {
		t.Errorf("in its folder gave %d, %q, %q", code, out, err)
	}
	if code, out, err := splat("test"); code != 0 || out != ratTest("rat.splatscript")+"\n1 test: 1 passed\n" || err != "" {
		t.Errorf("its folder gave %d, %q, %q", code, out, err)
	}
}

func TestTestFolder(t *testing.T) {
	scripts := map[string]string{
		"a.splatscript":          "when testing\n  test \"a\" if 1 == 1\nend\n",
		"more/b.splatscript":     "when testing\n  test \"b\" if 1 == 2\nend\n",
		"more/plain.splatscript": start(`say "Hi"`),
		// Wrong, but it has no test, so it is nothing to a test.
		"more/wrong.splatscript": start("dance"),
		".hidden/c.splatscript":  "when testing\n  test \"c\" if 1 == 2\nend\n",
		"none/plain.splatscript": start(`say "Hi"`),
		"empty/notes.txt":        "Hello",
	}
	for name, source := range tests {
		scripts["game/"+name] = source
	}
	games(t, scripts)
	b := filepath.Join("more", "b.splatscript")
	inGame := func(text string) string {
		for _, name := range []string{"game.splatscript", "hero.splatscript", "lib/maths.splatscript"} {
			text = strings.ReplaceAll(text, name, filepath.Join("game", filepath.FromSlash(name)))
		}
		return text
	}
	all := "a.splatscript\n  passed  a\n\n" +
		inGame(gameTest) + "\n" + inGame(heroTest) + "\n" + ratTest(filepath.Join("game", "levels", "cellar", "rat.splatscript")) + "\n" + inGame(mathsTest) + "\n" +
		b + "\n  failed  b\n            failed       b (line 2)\n" +
		"\n6 tests: 4 passed, 2 failed\n"
	if code, out, err := splat("test"); code != 1 || out != all || err != "" {
		t.Errorf("gave %d, %q, %q", code, out, err)
	}
	if code, out, err := splat("test", "none"); code != 0 || out != "There are no tests in none. A test is a rule that begins with: when testing\n" || err != "" {
		t.Errorf("none gave %d, %q, %q", code, out, err)
	}
	if code, out, err := splat("test", "empty"); code != 2 || out != "" || !strings.Contains(err, "There are no scripts in empty.") {
		t.Errorf("empty gave %d, %q, %q", code, out, err)
	}

	// A script with a test and an error isn't tested, and that is said.
	if err := os.WriteFile(b, []byte("when testing\n  dance\nend\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	code, out, err := splat("test", "more")
	if code != 1 || out != "Not tested, for its errors: "+b+"\n" || !strings.Contains(err, b+":2:3: error: ") || strings.Contains(err, "wrong.splatscript") {
		t.Errorf("an error gave %d, %q, %q", code, out, err)
	}
}

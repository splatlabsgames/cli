package cli

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

const several = "learn double with @n\n  give back @n * 2\nend\n\nwhen testing \"it's double\"\n  test \"doubles 2\" if (double with 2) == 4\nend\n\nwhen testing\n  say \"Hm\"\n  test \"<wrong>\" if (double with 2) == 5\nend\n\nwhen I start\n  test \"under start\" if 1 == 1\nend\n"

// lines gives each line of what --json wrote as it is, and checks that each
// is one object.
func lines(t *testing.T, out string) []string {
	t.Helper()
	all := strings.Split(strings.TrimSuffix(out, "\n"), "\n")
	for _, line := range all {
		var object map[string]any
		if err := json.Unmarshal([]byte(line), &object); err != nil || object["is"] == nil {
			t.Errorf("not an object with an \"is\": %q", line)
		}
	}
	return all
}

func TestReport(t *testing.T) {
	games(t, map[string]string{
		"several.splatscript": several,
		"wrong.splatscript":   "when testing\n  dance\nend\n",
		"none.splatscript":    start(`say "Hi"`),
	})
	good := `{"name":"it's double","file":"several.splatscript","line":5,"passed":true,"checks":[{"text":"doubles 2","went":"passed","file":"several.splatscript","line":6}]}`
	bad := `{"name":"several","file":"several.splatscript","line":9,"passed":false,"checks":[{"text":"<wrong>","went":"failed","file":"several.splatscript","line":11}]}`
	skipped := `{"text":"under start","went":"skipped","file":"several.splatscript","line":15}`
	list := func(tests, skipped string) string {
		return `{"is":"tested","file":"several.splatscript","tests":[` + tests + `],"skipped":[` + skipped + `]}`
	}
	end := func(counts, broken string) string {
		return `{"is":"end",` + counts + `,"around":0,"notTested":[` + broken + `]}`
	}
	for _, test := range []struct {
		args string
		code int
		out  []string
	}{
		{"test --json several.splatscript", 1, []string{list(good+","+bad, skipped), end(`"passed":1,"failed":1`, "")}},
		{"test --json --line 5 several.splatscript", 0, []string{list(good, ""), end(`"passed":1,"failed":0`, "")}},
		{"test --json --line=9 --debug several.splatscript", 1, []string{`{"is":"line","kind":"out","text":"Hm"}`, list(bad, ""), end(`"passed":0,"failed":1`, "")}},
		{"test --json none.splatscript", 0, []string{end(`"passed":0,"failed":0`, "")}},
	} {
		code, out, err := splat(strings.Fields(test.args)...)
		if got := lines(t, out); code != test.code || err != "" || strings.Join(got, "\n") != strings.Join(test.out, "\n") {
			t.Errorf("%s gave %d, %q and\n%s", test.args, code, err, out)
		}
	}

	code, out, err := splat("test", "--json", "wrong.splatscript")
	told := lines(t, out)
	if code != 1 || err != "" || len(told) != 2 || !strings.HasPrefix(told[0], `{"is":"problem","file":"wrong.splatscript","line":2,"column":3,"endColumn":8,"severity":"error","code":"`) || told[1] != end(`"passed":0,"failed":0`, `"wrong.splatscript"`) {
		t.Errorf("a problem gave %d, %q and %q", code, err, out)
	}

	for args, has := range map[string]string{
		"test --line 6 several.splatscript":   "No test begins on line 6 of several.splatscript.",
		"test --line 5":                       "--line needs the name of one script.",
		"test --line x several.splatscript":   "--line needs the number of a line",
		"test --line 0 several.splatscript":   "--line needs the number of a line",
		"run --line 5 several.splatscript":    "--line is only for test.",
		"format --line 5 several.splatscript": "--line is only for test.",
		"check --json several.splatscript":    "--json is only for run, test and words.",
		"format --json several.splatscript":   "--json is only for run, test and words.",
		"words several.splatscript":           "words needs no name after it.",
		"words --seed 1":                      "--seed is only for run and test.",
	} {
		if code, out, err := splat(strings.Fields(args)...); code != 2 || out != "" || !strings.Contains(err, has) {
			t.Errorf("%s gave %d, %q and %q", args, code, out, err)
		}
	}
}

// A family's test is written in the family's file, and is a test of each of
// the things in it.
func TestReportFamily(t *testing.T) {
	games(t, map[string]string{
		"game.splatscript":                 "when the game starts\n  play the {cave}\nend\n",
		"families/goblins.splatscript":     "learn to grunt\n  say \"Ugh\"\nend\n\nwhen testing \"is a goblin\"\n  test if 1 == 1\nend\n",
		"levels/cave/snag.splatscript":     "my family = {goblins}\n\nwhen testing \"is Snag\"\n  test if 2 == 2\nend\n",
		"levels/cave/grub.splatscript":     "my family = {goblins}\n",
		"levels/cave/stranger.splatscript": "when testing\n  test if 3 == 3\nend\n",
	})
	type told struct {
		Is, File string
		Tests    []struct {
			Name, File string
			Line       int
		}
	}
	family := filepath.Join("families", "goblins.splatscript")
	code, out, err := splat("test", "--json", "--line", "5", family)
	if code != 0 || err != "" {
		t.Fatalf("gave %d and %q", code, err)
	}
	var tested []string
	for _, line := range lines(t, out) {
		var one told
		if json.Unmarshal([]byte(line), &one) != nil || one.Is != "tested" {
			continue
		}
		tested = append(tested, filepath.Base(one.File))
		if len(one.Tests) != 1 || one.Tests[0].File != family || one.Tests[0].Line != 5 || one.Tests[0].Name != "is a goblin" {
			t.Errorf("tested %s", line)
		}
	}
	if strings.Join(tested, " ") != "grub.splatscript snag.splatscript" {
		t.Errorf("tested %q", tested)
	}
}

func TestWords(t *testing.T) {
	code, out, err := splat("words")
	if code != 0 || err != "" || !strings.Contains(out, "terminal clear\n    Take away all that was written") {
		t.Errorf("gave %d, %q and %q", code, out, err)
	}
	code, out, err = splat("words", "--json")
	var vocabulary struct {
		Name  string
		Words []struct{ ID string }
		Hooks any
	}
	if code != 0 || err != "" || json.Unmarshal([]byte(out), &vocabulary) != nil {
		t.Fatalf("gave %d, %q and %q", code, out, err)
	}
	if vocabulary.Name != "terminal" || len(vocabulary.Words) < 20 || vocabulary.Hooks != nil {
		t.Errorf("gave %q with %d words", vocabulary.Name, len(vocabulary.Words))
	}
}

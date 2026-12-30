package cli

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	tidy  = "when I start\n  say \"Hi\"\n  wait 1 second\n\n  say \"Bye\"\nend\n"
	messy = "when I start\n      say   \"Hi\"\n\n wait 1 second\nsay \"Bye\"\n  end\n\n\n"
)

func written(t *testing.T, name string) string {
	t.Helper()
	text, err := os.ReadFile(filepath.FromSlash(name))
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestFormat(t *testing.T) {
	games(t, map[string]string{
		"game.splatscript":           messy,
		"hero.splatscript":           tidy,
		"levels/a/level.splatscript": messy,
		"levels/a/Cat.splatscript":   strings.ReplaceAll(messy, "\n", "\r\n"),
		"lib/wrong.splatscript":      "when I start\n      dance   wildly\n  say \"Hi\nend",
		"lib/empty.splatscript":      "",
		".save/kept.splatscript":     messy,
		".hidden.splatscript":        messy,
		"notes.txt":                  "   not a script",
	})
	old := time.Now().Add(-time.Hour)
	if err := os.Chtimes("hero.splatscript", old, old); err != nil {
		t.Fatal(err)
	}
	cat, level, wrong := filepath.Join("levels", "a", "Cat.splatscript"), filepath.Join("levels", "a", "level.splatscript"), filepath.Join("lib", "wrong.splatscript")

	// It says what it would do, and does nothing.
	code, out, err := splat("format", "--check")
	if want := "game.splatscript isn't formatted.\n" + cat + " isn't formatted.\n" + level + " isn't formatted.\n" + wrong + " isn't formatted.\n" +
		"4 of 6 scripts aren't formatted. Write \"splat format\" to format them.\n"; code != 1 || out != want || err != "" {
		t.Errorf("check gave %d, %q, %q", code, out, err)
	}
	if written(t, "game.splatscript") != messy {
		t.Error("check changed a script")
	}

	// One script, and no other.
	if code, out, err := splat("format", "game.splatscript"); code != 0 || out != "Formatted game.splatscript\n" || err != "" {
		t.Errorf("one gave %d, %q, %q", code, out, err)
	}
	if written(t, "game.splatscript") != tidy || written(t, "levels/a/level.splatscript") != messy {
		t.Error("one script wasn't the only one formatted")
	}
	if code, out, _ := splat("format", "game.splatscript"); code != 0 || out != "The script is formatted already.\n" {
		t.Errorf("one again gave %d, %q", code, out)
	}
	if code, out, _ := splat("format", "--check", wrong); code != 1 || !strings.Contains(out, "The script isn't formatted. Write \"splat format\" to format it.") {
		t.Errorf("checking one gave %d, %q", code, out)
	}

	// All of them, in the folders too.
	code, out, err = splat("format")
	if want := "Formatted " + cat + "\nFormatted " + level + "\nFormatted " + wrong + "\nFormatted 3 of 6 scripts.\n"; code != 0 || out != want || err != "" {
		t.Errorf("all gave %d, %q, %q", code, out, err)
	}
	for name, want := range map[string]string{
		"game.splatscript":           tidy,
		"hero.splatscript":           tidy,
		"levels/a/level.splatscript": tidy,
		// It keeps the line endings it has.
		"levels/a/Cat.splatscript": strings.ReplaceAll(tidy, "\n", "\r\n"),
		// Only its lines move.
		"lib/wrong.splatscript":  "when I start\n  dance wildly\n  say \"Hi\nend\n",
		"lib/empty.splatscript":  "",
		".save/kept.splatscript": messy,
		".hidden.splatscript":    messy,
		"notes.txt":              "   not a script",
	} {
		if got := written(t, name); got != want {
			t.Errorf("%s is %q", name, got)
		}
	}
	// One that is fine isn't written again.
	if info, err := os.Stat("hero.splatscript"); err != nil || info.ModTime().After(old.Add(time.Minute)) {
		t.Errorf("a formatted script was written: %v, %v", info.ModTime(), err)
	}
	if left, _ := filepath.Glob(filepath.Join("*", "*", ".writing-*")); len(left) != 0 {
		t.Errorf("left behind: %v", left)
	}

	for _, test := range []struct {
		args     string
		code     int
		out, has string
	}{
		{args: "format", out: "All 6 scripts are formatted already.\n"},
		{args: "format --check", out: "All 6 scripts are formatted.\n"},
		{args: "format .", out: "All 6 scripts are formatted already.\n"},
		{args: "format levels", out: "All 2 scripts are formatted already.\n"},
		// Named twice, it is one script.
		{args: "format hero.splatscript levels . ./hero.splatscript", out: "All 6 scripts are formatted already.\n"},
		{args: "format nothing.splatscript", code: 2, has: "no file or folder called nothing.splatscript"},
		{args: "format notes.txt", code: 2, has: "has to end with .splatscript"},
		// What starts with a dot is only passed by in a folder.
		{args: "format --check .save", code: 1, out: filepath.Join(".save", "kept.splatscript") + " isn't formatted.\n"},
		{args: "format hero.splatscript --seed 1", code: 2, has: "--seed is only for run"},
		{args: "format --disable exit", code: 2, has: "--disable is only for run, check and test"},
		{args: "run hero.splatscript --check", code: 2, has: "--check is only for format"},
		{args: "check hero.splatscript --check", code: 2, has: "--check is only for format"},
	} {
		t.Run(test.args, func(t *testing.T) {
			code, out, err := splat(strings.Fields(test.args)...)
			if code != test.code || !strings.HasPrefix(out, test.out) || !strings.Contains(err, test.has) || (test.has == "") != (err == "") {
				t.Errorf("gave %d, %q, %q", code, out, err)
			}
		})
	}
}

func TestFormatGoesOn(t *testing.T) {
	games(t, map[string]string{
		"a.splatscript":       messy,
		"b.splatscript":       "a\x00b",
		"c.splatscript":       messy,
		"empty/notes.txt":     "",
		"other/d.splatscript": tidy,
	})
	// One that can't be read doesn't keep the others from being formatted.
	code, out, err := splat("format")
	if code != 1 || out != "Formatted a.splatscript\nFormatted c.splatscript\nFormatted 2 of 4 scripts.\n" || !strings.Contains(err, "b.splatscript can't be read: it isn't plain text") {
		t.Errorf("gave %d, %q, %q", code, out, err)
	}
	if code, out, err := splat("format", "empty", "other"); code != 2 || out != "" || !strings.Contains(err, "There are no scripts in empty.") {
		t.Errorf("an empty folder gave %d, %q, %q", code, out, err)
	}
	if err := os.Symlink("a.splatscript", "link.splatscript"); err != nil {
		t.Skip("no links here:", err)
	}
	if code, _, err := splat("format", "link.splatscript"); code != 1 || !strings.Contains(err, "it is a link") {
		t.Errorf("a link gave %d, %q", code, err)
	}
	// In a folder it is passed by.
	if err := os.Remove("b.splatscript"); err != nil {
		t.Fatal(err)
	}
	if code, out, err := splat("format"); code != 0 || out != "All 3 scripts are formatted already.\n" || err != "" {
		t.Errorf("with a link gave %d, %q, %q", code, out, err)
	}
}

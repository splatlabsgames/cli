package backend

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// checks asks for a check, and gives each problem as "file:line code".
func (d *desk) checks(game string, unsaved map[string]string) (found []string, why string) {
	d.t.Helper()
	var got struct {
		Problems []struct {
			File, Code, Message string
			Line                int
		}
		Error string
	}
	d.do("check.game", object{"game": game, "unsaved": unsaved}, &got)
	for _, each := range got.Problems {
		if each.Message == "" {
			d.t.Errorf("it says nothing of %+v", each)
		}
		found = append(found, fmt.Sprintf("%s:%d %s", each.File, each.Line, each.Code))
	}
	return found, got.Error
}

func (d *desk) finds(game string, unsaved map[string]string, want ...string) {
	d.t.Helper()
	found, why := d.checks(game, unsaved)
	if why != "" || strings.Join(found, "\n") != strings.Join(want, "\n") {
		d.t.Errorf("it finds %q and says %q, not %q", found, why, want)
	}
}

func TestCheck(t *testing.T) {
	d := starts(t)
	const (
		yard  = "levels/yard/level.json"
		wrong = `{"level": 1, "key": {"m": "nobody"}, "ground": ["m."]}`
		right = `{"level": 1, "key": {}, "ground": [".."]}`
	)
	d.game("Hall", map[string]string{
		"game":              "when the game starts\n  play the {yard}\nend\n",
		"window":            "my columns = 2\nmy rows = 1\n",
		"levels/yard/level": "when any {Heroes} enters\n  say \"Hi\"\nend\n",
	})
	at := filepath.Join(d.places.Games, "Hall", filepath.FromSlash(yard))
	if err := os.WriteFile(at, []byte(wrong), 0o644); err != nil {
		t.Fatal(err)
	}

	d.finds("Hall", nil, yard+":0 picture/not-found")
	// What is typed counts, and not what is on the disk.
	d.finds("Hall", map[string]string{yard: right})
	d.finds("Hall", map[string]string{yard: right, "levels/yard/level.splatscript": "when any {Heroes} enters\n  dance\nend\n"},
		"levels/yard/level.splatscript:2 phrase.unknown-word")
	// So does a script that isn't there yet, and no other file does.
	d.finds("Hall", map[string]string{yard: right, "levels/yard/cat.splatscript": "dance\n", "notes.txt": "dance", "levels/nowhere/level.json": "{"},
		"levels/yard/cat.splatscript:1 step.outside-rule")
	if on, err := os.ReadFile(at); err != nil || string(on) != wrong {
		t.Errorf("the file has %q now, %v", on, err)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(at), "cat.splatscript")); err == nil {
		t.Error("the script that wasn't saved is on the disk")
	}

	if found, why := d.checks("Hall", map[string]string{"hero.splatscript": strings.Repeat("-- a\n", 2<<20)}); len(found) > 0 || !strings.Contains(why, "Save your files") {
		t.Errorf("with too much it finds %q and says %q", found, why)
	}
	d.refuses("check.game", object{"game": "Another"}, "No game is open")
	d.refuses("check.game", "Hall", "isn't there")

	// A game that can't be read at all is no call that failed.
	if err := os.WriteFile(filepath.Join(d.places.Games, "Hall", "hero.splatscript"), []byte("\xff"), 0o644); err != nil {
		t.Fatal(err)
	}
	if found, why := d.checks("Hall", nil); len(found) > 0 || !strings.Contains(why, "hero.splatscript can't be used") {
		t.Errorf("a game that can't be read has %q and says %q", found, why)
	}
}

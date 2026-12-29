package files

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// opened is the folder of these files, opened as a game's.
func opened(t *testing.T, all map[string]string) *Folder {
	t.Helper()
	all["game.splatscript"] = "game"
	game, err := OpenGame(folder(t, all).path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(game.Close)
	return game
}

func TestScripts(t *testing.T) {
	game := opened(t, map[string]string{
		"levels/first/level.splatscript":  "level",
		"levels/first/enemy1.splatscript": "\uFEFFone\r\ntwo",
		"levels/first/notes.txt":          "",
		"lib/deep/fish.splatscript":       "fish",
		"pictures/con.png":                "",
		".splat/old.splatscript":          "hidden",
		".save/game.splatscript":          "hidden",
		"levels/.git/level.splatscript":   "hidden",
		"levels/first/.x.splatscript":     "hidden",
	})
	if err := os.Mkdir(filepath.Join(game.path, "levels", "empty"), 0o755); err != nil {
		t.Fatal(err)
	}
	scripts, folders, err := game.Scripts()
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, script := range scripts {
		got[script.Name] = script.Source
	}
	if want := map[string]string{
		"game": "game", "main": "log 1", "lib/deep/fish": "fish",
		"levels/first/level": "level", "levels/first/enemy1": "one\ntwo",
	}; !reflect.DeepEqual(got, want) {
		t.Errorf("got %q, not %q", got, want)
	}
	if want := []string{"levels", "levels/empty", "levels/first", "lib", "lib/deep", "pictures"}; !reflect.DeepEqual(folders, want) {
		t.Errorf("got the folders %q, not %q", folders, want)
	}
}

func TestScriptsThatCantBe(t *testing.T) {
	many := map[string]string{}
	for number := range mostScripts + 1 {
		many[fmt.Sprintf("many/%d.splatscript", number)] = ""
	}
	big := map[string]string{}
	for number := range mostSources>>20 + 1 {
		big[fmt.Sprintf("%d.splatscript", number)] = strings.Repeat("a", mostBytes)
	}
	for name, test := range map[string]struct {
		all  map[string]string
		want string
	}{
		"not text":  {map[string]string{"a.splatscript": "\x00"}, "isn't plain text"},
		"windows":   {map[string]string{"lib/con.splatscript": ""}, "some systems"},
		"level":     {map[string]string{"levels/aux/level.splatscript": ""}, "some systems"},
		"capitals":  {map[string]string{"lib/Fish.splatscript": "", "lib/fish.splatscript": ""}, "only its capitals"},
		"too many":  {many, "too many"},
		"too big":   {big, "too many"},
		"not files": {map[string]string{"a.splatscript/b.txt": ""}, "isn't a file"},
	} {
		t.Run(name, func(t *testing.T) {
			if name == "capitals" && !tellsCapitals(t) {
				t.Skip("they are one file here")
			}
			if _, _, err := opened(t, test.all).Scripts(); err == nil || !strings.Contains(err.Error(), test.want) {
				t.Errorf("got %v, not %q", err, test.want)
			}
		})
	}
}

// tellsCapitals says whether this system has two files for "a" and "A".
func tellsCapitals(t *testing.T) bool {
	at := t.TempDir()
	if err := os.WriteFile(filepath.Join(at, "a"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	_, err := os.Stat(filepath.Join(at, "A"))
	return err != nil
}

func TestScriptLinks(t *testing.T) {
	for from, to := range map[string]string{
		"link.splatscript":              "../outside.splatscript",
		"levels/first/link.splatscript": "level.splatscript",
		"levels/second":                 "first",
	} {
		game := opened(t, map[string]string{"../outside.splatscript": "", "levels/first/level.splatscript": ""})
		link(t, game, to, from)
		if _, _, err := game.Scripts(); err == nil || !strings.Contains(err.Error(), "is a link") {
			t.Errorf("%s gave %v", from, err)
		}
	}
	// Others are nobody's business, and aren't followed.
	game := opened(t, map[string]string{"../elsewhere/a.splatscript": ""})
	link(t, game, "../elsewhere", "pictures")
	link(t, game, ".", "circle")
	if scripts, _, err := game.Scripts(); err != nil || len(scripts) != 2 {
		t.Errorf("got %v, %v", scripts, err)
	}
}

func TestIsGame(t *testing.T) {
	at := t.TempDir()
	if _, err := OpenGame(at); err == nil {
		t.Error("an empty folder is a game")
	}
	if err := os.Mkdir(filepath.Join(at, "levels"), 0o755); err != nil {
		t.Fatal(err)
	}
	if !IsGame(at) || IsGame(filepath.Join(at, "none")) {
		t.Error("only the folder with levels in it is a game")
	}
}

func TestKept(t *testing.T) {
	game := opened(t, map[string]string{})
	none := func() {
		t.Helper()
		if kept, err := game.Kept(); kept != nil || err != nil {
			t.Errorf("got %v, %v", kept, err)
		}
	}
	none()
	if err := game.Forget(); err != nil {
		t.Error(err)
	}
	for _, text := range []string{"one", strings.Repeat("a", mostSaved+1)} {
		if err := game.Keep(text); err != nil {
			t.Fatal(err)
		}
		if kept, err := game.Kept(); err != nil || kept == nil || *kept != text {
			t.Errorf("got another one back, or %v", err)
		}
	}
	// It takes none of the room the game has.
	if err := game.Write("a.json", "1"); err != nil {
		t.Error(err)
	}
	if names, any, err := game.Written(); !reflect.DeepEqual(names, []string{"a.json"}) || !any || err != nil {
		t.Errorf("got %q, %v, %v", names, any, err)
	}
	if err := game.Forget(); err != nil {
		t.Error(err)
	}
	none()
	if exact(game, ".save/a.json") != "1" {
		t.Error("what the game wrote is gone too")
	}
}

func TestBeginAgain(t *testing.T) {
	game := opened(t, map[string]string{".save/town/a.json": "1", ".save/.game": "2", "a.json": "3"})
	// A link in there goes, and not what it leads to.
	link(t, game, "../a.json", ".save/link.json")
	link(t, game, "../..", ".save/out")
	if err := game.BeginAgain(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Lstat(filepath.Join(game.path, Saved)); err == nil {
		t.Error("it is still there")
	}
	if exact(game, "a.json") != "3" || exact(game, "game.splatscript") != "game" {
		t.Error("the game's own files were removed")
	}
	if err := game.BeginAgain(); err != nil {
		t.Error(err)
	}
}

func TestSavedIsALink(t *testing.T) {
	game := opened(t, map[string]string{"../mine/.game": "mine", "../mine/a.json": "mine"})
	link(t, game, "../mine", Saved)
	if err := game.BeginAgain(); err == nil {
		t.Error("it was removed")
	}
	if err := game.Forget(); err == nil {
		t.Error("the game was removed")
	}
	if err := game.Keep("2"); err == nil {
		t.Error("the game was written")
	}
	if kept, err := game.Kept(); kept != nil || err == nil {
		t.Error("the game was read")
	}
	if exact(game, "../mine/.game") != "mine" || exact(game, "../mine/a.json") != "mine" {
		t.Error("files that aren't the game's were changed")
	}
}

func TestOlder(t *testing.T) {
	game := opened(t, map[string]string{"a.json": "1", "b.json": "1", ".save/a.json": "2", ".save/c.json": "2"})
	for hours, want := range map[int]bool{-1: false, 1: true} {
		at := time.Now().Add(time.Duration(hours) * time.Hour)
		if err := os.Chtimes(filepath.Join(game.path, "a.json"), at, at); err != nil {
			t.Fatal(err)
		}
		if game.Older("a.json") != want {
			t.Errorf("%d hours later gave %v", hours, !want)
		}
	}
	if game.Older("b.json") || game.Older("c.json") || game.Older("d.json") {
		t.Error("there is only one of these")
	}
}

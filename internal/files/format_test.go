package files

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

func TestOpenScripts(t *testing.T) {
	game := folder(t, map[string]string{
		"hero.splatscript":             "hero",
		"levels/a/Level.splatscript":   "level",
		"lib/deep/fish.splatscript":    "fish",
		"notes.txt":                    "not a script",
		"levels/a/dialog.json":         "{}",
		".hidden.splatscript":          "hidden",
		".save/game.splatscript":       "hidden",
		"lib/.git/hooks.splatscript":   "hidden",
		"folder.splatscript/in.txt":    "a folder",
		"../outside/other.splatscript": "outside",
	})
	if err := os.Symlink(filepath.Join("..", "outside"), filepath.Join(game.path, "linked")); err != nil {
		t.Log("no links here:", err)
	}
	all, names, err := OpenScripts(game.path)
	if err != nil {
		t.Fatal(err)
	}
	defer all.Close()
	if want := []string{"hero", "levels/a/Level", "lib/deep/fish", "main"}; !slices.Equal(names, want) {
		t.Errorf("found %v", names)
	}
	if got, want := all.Shown("levels/a/Level"), filepath.Join(game.path, "levels", "a", "Level.splatscript"); got != want {
		t.Errorf("shown as %q", got)
	}

	one, names, err := OpenScripts(filepath.Join(game.path, "lib", "deep", "fish.splatscript"))
	if err != nil {
		t.Fatal(err)
	}
	defer one.Close()
	if !slices.Equal(names, []string{"fish"}) || one.Shown("fish") != filepath.Join(game.path, "lib", "deep", "fish.splatscript") {
		t.Errorf("one gave %v, %q", names, one.Shown("fish"))
	}

	for path, want := range map[string]string{
		"nothing":                    "no file or folder",
		"notes.txt":                  "has to end with .splatscript",
		filepath.Join("lib", ".git"): "", // found, as it was named
		filepath.Join("levels", "a", "dialog.json"): "has to end with .splatscript",
	} {
		opened, _, err := OpenScripts(filepath.Join(game.path, path))
		if opened != nil {
			opened.Close()
		}
		if wrong := Mistake(""); want == "" && err != nil || want != "" && (!errors.As(err, &wrong) || !strings.Contains(err.Error(), want)) {
			t.Errorf("%s gave %v", path, err)
		}
	}
	empty := filepath.Join(game.path, "empty")
	if err := os.Mkdir(empty, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, _, err := OpenScripts(empty); err == nil || !strings.Contains(err.Error(), "There are no scripts in") {
		t.Errorf("an empty folder gave %v", err)
	}
}

func TestRewrite(t *testing.T) {
	game := folder(t, map[string]string{
		"plain.splatscript":         "one\n  two\n",
		"levels/a/win.splatscript":  "\uFEFFone\r\n  two\r\n",
		"folder.splatscript/in.txt": "a folder",
		"picture.splatscript":       "\x89PNG\x00\xff",
		"../outside.splatscript":    "outside",
	})
	for name, want := range map[string]struct {
		source  string
		windows bool
	}{
		"plain":        {"one\n  two\n", false},
		"levels/a/win": {"one\n  two\n", true},
	} {
		source, windows, err := game.Source(name)
		if err != nil || source != want.source || windows != want.windows {
			t.Errorf("%s read as %q, %v, %v", name, source, windows, err)
		}
	}
	// Each system says in its own words that a file isn't there.
	for name, want := range map[string]string{"folder": "isn't a file", "picture": "isn't plain text", "nothing": ""} {
		if _, _, err := game.Source(name); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s gave %v, not %q", name, err, want)
		}
	}

	file := filepath.Join(game.path, "plain.splatscript")
	if err := os.Chmod(file, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := game.Rewrite("plain", "one\ntwo\n", false); err != nil {
		t.Fatal(err)
	}
	if err := game.Rewrite("levels/a/win", "one\ntwo\n", true); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"plain.splatscript": "one\ntwo\n", "levels/a/win.splatscript": "one\r\ntwo\r\n"} {
		if got, err := os.ReadFile(filepath.Join(game.path, filepath.FromSlash(name))); err != nil || string(got) != want {
			t.Errorf("%s is %q, %v", name, got, err)
		}
	}
	// It is still only its owner's.
	if info, err := os.Stat(file); err != nil || runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Errorf("it is now for %v, %v", info.Mode().Perm(), err)
	}
	for _, folder := range []string{".", "levels/a"} {
		entries, err := os.ReadDir(filepath.Join(game.path, filepath.FromSlash(folder)))
		if err != nil {
			t.Fatal(err)
		}
		for _, entry := range entries {
			if strings.HasPrefix(entry.Name(), ".writing") {
				t.Errorf("%s was left behind", entry.Name())
			}
		}
	}

	for _, name := range []string{"folder", "nothing", "../outside"} {
		if err := game.Rewrite(name, "new\n", false); err == nil {
			t.Errorf("%s was written", name)
		}
	}
	if got, _ := os.ReadFile(filepath.Join(filepath.Dir(game.path), "outside.splatscript")); string(got) != "outside" {
		t.Errorf("a file outside the folder is now %q", got)
	}
}

func TestFormatLinks(t *testing.T) {
	game := folder(t, map[string]string{"../outside.splatscript": "outside"})
	link := filepath.Join(game.path, "link.splatscript")
	if err := os.Symlink(filepath.Join("..", "outside.splatscript"), link); err != nil {
		t.Skip("no links here:", err)
	}
	// One that is named is refused, and one in a folder is passed by.
	if opened, _, err := OpenScripts(link); err == nil || !strings.Contains(err.Error(), "it is a link") {
		opened.Close()
		t.Errorf("a link gave %v", err)
	}
	all, names, err := OpenScripts(game.path)
	if err != nil {
		t.Fatal(err)
	}
	defer all.Close()
	if !slices.Equal(names, []string{"main"}) {
		t.Errorf("found %v", names)
	}
	if err := all.Rewrite("link", "new\n", false); err == nil {
		t.Error("a link was written")
	}
	if _, _, err := all.Source("link"); err == nil {
		t.Error("a link was read")
	}
	if got, _ := os.ReadFile(filepath.Join(filepath.Dir(game.path), "outside.splatscript")); string(got) != "outside" {
		t.Errorf("what the link leads to is now %q", got)
	}
}

package files

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// folder writes files, by path, and opens the folder's main.splatscript.
func folder(t *testing.T, all map[string]string) *Folder {
	t.Helper()
	at := t.TempDir()
	all["main.splatscript"] = "log 1"
	for name, text := range all {
		file := filepath.Join(at, "game", filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	opened, name, source, err := OpenScript(filepath.Join(at, "game", "main.splatscript"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(opened.Close)
	if name != "main" || source != "log 1" {
		t.Fatalf("got %q, %q", name, source)
	}
	return opened
}

func TestLibrary(t *testing.T) {
	game := folder(t, map[string]string{
		"treasure.splatscript":      "\uFEFFone\r\ntwo\rthree",
		"lib/deep/fish.splatscript": "fish",
		"notes.txt":                 "not a script",
		".hidden.splatscript":       "hidden",
		".save/game.splatscript":    "hidden",
		"../outside.splatscript":    "outside",
	})
	for name, want := range map[string]string{
		"treasure":      "one\ntwo\nthree",
		"lib/deep/fish": "fish",
	} {
		got, err := game.Library(name)
		if err != nil || got == nil || *got != want {
			t.Errorf("%s gave %v, %v", name, got, err)
		}
	}
	for _, name := range []string{
		"", "nothing", "notes", "notes.txt", "treasure.splatscript", "lib", "lib/", "/lib/deep/fish",
		"../outside", "lib/../../outside", "lib/../treasure", "./treasure", "lib//deep/fish",
		`lib\deep\fish`, `..\outside`, ".hidden", ".save/game", "Treasure", "LIB/deep/fish",
		"treasure ", "treasure.", "treasure\x00", "treasure:stream", "C:/treasure", "con", "lib/NUL.x", "COM1",
		strings.Repeat("a", 201),
		filepath.ToSlash(filepath.Join(filepath.Dir(game.path), "outside")),
	} {
		got, err := game.Library(name)
		if err != nil || got != nil {
			t.Errorf("%q should not be found: %v, %v", name, got, err)
		}
	}
}

func TestLinkOutside(t *testing.T) {
	game := folder(t, map[string]string{"../outside.splatscript": "outside"})
	if err := os.Symlink(filepath.Join("..", "outside.splatscript"), filepath.Join(game.path, "link.splatscript")); err != nil {
		t.Skip("no links here:", err)
	}
	if got, err := game.Library("link"); err == nil {
		t.Errorf("a link out of the folder gave %v", got)
	}
}

func TestNotAScript(t *testing.T) {
	game := folder(t, map[string]string{
		"picture.splatscript": "\x89PNG\x00\xff",
		"zero.splatscript":    "a\x00b",
		"huge.splatscript":    strings.Repeat("a", mostBytes+1),
	})
	if err := os.Mkdir(filepath.Join(game.path, "folder.splatscript"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{
		"picture": "isn't plain text", "zero": "isn't plain text", "huge": "too big", "folder": "isn't a file",
	} {
		if _, err := game.Library(name); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s gave %v, not %q", name, err, want)
		}
	}
}

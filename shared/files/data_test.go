package files

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func link(t *testing.T, game *Folder, to, from string) {
	t.Helper()
	if err := os.Symlink(filepath.FromSlash(to), filepath.Join(game.path, filepath.FromSlash(from))); err != nil {
		t.Skip("no links here:", err)
	}
}

// exact is what is in a file on the disk, or "" when there is none.
func exact(game *Folder, name string) string {
	data, _ := os.ReadFile(filepath.Join(game.path, filepath.FromSlash(name)))
	return string(data)
}

func TestRead(t *testing.T) {
	game := folder(t, map[string]string{
		"dialog.json":         "1",
		"town/riddles.txt":    "\uFEFFone\r\ntwo\rthree",
		"both.json":           "the game's",
		".save/both.json":     "saved",
		".save/town/own.json": "own",
	})
	for name, want := range map[string]string{
		"dialog.json": "1", "town/riddles.txt": "one\ntwo\nthree", "both.json": "saved", "town/own.json": "own",
	} {
		got, err := game.Read(name)
		if err != nil || got == nil || *got != want {
			t.Errorf("%s gave %v, %v", name, got, err)
		}
	}
	for _, name := range []string{"none.json", "none.txt", "none/a.json", "town/none.json"} {
		if got, err := game.Read(name); got != nil || err != nil {
			t.Errorf("%s gave %v, %v", name, got, err)
		}
	}
}

// names a script may neither read nor write.
var refused = []string{
	"", ".json", "../outside.json", "town/../../outside.json", "town/../dialog.json", "./dialog.json",
	"/etc/a.json", "town//a.json", `..\outside.json`, `town\a.json`, "C:/a.json", "a.json:stream", "a.json\x00",
	".splat/config.json", ".save/a.json", ".git/a.json", "town/.hidden.json", ".hidden.json",
	"main.splatscript", "picture.png", "dialog", "dialog.JSON", "a.json.", "con.json", "town/NUL.json",
	strings.Repeat("a", 200) + ".json",
}

func TestRefusedNames(t *testing.T) {
	game := folder(t, map[string]string{
		"dialog.json": "1", "picture.png": "1", "town/.hidden.json": "1", ".hidden.json": "1",
		".splat/config.json": "1", ".git/a.json": "1", "../outside.json": "1",
	})
	for _, name := range append(refused, filepath.ToSlash(filepath.Join(filepath.Dir(game.path), "outside.json"))) {
		if got, err := game.Read(name); got != nil || err == nil {
			t.Errorf("reading %q gave %v, %v", name, got, err)
		}
		if err := game.Write(name, "2"); err == nil {
			t.Errorf("%q was written", name)
		}
	}
	if err := game.Write("notes.txt", "2"); err == nil {
		t.Error("a text file was written")
	}
	if _, err := os.Stat(filepath.Join(game.path, Saved)); err == nil {
		t.Error("a refused write made the folder")
	}
}

func TestWrite(t *testing.T) {
	game := folder(t, map[string]string{"dialog.json": "the game's"})
	for _, text := range []string{"one", "two"} {
		for _, name := range []string{"dialog.json", "town/deep/a.json"} {
			if err := game.Write(name, text); err != nil {
				t.Fatal(err)
			}
			if got, err := game.Read(name); err != nil || got == nil || *got != text {
				t.Errorf("%s gave %v, %v", name, got, err)
			}
			if got := exact(game, Saved+"/"+name); got != text {
				t.Errorf("%s has %q", name, got)
			}
		}
	}
	if got := exact(game, "dialog.json"); got != "the game's" {
		t.Errorf("the game's own file was changed to %q", got)
	}
	entries, err := os.ReadDir(filepath.Join(game.path, Saved))
	if err != nil || len(entries) != 2 {
		t.Errorf("there is more left than was written: %v, %v", entries, err)
	}
}

func TestLinks(t *testing.T) {
	for _, test := range []struct{ to, from, name string }{
		{"../outside.json", "link.json", "link.json"},
		{".splat/config.json", "link.json", "link.json"},
		{"..", "out", "out/outside.json"},
		{".splat", "in", "in/config.json"},
		{"../../outside.json", ".save/link.json", "link.json"},
		{"../.splat", ".save/in", "in/config.json"},
		{".splat", ".save", "config.json"},
		{"..", ".save", "outside.json"},
	} {
		t.Run(test.from+" to "+test.to, func(t *testing.T) {
			all := map[string]string{"../outside.json": "outside", ".splat/config.json": "config"}
			if test.from != Saved {
				all[".save/a.json"] = "1"
			}
			game := folder(t, all)
			link(t, game, test.to, test.from)
			if got, err := game.Read(test.name); got != nil || err == nil {
				t.Errorf("reading gave %v, %v", got, err)
			}
			if err := game.Write(test.name, "2"); err == nil && !strings.HasPrefix(test.from, Saved) {
				// It has a file of its own, and the link is left alone.
				if exact(game, Saved+"/"+test.name) != "2" {
					t.Error("it was written somewhere else")
				}
			} else if err == nil {
				t.Error("it was written through a link")
			}
			if exact(game, "../outside.json") != "outside" || exact(game, ".splat/config.json") != "config" {
				t.Error("a file that isn't the game's was changed")
			}
		})
	}
}

func TestCapitals(t *testing.T) {
	game := folder(t, map[string]string{"Dialog.json": "1", ".save/Town/a.json": "1"})
	for _, name := range []string{"dialog.json", "town/a.json"} {
		if got, err := game.Read(name); got != nil || err == nil || !strings.Contains(err.Error(), "capitals") {
			t.Errorf("%s gave %v, %v", name, got, err)
		}
	}
	if err := game.Write("town/b.json", "1"); err == nil {
		t.Error("two folders were made that some systems take for one")
	}
}

func TestMostSaved(t *testing.T) {
	game := folder(t, map[string]string{"a.json": "1"})
	big := strings.Repeat("a", 4<<20)
	for _, name := range []string{"a.json", "b.json"} {
		if err := game.Write(name, big); err != nil {
			t.Fatal(err)
		}
	}
	if err := game.Write("c.json", big); err == nil || !strings.Contains(err.Error(), "10 MB") {
		t.Errorf("past the limit gave %v", err)
	}
	// The one it takes the place of doesn't count.
	if err := game.Write("a.json", big); err != nil {
		t.Error(err)
	}
	if err := game.Write("b.json", strings.Repeat("b", 7<<20)); err == nil {
		t.Error("a file past the limit was written")
	}
	if got := exact(game, ".save/b.json"); got != big {
		t.Error("the old file wasn't kept")
	}
	// Files with nothing in them count too.
	past := false
	for number := 0; number < 600 && !past; number++ {
		past = game.Write(fmt.Sprintf("many/%d.json", number), "") != nil
	}
	if !past {
		t.Error("there is no end to small files")
	}
}

func TestNotData(t *testing.T) {
	game := folder(t, map[string]string{
		"picture.json": "\x89PNG\x00\xff", "huge.txt": strings.Repeat("a", mostData+1),
	})
	if err := os.Mkdir(filepath.Join(game.path, "folder.json"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{
		"picture.json": "isn't plain text", "huge.txt": "too big", "folder.json": "isn't a file",
	} {
		if _, err := game.Read(name); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s gave %v, not %q", name, err, want)
		}
	}
}

func TestSavedIsAFile(t *testing.T) {
	game := folder(t, map[string]string{Saved: "mine"})
	if err := game.Write("a.json", "1"); err == nil || exact(game, Saved) != "mine" {
		t.Errorf("gave %v, and it has %q", err, exact(game, Saved))
	}
}

func TestStoppedHalfway(t *testing.T) {
	// What a program that was stopped leaves is in nobody's way.
	game := folder(t, map[string]string{
		".save/a.json": "old",
		fmt.Sprintf(".save/.writing-%d", os.Getpid()): "ha",
	})
	if got, err := game.Read("a.json"); err != nil || *got != "old" {
		t.Errorf("gave %v, %v", got, err)
	}
	if err := game.Write("a.json", "new"); err != nil || exact(game, ".save/a.json") != "new" {
		t.Errorf("gave %v", err)
	}
}

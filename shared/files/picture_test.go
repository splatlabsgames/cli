package files

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPicture(t *testing.T) {
	file := string(png) + "the rest of a picture"
	game := folder(t, map[string]string{
		"icons/game.png": file,
		"words.png":      "not a picture",
		"big.png":        string(png) + strings.Repeat("a", mostPicture),
		".save/kept.png": file,
		"town/a.json":    "1",
	})
	if got, err := game.Picture("icons/game.png"); err != nil || string(got) != file {
		t.Errorf("the picture gave %d bytes, %v", len(got), err)
	}
	for name, why := range map[string]string{
		"icons/none.png":     "no such file",
		"icons/Game.png":     "no such file",
		"Icons/game.png":     "no such file",
		"words.png":          "isn't a PNG",
		"big.png":            "too big",
		"icons":              "can't have it",
		"town/a.json":        "can't have it",
		"icons/game.PNG":     "can't have it",
		"../outside.png":     "can't have it",
		"/etc/a.png":         "can't have it",
		".save/kept.png":     "can't have it",
		`icons\game.png`:     "can't have it",
		"icons/../words.png": "can't have it",
	} {
		if got, err := game.Picture(name); got != nil || err == nil || !strings.Contains(err.Error(), why) {
			t.Errorf("%s gave %d bytes, %v", name, len(got), err)
		}
	}
}

// A picture that is a link to a file outside the game's folder isn't read.
func TestPictureLinks(t *testing.T) {
	outside := filepath.Join(t.TempDir(), "secret.png")
	if err := os.WriteFile(outside, append(png, "secret"...), 0o600); err != nil {
		t.Fatal(err)
	}
	game := folder(t, map[string]string{"a.json": "1"})
	if err := os.Symlink(outside, filepath.Join(game.path, "icon.png")); err != nil {
		t.Skip("no links here:", err)
	}
	if got, err := game.Picture("icon.png"); got != nil || err == nil {
		t.Errorf("a link out of the folder gave %d bytes, %v", len(got), err)
	}
}

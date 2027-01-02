package files

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	somePNG  = "\x89PNG\r\n\x1a\n and the rest"
	someJPEG = "\xff\xd8\xff\xe0 and the rest"
	someWebP = "RIFF\x10\x00\x00\x00WEBPVP8 "
)

func TestReadImport(t *testing.T) {
	for name, want := range map[string]string{
		"Tree.png":                       "tree.png",
		"My Cat (2).JPEG":                "my-cat-2.jpg",
		"photo.webp":                     "photo.webp",
		"lying.png":                      "lying.jpg",
		"no ending":                      "no-ending.png",
		"../../up.png":                   "up.png",
		".hidden.png":                    "hidden.png",
		"con.png":                        "x-con.png",
		"???.png":                        "picture.png",
		strings.Repeat("a", 90) + ".png": strings.Repeat("a", 40) + ".png",
	} {
		data := somePNG
		switch {
		case strings.HasSuffix(want, ".jpg"):
			data = someJPEG
		case strings.HasSuffix(want, ".webp"):
			data = someWebP
		}
		got, err := ReadImport(name, []byte(data))
		if err != nil || got.Image == nil || got.Addon != nil || got.Image.Name() != want {
			t.Errorf("%q gave %+v, %v", name, got, err)
		}
	}
	for name, test := range map[string]struct{ data, has string }{
		"drawn.svg":  {"<svg onload=alert(1)/>", "isn't an addon or a picture"},
		"moving.gif": {"GIF89a and the rest", "isn't an addon or a picture"},
		"words.png":  {"just words", "isn't an addon or a picture"},
		"empty.png":  {"", "isn't an addon or a picture"},
		"big.png":    {somePNG + strings.Repeat("a", mostImage), "too big"},
		"huge.png":   {somePNG + strings.Repeat("a", mostZip), "too big"},
		"zip.png":    {"PK\x03\x04 and the rest", AddonEnding},
		"bad.addon":  {"not a zip", "can't be opened"},
	} {
		got, err := ReadImport(name, []byte(test.data))
		if err == nil || !strings.Contains(err.Error(), test.has) {
			t.Errorf("%q gave %+v, %v", name, got, err)
		}
	}
	if _, err := OpenImport(filepath.Join(t.TempDir(), "none.png")); err == nil || !strings.Contains(err.Error(), "no file called") {
		t.Errorf("a file that isn't there gave %v", err)
	}
	file := filepath.Join(t.TempDir(), "Tree.png")
	os.WriteFile(file, []byte(somePNG), 0o644)
	if got, err := OpenImport(file); err != nil || got.Image.Name() != "tree.png" {
		t.Errorf("a file gave %+v, %v", got, err)
	}
}

func TestPutImage(t *testing.T) {
	games, game := editing(t, map[string]string{"game.splatscript": ""})
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	image := func(name, data string) *Image {
		t.Helper()
		got, err := ReadImport(name, []byte(data))
		if err != nil {
			t.Fatal(err)
		}
		return got.Image
	}
	read := func(name string) string {
		data, _ := os.ReadFile(filepath.Join(game.Path(), filepath.FromSlash(name)))
		return string(data)
	}
	at, err := game.PutImage(image("Tree.png", somePNG), nil, Refuse, now)
	if err != nil || at != "images/tree.png" || read(at) != somePNG {
		t.Fatalf("it is at %q: %v", at, err)
	}
	// The game has one of that name, whatever its capitals and what is in it.
	other := somePNG + "!"
	var taken Taken
	if _, err := game.PutImage(image("TREE.png", other), nil, Refuse, now); !errors.As(err, &taken) || taken.Name != "tree.png" || taken.Free != "tree-2.png" {
		t.Fatalf("the second one gave %v", err)
	}
	if read("images/tree.png") != somePNG {
		t.Error("one that was refused changed the file")
	}
	if at, err := game.PutImage(image("tree.png", other), nil, Both, now); err != nil || at != "images/tree-2.png" || read(at) != other {
		t.Errorf("both gave %q: %v", at, err)
	}
	if _, err := game.PutImage(image("tree.png", other), nil, Refuse, now); !errors.As(err, &taken) || taken.Free != "tree-3.png" {
		t.Errorf("the third one gave %v", err)
	}
	if at, err := game.PutImage(image("tree.png", other), nil, Replace, now); err != nil || at != "images/tree.png" || read(at) != other {
		t.Errorf("replace gave %q: %v", at, err)
	}
	if old, _ := filepath.Glob(filepath.Join(games.Path(), trash, "*", "images", "tree.png")); len(old) != 1 {
		t.Errorf("the trash has %v", old)
	}
	// One of another kind is another file.
	if at, err := game.PutImage(image("tree.jpg", someJPEG), nil, Refuse, now); err != nil || at != "images/tree.jpg" {
		t.Errorf("a JPEG gave %q: %v", at, err)
	}
	if left, _ := filepath.Glob(filepath.Join(game.Path(), images, ".*")); len(left) != 0 {
		t.Errorf("it left %v", left)
	}
	if entries, _, _ := game.List(); len(entries) != 5 {
		t.Errorf("the game lists %+v", entries)
	}
}

func TestPutImageInTheWay(t *testing.T) {
	_, game := editing(t, map[string]string{"game.splatscript": "", "images": "not a folder"})
	got, err := ReadImport("tree.png", []byte(somePNG))
	if err != nil {
		t.Fatal(err)
	}
	if at, err := game.PutImage(got.Image, nil, Refuse, time.Now()); err == nil {
		t.Errorf("a file called images was written in: %q", at)
	}
	// (Last: a computer that makes no links skips the rest.)
	_, game = editing(t, map[string]string{"game.splatscript": ""})
	outside := t.TempDir()
	linkTo(t, outside, filepath.Join(game.Path(), images))
	if at, err := game.PutImage(got.Image, nil, Refuse, time.Now()); err == nil {
		t.Errorf("a link was written through: %q", at)
	}
	if left, _ := os.ReadDir(outside); len(left) != 0 {
		t.Errorf("outside the game there is %v", left)
	}
}

package files

import (
	"archive/zip"
	"bytes"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
)

const someWAV = "RIFF\x10\x00\x00\x00WAVEfmt "

// listedIn is what a game's file lists, in its order, and what is in each
// file of it.
func listedIn(t *testing.T, data []byte) (names []string, all map[string]string, stored map[string]bool) {
	t.Helper()
	packed, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	all, stored = map[string]string{}, map[string]bool{}
	for _, each := range packed.File {
		names = append(names, each.Name)
		file, err := each.Open()
		if err != nil {
			t.Fatal(err)
		}
		words, err := io.ReadAll(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		all[each.Name], stored[each.Name] = string(words), each.Method == zip.Store
		if !each.Modified.Equal(noDay) {
			t.Errorf("%s has the date %v", each.Name, each.Modified)
		}
	}
	return names, all, stored
}

func TestPack(t *testing.T) {
	addon := addonOf(t, [2]string{"walk.png", somePNG}, [2]string{"hit.wav", someWAV}, [2]string{"elf.splatscript", "say 1"})
	all := map[string]string{
		"hero.splatscript":                "\uFEFFone\r\ntwo",
		"words.json":                      `{"a": 1}`,
		"notes.txt":                       strings.Repeat("Hello. ", 500),
		"images/Tree.PNG":                 somePNG,
		"images/photo.jpg":                someJPEG,
		"images/sea.webp":                 someWebP,
		"addons/elf.addon":                addon,
		"levels/cellar/level.splatscript": "level",
		"levels/cellar/level.json":        `{"ground": []}`,
		// What a game can't use.
		"notes.docx":      "x",
		"sounds/song.mp3": "x",
		"drawn.svg":       "<svg/>",
		"Readme.TXT":      "x",
		// What the tools keep, and what the game wrote.
		".save/count.json":   "1",
		".DS_Store":          "x",
		"levels/.git/config": "x",
	}
	left := []string{"Readme.TXT", "drawn.svg", "notes.docx", "sounds/song.mp3"}
	if runtime.GOOS != "windows" {
		// (Windows can't have a file with this name at all.)
		all["a:b.json"] = "{}"
		left = []string{"Readme.TXT", "a:b.json", "drawn.svg", "notes.docx", "sounds/song.mp3"}
	}
	game := opened(t, all)
	for _, empty := range []string{"levels/empty", "deep/er"} {
		if err := os.MkdirAll(filepath.Join(game.path, filepath.FromSlash(empty)), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	file, unusable, err := game.Pack("My Game", "1.2.3")
	if err != nil || unusable != nil {
		t.Fatalf("it gave %v, %v", unusable, err)
	}
	if !reflect.DeepEqual(file.LeftOut, left) {
		t.Errorf("it left out %q, not %q", file.LeftOut, left)
	}
	names, got, stored := listedIn(t, file.Data)
	// What says that it is a game is first. Then each folder comes before what
	// is in it, and a folder is listed when no file tells of it.
	want := []string{
		".splat.json", "addons/elf.addon", "deep/", "deep/er/", "game.splatscript", "hero.splatscript",
		"images/Tree.PNG", "images/photo.jpg", "images/sea.webp", "levels/cellar/level.json",
		"levels/cellar/level.splatscript", "levels/empty/", "main.splatscript", "notes.txt", "sounds/", "words.json",
	}
	if !reflect.DeepEqual(names, want) {
		t.Errorf("it lists %q, not %q", names, want)
	}
	if about := got[".splat.json"]; about != "{\"game\":1,\"name\":\"My Game\",\"splat\":\"1.2.3\"}\n" {
		t.Errorf("it says %q", about)
	}
	for _, name := range want {
		if strings.HasSuffix(name, "/") || name == ".splat.json" {
			continue
		}
		// A file is as it is on the disk, also one that starts with a mark.
		if was := all[name]; got[name] != was {
			t.Errorf("%s is %q, not %q", name, got[name], was)
		}
		if small := isPictureName(name) || isAddon(name); stored[name] != small {
			t.Errorf("%s is stored: %v", name, stored[name])
		}
	}
	if len(file.Data) > 2500+len(addon) {
		t.Errorf("it is %d bytes, so its words aren't made smaller", len(file.Data))
	}
	// The same game makes the same file.
	again, _, err := game.Pack("My Game", "1.2.3")
	if err != nil || !bytes.Equal(again.Data, file.Data) {
		t.Errorf("the second one differs: %v", err)
	}
}

// A link could lead out of the game, so it stays behind.
func TestPackLeavesLinks(t *testing.T) {
	game := opened(t, map[string]string{"tree.png": somePNG})
	outside := filepath.Join(t.TempDir(), "secret.json")
	if err := os.WriteFile(outside, []byte(`"secret"`), 0o644); err != nil {
		t.Fatal(err)
	}
	linkTo(t, outside, filepath.Join(game.path, "link.json"))
	linkTo(t, filepath.Dir(outside), filepath.Join(game.path, "folder"))
	file, unusable, err := game.Pack("game", "dev")
	if err != nil || unusable != nil {
		t.Fatalf("it gave %v, %v", unusable, err)
	}
	if want := []string{"folder", "link.json"}; !reflect.DeepEqual(file.LeftOut, want) {
		t.Errorf("it left out %q, not %q", file.LeftOut, want)
	}
	if names, _, _ := listedIn(t, file.Data); !reflect.DeepEqual(names, []string{".splat.json", "game.splatscript", "main.splatscript", "tree.png"}) {
		t.Errorf("it lists %q", names)
	}
}

// A file that a game would use, and can't as it is, keeps the game's file from
// being made: whoever reads it would refuse all of it.
func TestPackUnusable(t *testing.T) {
	all := map[string]string{
		"images/fake.png":       "<svg onload=alert(1)>",
		"bad.json":              "\xc3\x28",
		"zero.txt":              "a\x00b",
		"bad.splatscript":       "say \xff",
		"addons/broken.addon":   "not a zip",
		"addons/odd.addon":      addonOf(t, [2]string{"walk.png", somePNG}, [2]string{"x.bin", "\x00\x01\xff"}),
		"levels/den/level.json": strings.Repeat("a", mostBytes+1),
		"big.png":               somePNG + strings.Repeat("a", mostAddonFile),
		"big.txt":               strings.Repeat("a", mostData+1),
		"fine.txt":              "Hello",
	}
	want := map[string]string{
		"images/fake.png":       "It isn't a PNG, a JPEG or a WebP picture.",
		"bad.json":              "It isn't plain text. Save it as UTF-8.",
		"zero.txt":              "It isn't plain text. Save it as UTF-8.",
		"bad.splatscript":       "It isn't plain text. Save it as UTF-8.",
		"addons/broken.addon":   "That addon file can't be opened. It may be broken: export it again.",
		"addons/odd.addon":      "A game can't use the file x.bin in it.",
		"levels/den/level.json": "It is too big: it can be 1 MB.",
		"big.png":               "It is too big. A picture can be 4 MB.",
		"big.txt":               "It is too big: it can be 4 MB.",
	}
	if runtime.GOOS == "linux" {
		// (On the others, these two are one file.)
		all["Words.json"], all["words.json"] = "1", "2"
		want["words.json"] = "Only its capitals differ from Words.json."
	}
	file, unusable, err := opened(t, all).Pack("game", "dev")
	if file != nil || err != nil {
		t.Fatalf("it gave a file, or %v", err)
	}
	got := map[string]string{}
	for _, each := range unusable {
		got[each.Path] = each.Why
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("it gave %q, not %q", got, want)
	}
}

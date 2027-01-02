package files

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// editing opens a game that has these files, in a folder for games.
func editing(t *testing.T, files map[string]string) (*Games, *Game) {
	t.Helper()
	games, err := OpenGames(filepath.Join(t.TempDir(), "Games"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(games.Close)
	all := map[string]string{"game.splatscript": "say \"Hi\"\n"}
	for name, text := range files {
		all[name] = text
	}
	put(t, filepath.Join(games.Path(), "Cellar"), all)
	game, err := games.Open("Cellar")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(game.Close)
	return games, game
}

func put(t *testing.T, folder string, files map[string]string) {
	t.Helper()
	for name, text := range files {
		at := filepath.Join(folder, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(at), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(at, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func onDisk(t *testing.T, game *Game, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(game.Path(), filepath.FromSlash(name)))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func isThere(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func linkTo(t *testing.T, to, at string) {
	t.Helper()
	if err := os.Symlink(to, at); err != nil {
		if runtime.GOOS == "windows" {
			t.Skip("this computer makes no links")
		}
		t.Fatal(err)
	}
}

// No name from a page gets out of the game, by any of the calls.
func TestStudioNamesStayInside(t *testing.T) {
	games, game := editing(t, map[string]string{"lib/a.splatscript": "a\n"})
	outside := filepath.Join(games.Path(), "out.splatscript")
	put(t, games.Path(), map[string]string{"out.splatscript": "secret", "Other/game.splatscript": "other"})
	names := []string{
		"", ".", "..", "../out.splatscript", "lib/../../out.splatscript", "lib/./a.splatscript", "../Other/game.splatscript",
		"/etc/out.splatscript", outside, `..\out.splatscript`, `lib\a.splatscript`, "C:/out.splatscript", "C:out.splatscript",
		"lib//a.splatscript", "lib/", ".save/a.splatscript", ".hidden.splatscript", "con.splatscript", "a\x00.splatscript",
		"a/b/c/d/e/f/g/h/i.splatscript", "a.splatscript:stream", strings.Repeat("a", 300) + Ending,
	}
	for _, name := range names {
		if _, _, err := game.Read(name); err == nil {
			t.Errorf("%q can be read", name)
		}
		if _, err := game.Write(name, "x", ""); err == nil {
			t.Errorf("%q can be written", name)
		}
		if _, err := game.Create(name, "x"); err == nil {
			t.Errorf("%q can be made", name)
		}
		if err := game.Mkdir(name); err == nil {
			t.Errorf("%q can be a folder", name)
		}
		if err := game.Rename("lib/a.splatscript", name); err == nil {
			t.Errorf("%q can be a new name", name)
		}
		if err := game.Rename(name, "lib/b.splatscript"); err == nil {
			t.Errorf("%q can be renamed", name)
		}
		if err := game.Delete(name, time.Now()); err == nil {
			t.Errorf("%q can be deleted", name)
		}
	}
	if data, _ := os.ReadFile(outside); string(data) != "secret" {
		t.Errorf("the file outside is %q now", data)
	}
	for _, name := range []string{"", ".", "..", "../Games", "Cellar/lib", ".trash", "Nothing"} {
		if other, err := games.Open(name); err == nil {
			other.Close()
			t.Errorf("%q opens as a game", name)
		}
	}
}

func TestStudioLinks(t *testing.T) {
	games, game := editing(t, map[string]string{"lib/a.splatscript": "a\n"})
	put(t, games.Path(), map[string]string{"away/b.splatscript": "secret", "away/game.splatscript": ""})
	linkTo(t, filepath.Join(games.Path(), "away"), filepath.Join(game.Path(), "out"))
	linkTo(t, filepath.Join(games.Path(), "away", "b.splatscript"), filepath.Join(game.Path(), "one.splatscript"))
	linkTo(t, "lib", filepath.Join(game.Path(), "in"))
	linkTo(t, "away", filepath.Join(games.Path(), "Linked"))
	for _, name := range []string{"out/b.splatscript", "one.splatscript", "in/a.splatscript"} {
		if _, _, err := game.Read(name); err == nil {
			t.Errorf("%s can be read", name)
		}
		if _, err := game.Write(name, "x", ""); err == nil {
			t.Errorf("%s can be written", name)
		}
		if err := game.Delete(name, time.Now()); err == nil {
			t.Errorf("%s can be deleted", name)
		}
	}
	if _, err := game.Create("out/new.splatscript", "x"); err == nil || isThere(filepath.Join(games.Path(), "away", "new.splatscript")) {
		t.Error("a file was made outside")
	}
	entries, _, err := game.List()
	if got := fmt.Sprint(entries); err != nil || got != "[{game.splatscript script} {lib folder} {lib/a.splatscript script}]" {
		t.Errorf("it lists %s, %v", got, err)
	}
	if _, err := games.Open("Linked"); err == nil {
		t.Error("a link opens as a game")
	}
}

func TestStudioList(t *testing.T) {
	_, game := editing(t, map[string]string{
		".save/scores.json": "1", ".git/x.txt": "", "notes.txt": "", "level.json": "", "face.PNG": "", "den/gnome.addon": "", "tune.mp3": "", ".hidden.txt": "",
		"levels/cave/level.splatscript": "", "readme.md": "",
		"1/2/3/4/5/6/7/8.txt": "", "1/2/3/4/5/6/7/8/9.txt": "",
	})
	entries, more, err := game.List()
	var got []string
	for _, entry := range entries {
		got = append(got, entry.Kind[:1]+" "+entry.Path)
	}
	want := "f 1,f 1/2,f 1/2/3,f 1/2/3/4,f 1/2/3/4/5,f 1/2/3/4/5/6,f 1/2/3/4/5/6/7,f 1/2/3/4/5/6/7/8,t 1/2/3/4/5/6/7/8.txt,f den,a den/gnome.addon,p face.PNG,s game.splatscript,t level.json,f levels,f levels/cave,s levels/cave/level.splatscript,t notes.txt"
	if strings.Join(got, ",") != want || more || err != nil {
		t.Errorf("it lists %v, %v, %v", got, more, err)
	}
	many := map[string]string{}
	for count := range mostListed {
		many[fmt.Sprintf("many/%d.txt", count)] = ""
	}
	put(t, game.Path(), many)
	if entries, more, err := game.List(); len(entries) != mostListed || !more || err != nil {
		t.Errorf("it lists %d, %v, %v", len(entries), more, err)
	}
}

func TestStudioReadAndWrite(t *testing.T) {
	_, game := editing(t, map[string]string{
		"unix.txt": "a\nb\n", "windows.txt": "a\r\nb\r\n", "bad.txt": "\xff\xfe", "zero.txt": "a\x00b",
		"big.txt": strings.Repeat("a", mostBytes+1), "face.png": "\x89PNG",
	})
	for name, want := range map[string]string{"unix.txt": "a\nb\nc\n", "windows.txt": "a\r\nb\r\nc\r\n"} {
		words, was, err := game.Read(name)
		if words != "a\nb\n" || err != nil {
			t.Fatalf("%s is %q, %v", name, words, err)
		}
		now, err := game.Write(name, words+"c\n", was)
		if got := onDisk(t, game, name); got != want || err != nil {
			t.Errorf("%s is %q now, %v", name, got, err)
		}
		if _, again, _ := game.Read(name); again != now {
			t.Errorf("%s was saved as another version than it is read as", name)
		}
		// Someone else changes it.
		put(t, game.Path(), map[string]string{name: "theirs"})
		if _, err := game.Write(name, "mine", now); !errors.Is(err, ErrChanged) {
			t.Errorf("%s was changed, and saving gave %v", name, err)
		}
		if got := onDisk(t, game, name); got != "theirs" {
			t.Errorf("%s is %q now", name, got)
		}
		if _, err := game.Write(name, "mine", ""); err != nil || onDisk(t, game, name) != "mine" {
			t.Errorf("%s can't be written over: %v", name, err)
		}
	}
	for _, name := range []string{"bad.txt", "zero.txt", "big.txt", "face.png", "nothing.txt", "game.exe"} {
		if words, _, err := game.Read(name); err == nil {
			t.Errorf("%s can be read: %.20q", name, words)
		}
	}
	for _, words := range []string{"\xff", "a\x00", strings.Repeat("a", mostBytes+1)} {
		if _, err := game.Write("unix.txt", words, ""); err == nil {
			t.Errorf("%.10q can be saved", words)
		}
	}
	// A file that is gone is a change too. Written without a version, it is back.
	_, was, _ := game.Read("game.splatscript")
	os.Remove(filepath.Join(game.Path(), "game.splatscript"))
	if _, err := game.Write("game.splatscript", "x", was); !errors.Is(err, ErrChanged) {
		t.Errorf("saving a file that is gone gave %v", err)
	}
	if _, err := game.Write("game.splatscript", "x", ""); err != nil || onDisk(t, game, "game.splatscript") != "x" {
		t.Errorf("it isn't back: %v", err)
	}
}

// When a save fails, the old file is whole and nothing is left beside it.
func TestStudioWriteFails(t *testing.T) {
	if runtime.GOOS == "windows" || os.Getuid() == 0 {
		t.Skip("a folder can't be closed to this user")
	}
	_, game := editing(t, map[string]string{"lib/a.txt": "old"})
	folder := filepath.Join(game.Path(), "lib")
	os.Chmod(folder, 0o555)
	defer os.Chmod(folder, 0o755)
	if _, err := game.Write("lib/a.txt", "new", ""); err == nil {
		t.Error("it was saved")
	}
	if entries, _ := os.ReadDir(folder); len(entries) != 1 || onDisk(t, game, "lib/a.txt") != "old" {
		t.Errorf("%v is there, and the file is %q", entries, onDisk(t, game, "lib/a.txt"))
	}
}

func TestStudioMakes(t *testing.T) {
	games, game := editing(t, map[string]string{"lib/a.splatscript": "a", "face.png": ""})
	good := func(what string, err error) {
		t.Helper()
		if err != nil {
			t.Errorf("%s: %v", what, err)
		}
	}
	bad := func(what string, err error, has string) {
		t.Helper()
		if err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("%s gave %v, and not %q", what, err, has)
		}
	}
	create := func(name string) error { _, err := game.Create(name, "x\n"); return err }
	const nested = "A game can't be inside another game."
	good("a level", create("levels/dark-cave/level.splatscript"))
	good("a helper", create("maths.splatscript"))
	good("letters of other languages", create("été.txt"))
	bad("one that is there", create("maths.splatscript"), "already")
	bad("one with other capitals", create("MATHS.splatscript"), "already")
	bad("no ending", create("maths"), "has to end with")
	bad("another ending", create("a.exe"), "has to end with")
	bad("a picture", create("b.png"), "has to end with")
	bad("letters no name has", create("what!.txt"), "letters, numbers")
	bad("a long name", create(strings.Repeat("a", 61)+".txt"), "too long")
	bad("a game in the game", create("lib/Game.splatscript"), nested)
	bad("a game in a new folder", create("new/game.splatscript"), nested)
	if isThere(filepath.Join(game.Path(), "new")) {
		t.Error("a file that wasn't made left its folder")
	}
	bad("a folder in the way", create("maths.splatscript/a.txt"), "isn't a folder")

	good("a folder", game.Mkdir("things"))
	bad("a folder that is there", game.Mkdir("Things"), "already")
	bad("levels in a folder", game.Mkdir("things/Levels"), nested)
	bad("a folder nowhere", game.Mkdir("no/where"), "isn't there")

	good("a new name", game.Rename("maths.splatscript", "sums.splatscript"))
	good("other capitals", game.Rename("sums.splatscript", "Sums.splatscript"))
	good("another folder", game.Rename("Sums.splatscript", "things/sums.splatscript"))
	good("a folder's new name", game.Rename("things", "stuff"))
	good("a picture's new name", game.Rename("face.png", "head.png"))
	bad("a picture as a script", game.Rename("head.png", "head.splatscript"), "has to end with")
	bad("a name that is taken", game.Rename("lib/a.splatscript", "stuff/SUMS.splatscript"), "already")
	bad("a folder in itself", game.Rename("stuff", "stuff/stuff"), "inside itself")
	bad("a game in the game", game.Rename("lib/a.splatscript", "lib/game.splatscript"), nested)
	bad("one that is gone", game.Rename("nothing.txt", "a.txt"), "isn't there any more")
	if got := onDisk(t, game, "stuff/sums.splatscript"); got != "x\n" {
		t.Errorf("the renamed one is %q", got)
	}

	now := time.Date(2026, 12, 31, 10, 0, 0, 0, time.UTC)
	good("deleting a file", game.Delete("stuff/sums.splatscript", now))
	good("deleting a folder", game.Delete("lib", now))
	bin := filepath.Join(games.Path(), ".trash", "20261231T100000.000Z-Cellar")
	if !isThere(filepath.Join(bin, "stuff", "sums.splatscript")) || !isThere(filepath.Join(bin+"-2", "lib", "a.splatscript")) || isThere(filepath.Join(game.Path(), "lib")) {
		t.Error("what was deleted isn't in the trash")
	}
	good("deleting levels", game.Delete("levels", now))
	const last = "A game needs its game script or its levels"
	bad("the last of a game", game.Delete("game.splatscript", now), last)
	bad("another name for it", game.Rename("game.splatscript", "play.splatscript"), last)

	put(t, filepath.Join(games.Path(), ".trash"), map[string]string{"keep.txt": ""})
	games.EmptyOldTrash(now.AddDate(0, 0, 29))
	if !isThere(bin) {
		t.Error("the trash was emptied too soon")
	}
	games.EmptyOldTrash(now.AddDate(0, 0, 31))
	if isThere(bin) || !isThere(filepath.Join(games.Path(), ".trash", "keep.txt")) {
		t.Error("the old trash is still there, or more than that is gone")
	}
}

func TestStudioGames(t *testing.T) {
	games, _ := editing(t, nil)
	put(t, games.Path(), map[string]string{"loose.txt": "", "Not a game/a.txt": "", ".trash/x/game.splatscript": "", "New/levels/a/level.splatscript": "", "New/window.splatscript": ""})
	old := time.Now().Add(-time.Hour)
	for _, name := range []string{"Cellar", "Cellar/game.splatscript"} {
		os.Chtimes(filepath.Join(games.Path(), name), old, old)
	}
	all, err := games.List()
	if err != nil || len(all) != 2 || all[0].Name != "New" || !all[0].Window || all[1].Name != "Cellar" || all[1].Window {
		t.Errorf("the games are %+v, %v", all, err)
	}

	files := map[string]string{"game.splatscript": "x", "levels/start/level.splatscript": "y"}
	if err := games.New("Rat King 2", files); err != nil {
		t.Error(err)
	}
	if data, _ := os.ReadFile(filepath.Join(games.Path(), "Rat King 2", "levels", "start", "level.splatscript")); string(data) != "y" {
		t.Errorf("the new game's level is %q", data)
	}
	for _, name := range []string{"", " ", "rat king 2", "a/b", "..", ".x", "con", "what?", " a"} {
		if err := games.New(name, files); err == nil {
			t.Errorf("%q can be a new game", name)
		}
	}
}

func TestStudioAdd(t *testing.T) {
	games, _ := editing(t, nil)
	away := t.TempDir()
	from := filepath.Join(away, "cellar")
	put(t, from, map[string]string{"game.splatscript": "theirs", "levels/a/level.splatscript": "a", "tune.mp3": "x", ".save/.game": "kept", ".git/config": ""})
	os.Mkdir(filepath.Join(from, "empty"), 0o755)
	put(t, away, map[string]string{"secret.txt": "s", "plain/a.txt": ""})
	linkTo(t, filepath.Join(away, "secret.txt"), filepath.Join(from, "linked.txt"))
	for _, want := range []string{"cellar 2", "cellar 3"} {
		if name, err := games.Add(from); name != want || err != nil {
			t.Errorf("it is called %q, %v", name, err)
		}
	}
	copied := filepath.Join(games.Path(), "cellar 2")
	for name, want := range map[string]bool{"game.splatscript": true, "levels/a/level.splatscript": true, "tune.mp3": true, "empty": true, ".save": false, ".git": false, "linked.txt": false} {
		if isThere(filepath.Join(copied, name)) != want {
			t.Errorf("%s: there is %v", name, !want)
		}
	}
	for what, folder := range map[string]string{"not a game": filepath.Join(away, "plain"), "one that is here": copied, "nothing": filepath.Join(away, "none")} {
		if name, err := games.Add(folder); err == nil {
			t.Errorf("%s was added as %q", what, name)
		}
	}
	// A folder with a game's name, and all the games in it.
	above := filepath.Dir(games.Path())
	put(t, above, map[string]string{"game.splatscript": ""})
	if _, err := games.Add(above); err == nil || !strings.Contains(err.Error(), "all your games") {
		t.Errorf("the folder around them gave %v", err)
	}
	many := map[string]string{}
	for count := range mostCopied {
		many[fmt.Sprintf("many/%d", count)] = ""
	}
	put(t, from, many)
	if _, err := games.Add(from); err == nil || !strings.Contains(err.Error(), "too big") {
		t.Errorf("a big one gave %v", err)
	}
	entries, _ := os.ReadDir(games.Path())
	if len(entries) != 3 {
		t.Errorf("there is more than the games: %v", entries)
	}
}

// A page is shown only what is a picture, and is in the game.
func TestStudioPicture(t *testing.T) {
	png := "\x89PNG\r\n\x1a\n and the rest"
	webp := "RIFF\x10\x00\x00\x00WEBPVP8 "
	_, game := editing(t, map[string]string{
		"icons/a b.png":     png,
		"addons/tree.addon": addonOf(t, [2]string{"a.webp", webp}, [2]string{"words.png", "<svg/>"}),
		"words.png":         "<svg onload=alert(1)>",
		"drawn.svg":         "<svg/>",
		"big.png":           png + strings.Repeat("a", mostShown),
		".secret/a.png":     png,
		"notes.txt":         png,
	})
	outside := filepath.Join(t.TempDir(), "out.png")
	if err := os.WriteFile(outside, []byte(png), 0o644); err != nil {
		t.Fatal(err)
	}
	for name, kind := range map[string]string{"icons/a b.png": "image/png", "addons/tree.addon/a.webp": "image/webp"} {
		if data, got, err := game.Picture(name); err != nil || got != kind || len(data) == 0 {
			t.Errorf("%s is %q: %v", name, got, err)
		}
	}
	for _, name := range []string{"words.png", "drawn.svg", "big.png", ".secret/a.png", "notes.txt", "nothing.png", "../out.png", outside, "icons", "ICONS/a b.png", "game.splatscript", "addons/tree.addon", "addons/tree.addon/words.png", "addons/tree.addon/none.png", "addons/tree.addon/../../words.png", "ADDONS/tree.addon/a.webp", ""} {
		if data, kind, err := game.Picture(name); err == nil {
			t.Errorf("%q is shown as %s: %.20q", name, kind, data)
		}
	}
	// (Last: a computer that makes no links skips the rest.)
	linkTo(t, outside, filepath.Join(game.Path(), "link.png"))
	if _, _, err := game.Picture("link.png"); err == nil {
		t.Error("a link is shown")
	}
}

func TestStudioSound(t *testing.T) {
	wav := "RIFF\x24\x00\x00\x00WAVEfmt "
	ogg := "OggS\x00\x02 and the rest"
	tune := addonOf(t, [2]string{"tune.ogg", ogg}, [2]string{"words.ogg", "<svg onload=alert(1)>"}, [2]string{"other.wav", ogg},
		[2]string{"big.wav", wav + strings.Repeat("a", mostShown)}, [2]string{"tune.mp3", ogg})
	games, game := editing(t, map[string]string{
		"addons/boing.addon":   addonOf(t, [2]string{"a-b.wav", wav}),
		"den/tune.addon":       tune,
		"addons/.secret.addon": tune,
		"addons/tune/tune.ogg": ogg,
		"tune.ogg":             ogg,
	})
	put(t, games.Path(), map[string]string{"Other/tune.addon": tune})
	outside := filepath.Join(t.TempDir(), "out.addon")
	if err := os.WriteFile(outside, []byte(tune), 0o644); err != nil {
		t.Fatal(err)
	}
	for name, kind := range map[string]string{"addons/boing.addon/a-b.wav": "audio/wav", "den/tune.addon/tune.ogg": "audio/ogg"} {
		if data, got, err := game.Sound(name); err != nil || got != kind || len(data) == 0 {
			t.Errorf("%s is %q: %v", name, got, err)
		}
	}
	for _, name := range []string{
		"den/tune.addon/words.ogg", "den/tune.addon/other.wav", "den/tune.addon/big.wav", "den/tune.addon/tune.mp3",
		"den/tune.addon/in/tune.ogg", "addons/.secret.addon/tune.ogg", "addons/tune/tune.ogg", "tune.ogg",
		"den/tune.addon/nothing.ogg", "den/tune.addon/../../tune.ogg", "../Other/tune.addon/tune.ogg", outside + "/tune.ogg", "den/tune.addon",
		"DEN/tune.addon/tune.ogg", "den/tune.addon/addon.json", "none.addon/tune.ogg", "game.splatscript", "",
	} {
		if data, kind, err := game.Sound(name); err == nil {
			t.Errorf("%q is played as %s: %.20q", name, kind, data)
		}
	}
	// (Last: a computer that makes no links skips the rest.)
	linkTo(t, outside, filepath.Join(game.Path(), "addons", "link.addon"))
	if _, _, err := game.Sound("addons/link.addon/tune.ogg"); err == nil {
		t.Error("a link is played")
	}
}

// An addon is looked at, moved and thrown away as any file, and never written.
func TestStudioAddon(t *testing.T) {
	data := string(packed(t, [2]string{"Hero/addon.json", "\uFEFF{\r\n}"}, [2]string{"Hero/hero.splatscript", "say 1"}, [2]string{"Hero/a.png", "A"}))
	_, game := editing(t, map[string]string{"den/hero.addon": data, "broken.addon": "no"})
	for name, want := range map[string]string{"den/hero.addon": "{\n}", "den/hero.addon/addon.json": "{\n}", "den/hero.addon/hero.splatscript": "say 1"} {
		if words, was, err := game.Read(name); words != want || was == "" || err != nil {
			t.Errorf("%s is %q, %v", name, words, err)
		}
		if _, err := game.Write(name, "{}", ""); err == nil {
			t.Errorf("%s can be written", name)
		}
	}
	for _, name := range []string{"broken.addon", "none.addon", "den/hero.addon/a.png", "den/hero.addon/none.txt", "den/hero.addon/../../game.splatscript", "../Cellar/den/hero.addon"} {
		if words, _, err := game.Read(name); err == nil {
			t.Errorf("%s can be read: %q", name, words)
		}
	}
	if onDisk(t, game, "den/hero.addon") != data {
		t.Error("it was changed")
	}
	for _, name := range []string{"hero.txt", "hero.splatscript", "hero"} {
		if err := game.Rename("den/hero.addon", name); err == nil || !strings.Contains(err.Error(), "has to end with .addon") {
			t.Errorf("it can be %s: %v", name, err)
		}
	}
	if err := game.Rename("den/hero.addon", "gnome.addon"); err != nil || onDisk(t, game, "gnome.addon") != data {
		t.Errorf("it can't be moved: %v", err)
	}
	if err := game.Delete("gnome.addon", time.Now()); err != nil || isThere(filepath.Join(game.Path(), "gnome.addon")) {
		t.Errorf("it can't be thrown away: %v", err)
	}
}

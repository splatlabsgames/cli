package files

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// packed makes a zip of files, each a name and what is in it.
func packed(t *testing.T, files ...[2]string) []byte {
	t.Helper()
	var out bytes.Buffer
	to := zip.NewWriter(&out)
	for _, file := range files {
		one, err := to.Create(file[0])
		if err != nil {
			t.Fatal(err)
		}
		one.Write([]byte(file[1]))
	}
	if err := to.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

// addonOf is the file of an addon that has these files, and an addon.json.
func addonOf(t *testing.T, files ...[2]string) string {
	t.Helper()
	return string(packed(t, append([][2]string{{manifest, "{}"}}, files...)...))
}

func unpacked(t *testing.T, name string, files ...[2]string) *Addon {
	t.Helper()
	a, err := ReadAddon(name, packed(t, files...))
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestReadAddon(t *testing.T) {
	a := unpacked(t, "x.addon", [][2]string{
		{"My Hero!/", ""}, {"My Hero!/addon.json", "\uFEFF{}"}, {"My Hero!/a.png", "A"},
		{"__MACOSX/My Hero!/._a.png", "?"}, {"My Hero!/.DS_Store", "?"}, {".hidden", "?"},
	}...)
	if a.name != "x.addon" || a.Text() != "{}" || len(a.files) != 1 || string(a.files["a.png"]) != "A" {
		t.Errorf("it is %+v", a)
	}
	for name, want := range map[string]string{
		"My Hero.addon": "my-hero.addon", "Red  Racer (1).ADDON": "red-racer-1.addon", "猫.addon": "addon.addon", "con.addon": "x-con.addon",
		strings.Repeat("ab ", 30) + ".addon": strings.TrimRight(strings.Repeat("ab-", 14)[:40], "-") + ".addon",
	} {
		if a := unpacked(t, name, [2]string{"addon.json", "{}"}); a.name != want {
			t.Errorf("%s will be %s, and not %s", name, a.name, want)
		}
	}
	script := strings.Repeat("猫", 50_000)
	a = unpacked(t, "x.addon", [2]string{"addon.json", "{}"}, [2]string{"a.splatscript", script}, [2]string{"a.png", strings.Repeat("A", 1<<20)})
	if got := a.Heads(); len(got["a.png"]) != heads || len(got["a.splatscript"]) < mostScriptBytes || !strings.HasPrefix(script, string(got["a.splatscript"])) || len(got["a.splatscript"])%3 != 0 {
		t.Errorf("the heads have %d and %d bytes", len(got["a.png"]), len(got["a.splatscript"]))
	}
}

// lying makes each size that a zip lists for its files smaller than it is.
func lying(data []byte) []byte {
	data = slices.Clone(data)
	for at := 0; ; at += 4 {
		next := bytes.Index(data[at:], []byte("PK\x01\x02"))
		if next < 0 {
			return data
		}
		at += next
		binary.LittleEndian.PutUint32(data[at+24:], 10)
	}
}

func TestReadAddonRefuses(t *testing.T) {
	json := [2]string{"addon.json", "{}"}
	big := strings.Repeat("A", mostAddonFile)
	many, much := [][2]string{json}, [][2]string{json}
	for at := range mostAddonFiles + 1 {
		many = append(many, [2]string{fmt.Sprint(at), ""})
	}
	for at := range mostAddonBytes/mostAddonFile + 1 {
		much = append(much, [2]string{fmt.Sprint(at), big})
	}
	for _, test := range []struct {
		name string
		data []byte
		has  string
	}{
		{"x.zip", packed(t, json), "has to end with .addon"},
		{"x.addon", []byte("PK no"), "can't be opened"},
		{"x.addon", nil, "can't be opened"},
		{"x.addon", packed(t), "isn't an addon"},
		{"x.addon", packed(t, [2]string{"a.png", "A"}), "isn't an addon"},
		{"x.addon", packed(t, [2]string{"a/addon.json", "{}"}, [2]string{"b/a.png", ""}), "isn't an addon"},
		{"x.addon", packed(t, json, [2]string{"a/b.png", ""}), "not in folders"},
		{"x.addon", packed(t, json, [2]string{"../b.png", ""}), "not in folders"},
		{"x.addon", packed(t, [2]string{"../addon.json", "{}"}, [2]string{"../../b.png", ""}), "not in folders"},
		{"x.addon", packed(t, json, [2]string{"/b.png", ""}), "not in folders"},
		{"x.addon", packed(t, json, [2]string{`..\b.png`, ""}), "isn't a name"},
		{"x.addon", packed(t, json, [2]string{"B.png", ""}), "isn't a name"},
		{"x.addon", packed(t, json, [2]string{"con.png", ""}), "isn't a name"},
		{"x.addon", packed(t, json, json), "two files"},
		{"x.addon", packed(t, json, [2]string{"a", ""}, [2]string{"a", ""}), "two files"},
		{"x.addon", packed(t, [2]string{"addon.json", "\xff"}), "plain text"},
		{"x.addon", packed(t, [2]string{"addon.json", strings.Repeat(" ", mostManifest+1)}), "too big"},
		{"x.addon", packed(t, json, [2]string{"a", big + "A"}), "too big"},
		{"x.addon", packed(t, many...), "too big"},
		{"x.addon", packed(t, much...), "too big"},
		{"x.addon", make([]byte, mostZip+1), "too big"},
		// (Go's own reader sees that there is more than the list says.)
		{"x.addon", lying(packed(t, json, [2]string{"a", big + "A"})), "can't be opened"},
	} {
		a, err := ReadAddon(test.name, test.data)
		if err == nil || a != nil || !strings.Contains(err.Error(), test.has) {
			t.Errorf("%s of %d bytes gave %v, and not %q", test.name, len(test.data), err, test.has)
		}
	}
}

func TestOpenAddon(t *testing.T) {
	t.Chdir(t.TempDir())
	os.WriteFile("My Hero.addon", packed(t, [2]string{"addon.json", "{}"}), 0o644)
	os.Mkdir("folder.addon", 0o755)
	if a, err := OpenAddon("My Hero.addon"); err != nil || a.name != "my-hero.addon" {
		t.Errorf("it gave %+v, %v", a, err)
	}
	for name, has := range map[string]string{"nope.addon": "no file called nope.addon", "folder.addon": "can't be read"} {
		if _, err := OpenAddon(name); err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("%s gave %v", name, err)
		}
	}
}

func TestKeep(t *testing.T) {
	sum := func(words string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(words))) }
	listed := func(bytes int, hash string) string {
		return fmt.Sprintf(`{"files":{"a.png":{"bytes":%d,"sha256":%q}}}`, bytes, hash)
	}
	for _, test := range []struct{ json, named, has string }{
		{"{}", "a.png", ""},
		{listed(1, sum("A")), "a.png", ""},
		{listed(1, sum("A")), "b.png", "isn't the file"},
		{listed(2, sum("A")), "a.png", "isn't the file"},
		{listed(1, sum("B")), "a.png", "isn't the file"},
		{"{}", "c.png", "c.png isn't in the addon"},
	} {
		a := unpacked(t, "x.addon", [2]string{"addon.json", test.json}, [2]string{"a.png", "A"}, [2]string{"b.png", "B"})
		err := a.Keep([]string{test.named})
		if test.has == "" && (err != nil || len(a.files) != 1) || test.has != "" && (err == nil || !strings.Contains(err.Error(), test.has)) {
			t.Errorf("%s of %s gave %v", test.named, test.json, err)
		}
	}
}

func hero(t *testing.T, picture string) *Addon {
	return unpacked(t, "my-hero.addon", [2]string{"addon.json", "{}"}, [2]string{"a.png", picture})
}

// inAddons is all that is there, also what is hidden.
func inAddons(t *testing.T, game string) string {
	t.Helper()
	all, err := os.ReadDir(filepath.Join(game, "addons"))
	if err != nil {
		t.Fatal(err)
	}
	var said []string
	for _, each := range all {
		said = append(said, each.Name()+"="+picture(t, filepath.Join(game, "addons", each.Name())))
	}
	return strings.Join(said, " ")
}

// picture is what the a.png in an addon has.
func picture(t *testing.T, file string) string {
	t.Helper()
	a, err := OpenAddon(file)
	if err != nil {
		t.Fatal(err)
	}
	return string(a.files["a.png"])
}

func TestPutAddon(t *testing.T) {
	_, edited := editing(t, map[string]string{"game.splatscript": ""})
	folder := t.TempDir()
	put(t, folder, map[string]string{"game.splatscript": ""})
	plain, err := OpenGame(folder)
	if err != nil {
		t.Fatal(err)
	}
	defer plain.Close()
	now := time.Now()
	for kind, game := range map[string]struct {
		path string
		put  func(*Addon, AddonChoice) (string, error)
	}{
		"the command": {folder, plain.PutAddon},
		"Studio":      {edited.Path(), func(a *Addon, choice AddonChoice) (string, error) { return edited.PutAddon(a, nil, choice, now) }},
	} {
		for _, step := range []struct {
			picture     string
			choice      AddonChoice
			at, left    string
			taken, free string
		}{
			{picture: "1", at: "addons/my-hero.addon", left: "my-hero.addon=1"},
			{picture: "2", taken: "my-hero.addon", free: "my-hero-2.addon", left: "my-hero.addon=1"},
			{picture: "2", choice: Both, at: "addons/my-hero-2.addon", left: "my-hero-2.addon=2 my-hero.addon=1"},
			{picture: "3", taken: "my-hero.addon", free: "my-hero-3.addon", left: "my-hero-2.addon=2 my-hero.addon=1"},
			{picture: "3", choice: Replace, at: "addons/my-hero.addon", left: "my-hero-2.addon=2 my-hero.addon=3"},
		} {
			at, err := game.put(hero(t, step.picture), step.choice)
			var taken Taken
			errors.As(err, &taken)
			if at != step.at || taken != (Taken{step.taken, step.free}) || (err == nil) != (step.taken == "") {
				t.Errorf("%s: %+v gave %q, %v", kind, step, at, err)
			}
			if left := inAddons(t, game.path); left != step.left {
				t.Errorf("%s: after %+v there is %q", kind, step, left)
			}
		}
	}
	old, _ := filepath.Glob(filepath.Join(filepath.Dir(edited.Path()), trash, "*", addons, "my-hero.addon"))
	if len(old) != 1 {
		t.Fatalf("the trash has %v", old)
	}
	if was := picture(t, old[0]); was != "1" {
		t.Errorf("the trash has %q", was)
	}
}

// What is in the game is the file that came, and not another zip of the same.
func TestPutAddonCopies(t *testing.T) {
	data := packed(t, [2]string{"Hero/", ""}, [2]string{"Hero/addon.json", "{}"}, [2]string{"Hero/.DS_Store", "?"}, [2]string{"Hero/a.png", "A"})
	a, err := ReadAddon("Hero.addon", data)
	if err != nil {
		t.Fatal(err)
	}
	game := folder(t, map[string]string{"game.splatscript": ""})
	if at, err := game.PutAddon(a, Refuse); err != nil || at != "addons/hero.addon" || exact(game, at) != string(data) {
		t.Errorf("it gave %q, %v", at, err)
	}
}

func TestPutAddonKeepsCapitals(t *testing.T) {
	game := folder(t, map[string]string{"game.splatscript": "", "addons/My-Hero.addon": "1"})
	if at, err := game.PutAddon(hero(t, "2"), Replace); err != nil || at != "addons/My-Hero.addon" {
		t.Errorf("it gave %q, %v", at, err)
	}
}

func TestPutAddonFails(t *testing.T) {
	refused := func(game *Folder, has string) {
		t.Helper()
		if at, err := game.PutAddon(hero(t, "1"), Replace); err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("it gave %q, %v, and not %q", at, err, has)
		}
	}
	refused(folder(t, map[string]string{"game.splatscript": "", "addons": "a file"}), "isn't a folder")
	refused(folder(t, map[string]string{"game.splatscript": "", "Addons/a.txt": ""}), "other capitals")

	game, outside := folder(t, map[string]string{"game.splatscript": ""}), t.TempDir()
	linkTo(t, outside, filepath.Join(game.path, addons))
	refused(game, "is a link")
	if all, _ := os.ReadDir(outside); len(all) != 0 {
		t.Errorf("it wrote %v outside", all)
	}

	// An old one that is a folder isn't replaced, and nothing is left beside it.
	game = folder(t, map[string]string{"game.splatscript": "", "addons/my-hero.addon/a.txt": "1"})
	if at, err := game.PutAddon(hero(t, "2"), Replace); err == nil {
		t.Errorf("it gave %q", at)
	}
	if all, _ := os.ReadDir(filepath.Join(game.path, addons)); len(all) != 1 || exact(game, "addons/my-hero.addon/a.txt") != "1" {
		t.Errorf("it left %v", all)
	}
}

// A page names the folder that a file was dropped on.
func TestPutInFolder(t *testing.T) {
	games, game := editing(t, map[string]string{"game.splatscript": "", "levels/den/level.splatscript": "", "levels/den/Gnome.png": "old", "odd.addon/a.txt": ""})
	image, err := ReadImport("gnome.png", []byte(somePNG))
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	for _, in := range []struct{ folder, addon, image string }{
		{"", "my-hero.addon", "gnome.png"},
		{"levels", "levels/my-hero.addon", "levels/gnome.png"},
		{"levels/den", "levels/den/my-hero.addon", ""},
	} {
		if at, err := game.PutAddon(hero(t, "1"), &in.folder, Refuse, now); err != nil || at != in.addon {
			t.Errorf("an addon in %q is at %q: %v", in.folder, at, err)
		}
		if at, err := game.PutImage(image.Image, &in.folder, Refuse, now); at != in.image || (err == nil) != (in.image != "") {
			t.Errorf("a picture in %q is at %q: %v", in.folder, at, err)
		}
	}
	// Only a file in the same folder is in its way.
	den := "levels/den"
	var taken Taken
	if _, err := game.PutImage(image.Image, &den, Refuse, now); !errors.As(err, &taken) || taken != (Taken{"Gnome.png", "gnome-2.png"}) {
		t.Errorf("one that is there gave %v", err)
	}
	if at, err := game.PutImage(image.Image, &den, Replace, now); err != nil || at != "levels/den/Gnome.png" {
		t.Errorf("replace gave %q: %v", at, err)
	}
	if old, _ := filepath.Glob(filepath.Join(games.Path(), trash, "*", "levels", "den", "Gnome.png")); len(old) != 1 {
		t.Errorf("the trash has %v", old)
	}

	deep := "a" + strings.Repeat("/a", mostDeep-1)
	if err := os.MkdirAll(filepath.Join(game.Path(), filepath.FromSlash(deep)), 0o755); err != nil {
		t.Fatal(err)
	}
	refuse := func(folder, has string) {
		t.Helper()
		if at, err := game.PutImage(image.Image, &folder, Both, now); err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("%q gave %q, %v, and not %q", folder, at, err, has)
		}
	}
	refuse("gone", "isn't there any more")
	refuse("gone/too", "isn't there any more")
	refuse("game.splatscript", "isn't a folder")
	refuse("odd.addon", "can't go in")
	refuse(deep, "can't go in")
	for _, folder := range []string{"..", "levels/../..", "/", "levels/", ".", ".trash", `levels\den`} {
		refuse(folder, "can't be used here")
	}
	outside := t.TempDir()
	linkTo(t, outside, filepath.Join(game.Path(), "linked"))
	refuse("linked", "is a link")
	if left, _ := os.ReadDir(outside); len(left) != 0 {
		t.Errorf("outside the game there is %v", left)
	}
}

// What is in an addon is no script of the game's, but what is beside one is.
func TestAddonsAndScripts(t *testing.T) {
	t.Chdir(t.TempDir())
	put(t, ".", map[string]string{"game/game.splatscript": "", "game/addons/b.splatscript": "", "game/addons/a.addon": addonOf(t, [2]string{"a.splatscript", ""})})
	folder, names, err := OpenScripts("game")
	if err != nil {
		t.Fatal(err)
	}
	folder.Close()
	if fmt.Sprint(names) != "[addons/b game]" {
		t.Errorf("it has %v", names)
	}
}

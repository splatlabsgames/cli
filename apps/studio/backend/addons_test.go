package backend

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// sword is an addon's file, out of an example of the format.
func sword(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	to := zip.NewWriter(&out)
	if err := to.AddFS(os.DirFS("../../../node_modules/@splatlabsgames/addon-format/examples/sword")); err != nil {
		t.Fatal(err)
	}
	to.Close()
	return out.Bytes()
}

func TestAddons(t *testing.T) {
	d := starts(t)
	data := sword(t)
	file := filepath.Join(t.TempDir(), "Sword.addon")
	if err := os.WriteFile(file, data, 0o644); err != nil {
		t.Fatal(err)
	}
	drop := object{"game": "Hall", "folder": "addons", "name": "sword.addon", "data": data}
	d.refuses("import.choose", nil, "No game is open.")
	d.refuses("import.drop", drop, "No game is open.")
	d.game("Hall", hall)

	imports := func(name string, payload any) (got imported) {
		t.Helper()
		d.do(name, payload, &got)
		return got
	}
	if got := imports("import.choose", nil); !got.Cancelled {
		t.Errorf("with no file it gave %+v", got)
	}
	d.picked = file
	if got := imports("import.choose", nil); got.File != "addons/sword.addon" || got.Name == "" {
		t.Errorf("it gave %+v", got)
	}
	settle := func(how string) imported { return imports("import.settle", object{"how": how}) }
	for _, test := range []struct{ how, file string }{{"cancel", ""}, {"both", "addons/sword-2.addon"}, {"replace", "addons/sword.addon"}} {
		got := imports("import.drop", drop)
		if got.Taken != "sword.addon" || !strings.HasPrefix(got.Free, "sword-") || got.File != "" {
			t.Errorf("the second one gave %+v", got)
		}
		if got := settle(test.how); got.File != test.file || got.Cancelled != (test.file == "") {
			t.Errorf("%s gave %+v", test.how, got)
		}
		d.refuses("import.settle", object{"how": "both"}, "isn't there")
	}
	if old, _ := filepath.Glob(filepath.Join(d.places.Games, ".trash", "*", "addons", "sword.addon")); len(old) != 1 {
		t.Errorf("the trash has %v", old)
	}
	if all, _ := filepath.Glob(filepath.Join(d.places.Games, "Hall", "addons", "*")); len(all) != 2 {
		t.Errorf("the game has %v", all)
	}

	d.refuses("import.drop", object{"game": "Hall", "name": "sword.png", "data": data}, ".addon")
	d.refuses("import.drop", object{"game": "Hall", "name": "sword.addon", "data": data[:50]}, "can't be opened")
	d.refuses("import.drop", object{"game": "Hall", "name": "sword.addon", "data": "?"}, "isn't there")
	d.refuses("import.drop", object{"game": "Other", "name": "sword.addon", "data": data}, "No game is open.")

	// Where the page gets no files, it gets their names.
	d.screens.dropped = []string{"/no/such/hero.addon", file}
	var names []string
	d.do("import.dropped", nil, &names)
	if strings.Join(names, " ") != "hero.addon Sword.addon" {
		t.Errorf("the names are %q", names)
	}
	take := func(at int) object { return object{"game": "Hall", "folder": "addons", "at": at} }
	d.refuses("import.take", take(0), "no file called")
	if got := imports("import.take", take(1)); got.Taken != "sword.addon" {
		t.Errorf("it gave %+v", got)
	}
	settle("cancel")
	for _, at := range []int{-1, 0, 1, 2} {
		d.refuses("import.take", take(at), "isn't there")
	}
	d.refuses("import.take", object{"game": "Other", "at": 1}, "No game is open.")

	// A picture comes in the same ways, and is told from an addon by what is
	// in it.
	png := []byte("\x89PNG\r\n\x1a\n and the rest")
	picture := filepath.Join(t.TempDir(), "My Tree.png")
	if err := os.WriteFile(picture, png, 0o644); err != nil {
		t.Fatal(err)
	}
	d.picked = picture
	if got := imports("import.choose", nil); got.Kind != "picture" || got.File != "images/my-tree.png" || got.Name != "my-tree.png" {
		t.Errorf("a picture gave %+v", got)
	}
	dropped := object{"game": "Hall", "folder": "images", "name": "my tree.jpg", "data": png}
	if got := imports("import.drop", dropped); got.Kind != "picture" || got.Taken != "my-tree.png" || got.Free != "my-tree-2.png" {
		t.Errorf("the second picture gave %+v", got)
	}
	if got := settle("both"); got.File != "images/my-tree-2.png" {
		t.Errorf("both gave %+v", got)
	}
	imports("import.drop", dropped)
	if got := settle("replace"); got.File != "images/my-tree.png" {
		t.Errorf("replace gave %+v", got)
	}
	d.screens.dropped = []string{picture}
	d.do("import.dropped", nil, &names)
	if got := imports("import.take", object{"game": "Hall", "folder": "images", "at": 0}); got.Taken != "my-tree.png" {
		t.Errorf("one that was dropped gave %+v", got)
	}
	settle("cancel")
	if all, _ := filepath.Glob(filepath.Join(d.places.Games, "Hall", "images", "*")); len(all) != 2 {
		t.Errorf("the game's images are %v", all)
	}
	// What is dropped goes in the folder it is dropped on, whatever it is, and
	// one that waits still does.
	dropped["folder"] = ""
	if got := imports("import.drop", dropped); got.File != "my-tree.png" {
		t.Errorf("a picture on the game's own folder gave %+v", got)
	}
	dropped["folder"] = "addons"
	if got := imports("import.drop", dropped); got.File != "addons/my-tree.png" {
		t.Errorf("a picture on a folder gave %+v", got)
	}
	imports("import.drop", dropped)
	if got := settle("both"); got.File != "addons/my-tree-2.png" {
		t.Errorf("both, on a folder, gave %+v", got)
	}
	d.screens.dropped = []string{file}
	d.do("import.dropped", nil, &names)
	if got := imports("import.take", object{"game": "Hall", "folder": "images", "at": 0}); got.File != "images/sword.addon" {
		t.Errorf("an addon on a folder gave %+v", got)
	}
	dropped["folder"] = "gone"
	d.refuses("import.drop", dropped, "isn't there any more")
	d.refuses("import.drop", object{"game": "Hall", "name": "drawn.svg", "data": []byte("<svg/>")}, "isn't an addon or a picture")
	d.refuses("import.drop", object{"game": "Other", "name": "tree.png", "data": png}, "No game is open.")
	var shown struct{ Entries []struct{ Path, Kind string } }
	d.do("files.list", nil, &shown)
	found := false
	for _, each := range shown.Entries {
		found = found || (each.Path == "images/my-tree.png" && each.Kind == "picture")
	}
	if !found {
		t.Errorf("the list has no picture: %+v", shown.Entries)
	}

	// One that waits isn't for another game.
	imports("import.drop", drop)
	d.do("games.new", object{"name": "Next"}, nil)
	d.refuses("import.settle", object{"how": "both"}, "isn't there")
	if _, err := os.Stat(filepath.Join(d.places.Games, "Next", "addons")); err == nil {
		t.Error("the next game has it")
	}
}

package studio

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
	if err := to.AddFS(os.DirFS("../../node_modules/@splatlabsgames/addon-format/examples/sword")); err != nil {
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
	drop := object{"game": "Hall", "name": "sword.addon", "data": data}
	d.refuses("addons.choose", nil, "No game is open.")
	d.refuses("addons.drop", drop, "No game is open.")
	d.game("Hall", hall)

	imports := func(name string, payload any) (got imported) {
		t.Helper()
		d.do(name, payload, &got)
		return got
	}
	if got := imports("addons.choose", nil); !got.Cancelled {
		t.Errorf("with no file it gave %+v", got)
	}
	d.picked = file
	if got := imports("addons.choose", nil); got.Folder != "addons/sword" || got.Name == "" {
		t.Errorf("it gave %+v", got)
	}
	settle := func(how string) imported { return imports("addons.settle", object{"how": how}) }
	for _, test := range []struct{ how, folder string }{{"cancel", ""}, {"both", "addons/sword-2"}, {"replace", "addons/sword"}} {
		got := imports("addons.drop", drop)
		if got.Taken != "sword" || !strings.HasPrefix(got.Free, "sword-") || got.Folder != "" {
			t.Errorf("the second one gave %+v", got)
		}
		if got := settle(test.how); got.Folder != test.folder || got.Cancelled != (test.folder == "") {
			t.Errorf("%s gave %+v", test.how, got)
		}
		d.refuses("addons.settle", object{"how": "both"}, "isn't there")
	}
	if old, _ := filepath.Glob(filepath.Join(d.places.Games, ".trash", "*", "addons", "sword", "addon.json")); len(old) != 1 {
		t.Errorf("the trash has %v", old)
	}
	if all, _ := filepath.Glob(filepath.Join(d.places.Games, "Hall", "addons", "*")); len(all) != 2 {
		t.Errorf("the game has %v", all)
	}

	d.refuses("addons.drop", object{"game": "Hall", "name": "sword.png", "data": data}, ".addon")
	d.refuses("addons.drop", object{"game": "Hall", "name": "sword.addon", "data": data[:50]}, "can't be opened")
	d.refuses("addons.drop", object{"game": "Hall", "name": "sword.addon", "data": "?"}, "isn't there")
	d.refuses("addons.drop", object{"game": "Other", "name": "sword.addon", "data": data}, "No game is open.")

	// Where the page gets no files, it gets their names.
	d.screens.dropped = []string{"/no/such/hero.addon", file}
	var names []string
	d.do("addons.dropped", nil, &names)
	if strings.Join(names, " ") != "hero.addon Sword.addon" {
		t.Errorf("the names are %q", names)
	}
	take := func(at int) object { return object{"game": "Hall", "at": at} }
	d.refuses("addons.take", take(0), "no file called")
	if got := imports("addons.take", take(1)); got.Taken != "sword" {
		t.Errorf("it gave %+v", got)
	}
	settle("cancel")
	for _, at := range []int{-1, 0, 1, 2} {
		d.refuses("addons.take", take(at), "isn't there")
	}
	d.refuses("addons.take", object{"game": "Other", "at": 1}, "No game is open.")

	// One that waits isn't for another game.
	imports("addons.drop", drop)
	d.do("games.new", object{"name": "Next"}, nil)
	d.refuses("addons.settle", object{"how": "both"}, "isn't there")
	if _, err := os.Stat(filepath.Join(d.places.Games, "Next", "addons")); err == nil {
		t.Error("the next game has it")
	}
}

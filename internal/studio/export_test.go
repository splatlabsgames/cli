package studio

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestExport(t *testing.T) {
	d := starts(t)
	d.refuses("export.choose", object{"path": "tree.png"}, "No game is open.")
	d.game("Hall", hall)
	game, out := filepath.Join(d.places.Games, "Hall"), filepath.Join(t.TempDir(), "Out")
	os.Mkdir(out, 0o755)
	png, data := []byte("\x89PNG\r\n\x1a\n and the rest"), sword(t)
	for name, data := range map[string][]byte{"tree.png": png, "sword.addon": data, "bad/addon.json": []byte("{}")} {
		os.MkdirAll(filepath.Dir(filepath.Join(game, name)), 0o755)
		if err := os.WriteFile(filepath.Join(game, name), data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.CopyFS(filepath.Join(game, "levels", "hall", "My Sword"), os.DirFS("../../node_modules/@splatlabsgames/addon-format/examples/sword")); err != nil {
		t.Fatal(err)
	}
	exports := func(path string) (got exported) {
		t.Helper()
		d.do("export.choose", object{"path": path}, &got)
		return got
	}
	wrote := func(name string) []byte {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(out, name))
		if err != nil {
			t.Error(err)
		}
		return data
	}

	if got := exports("tree.png"); !got.Cancelled || d.offered != "tree.png" {
		t.Errorf("with no place it gave %+v, and offered %q", got, d.offered)
	}
	// An ending that is left out is added.
	for _, test := range []struct {
		path, offered, saved, name string
		data                       []byte
	}{
		{"tree.png", "tree.png", "tree.png", "tree.png", png},
		{"tree.png", "tree.png", "My Oak", "My Oak.png", png},
		{"sword.addon", "sword.addon", "sword.ADDON", "sword.ADDON", data},
	} {
		d.saved = filepath.Join(out, test.saved)
		if got := exports(test.path); got != (exported{Name: test.name, Folder: "Out"}) || d.offered != test.offered {
			t.Errorf("%s gave %+v, and offered %q", test.path, got, d.offered)
		}
		if !bytes.Equal(wrote(test.name), test.data) {
			t.Errorf("%s isn't the same any more", test.name)
		}
	}
	d.saved = filepath.Join(out, "My Oak")
	d.refuses("export.choose", object{"path": "sword.addon/addon.json"}, "isn't a folder")
	d.refuses("export.choose", object{"path": "tree.png"}, "There is a My Oak.png there already.")

	// A folder is packed, and what comes of it can be imported.
	d.saved = filepath.Join(out, "packed.addon")
	if got := exports("levels/hall/My Sword"); got.Name != "packed.addon" || d.offered != "my-sword.addon" {
		t.Errorf("a folder gave %+v, and offered %q", got, d.offered)
	}
	d.picked = d.saved
	var got imported
	d.do("import.choose", nil, &got)
	if got.File != "addons/packed.addon" || got.Name != "Sword" {
		t.Errorf("it was imported as %+v", got)
	}

	// One that can't be used is refused before a place is asked for.
	d.offered = ""
	d.refuses("export.choose", object{"path": "bad"}, "That addon can't be used.")
	d.refuses("export.choose", object{"path": "levels/hall"}, "no addon.json")
	if d.offered != "" {
		t.Errorf("it offered %q", d.offered)
	}
	if reply := d.ask("export.choose", object{"path": "game.splatscript"}); reply.OK || !strings.Contains(reply.Why, "Only addons") {
		t.Errorf("a script gave %+v", reply)
	}
}

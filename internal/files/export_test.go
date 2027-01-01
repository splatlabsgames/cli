package files

import (
	"archive/zip"
	"bytes"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

const examples = "../../node_modules/@splatlabsgames/addon-format/examples"

func TestExportFiles(t *testing.T) {
	data := string(packed(t, [2]string{"addon.json", "{}"}))
	big := somePNG + strings.Repeat("a", mostShown)
	all := map[string]string{
		"images/Tree.PNG": somePNG, "big.png": big, "drawn.svg": "<svg/>",
		"levels/den/gnome.addon": data, "broken.addon": "not a zip", "notes.txt": "a", "other.mp3": "a",
	}
	_, game := editing(t, all)
	for _, name := range []string{"images/Tree.PNG", "big.png", "drawn.svg", "levels/den/gnome.addon", "broken.addon"} {
		got, err := game.Export(name)
		if err != nil || got.Addon != nil || string(got.Data) != all[name] {
			t.Errorf("%s gave %v", name, err)
		}
	}
	linkTo(t, filepath.Join(game.Path(), "big.png"), filepath.Join(game.Path(), "link.png"))
	for name, has := range map[string]string{
		"notes.txt": "Only addons and pictures", "game.splatscript": "Only addons and pictures", "other.mp3": "can't be used",
		"images": "no addon.json", "none.png": "isn't there", "link.png": "is a link", "../Cellar/big.png": "can't be used",
		"/etc/passwd": "can't be used", "": "can't be used", "levels/den/gnome.addon/addon.json": "isn't a folder",
	} {
		if got, err := game.Export(name); err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("%q gave %+v, %v, and not %q", name, got, err, has)
		}
	}
}

// example is an addon of the format's own, as the files of a folder in a game.
func example(t *testing.T, name, folder string) map[string]string {
	t.Helper()
	files := map[string]string{}
	entries, err := os.ReadDir(filepath.Join(examples, name))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		data, err := os.ReadFile(filepath.Join(examples, name, entry.Name()))
		if err != nil {
			t.Fatal(err)
		}
		files[folder+"/"+entry.Name()] = string(data)
	}
	return files
}

func TestExportFolder(t *testing.T) {
	files := example(t, "guards", "addons/My Guards")
	json := files["addons/My Guards/addon.json"]
	maps.Copy(files, map[string]string{
		"addons/My Guards/.hidden.png": "?", "addons/My Guards/Notes.txt": "?", "addons/My Guards/art.psd": "?",
		"addons/My Guards/deep/a.png": "?",
	})
	_, game := editing(t, files)
	exports := func() *Addon {
		t.Helper()
		got, err := game.Export("addons/My Guards")
		if err != nil || got.Addon == nil {
			t.Fatalf("it gave %+v, %v", got, err)
		}
		return got.Addon
	}
	given := exports()
	if given.FileName() != "my-guards.addon" || string(given.json) != json || len(given.files) != 1 {
		t.Errorf("it is %s with %d files:\n%s", given.FileName(), len(given.files), given.json)
	}
	data, err := given.Pack()
	if err != nil {
		t.Fatal(err)
	}
	from, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, each := range from.File {
		names = append(names, each.Name)
		if each.Method != zip.Store || each.Modified.Year() < 2000 {
			t.Errorf("%s is squeezed, or of %s", each.Name, each.Modified)
		}
	}
	if !slices.Equal(names, []string{"my-guards/addon.json", "my-guards/guards.splatscript"}) {
		t.Errorf("it has %q", names)
	}
	read, err := ReadAddon("x.addon", data)
	if err != nil || string(read.json) != json || !maps.EqualFunc(read.files, given.files, bytes.Equal) {
		t.Errorf("it was read as %+v, %v", read, err)
	}

	// A script of it was changed since.
	put(t, game.Path(), map[string]string{"addons/My Guards/guards.splatscript": "log \"new\"\n"})
	if given = exports(); string(given.json) == json {
		t.Error("the list of files is the old one")
	}
	if err := given.Keep([]string{"guards.splatscript"}); err != nil {
		t.Errorf("the new one doesn't fit its list: %v", err)
	}
	before, _, _ := strings.Cut(json, `"files"`)
	if !strings.HasPrefix(string(given.json), before) {
		t.Errorf("the rest was changed too:\n%s", given.json)
	}
}

func TestRelist(t *testing.T) {
	sum := "559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd"
	entry := "{\n      \"bytes\": 1,\n      \"sha256\": \"" + sum + "\"\n    }"
	for json, want := range map[string]string{
		`{"b": 1.0, "files": {"a.png": {"bytes":2}}  , "a":"<é>"}`: "{\"b\": 1.0, \"files\": {\n    \"a.png\": " + entry + "\n  }  , \"a\":\"<é>\"}",
		`{"files":{"a.png":{"bytes":1,"sha256":"` + sum + `"}}}`:   "",
		`{"files":{"gone.png":{"bytes":1}}}`:                       "",
		`{"name":"files", "in":{"files":{"a.png":1}}}`:             "",
		`{"files":null}`: "",
		`{"files":[1]}`:  "",
		`{"files":{`:     "",
		`[]`:             "",
		``:               "",
	} {
		a := &Addon{json: []byte(json), files: map[string][]byte{"a.png": []byte("A")}}
		if want == "" {
			want = json
		}
		if a.relist(); string(a.json) != want {
			t.Errorf("%s is now\n%s", json, a.json)
		}
	}
}

func TestExportFolderRefuses(t *testing.T) {
	many := map[string]string{"addon.json": "{}"}
	for at := range mostAddonFiles + 1 {
		many[fmt.Sprintf("%d.png", at)] = ""
	}
	for _, test := range []struct {
		files map[string]string
		has   string
	}{
		{map[string]string{"a.png": ""}, "no addon.json"},
		{map[string]string{"addon.json": "\xff"}, "plain text"},
		{map[string]string{"addon.json": strings.Repeat(" ", mostManifest+1)}, "addon.json is too big"},
		{map[string]string{"addon.json": "{}", "a.png": strings.Repeat("a", mostAddonFile+1)}, "a.png is too big"},
		{many, "too big"},
	} {
		files := map[string]string{}
		for name, text := range test.files {
			files["hero/"+name] = text
		}
		_, game := editing(t, files)
		if _, err := game.Export("hero"); err == nil || !strings.Contains(err.Error(), test.has) {
			t.Errorf("it gave %v, and not %q", err, test.has)
		}
	}
}

func TestWriteOut(t *testing.T) {
	folder := t.TempDir()
	file := filepath.Join(folder, "a.png")
	for _, data := range []string{"one", "two"} {
		if err := WriteOut(file, []byte(data)); err != nil {
			t.Fatal(err)
		}
		if got, _ := os.ReadFile(file); string(got) != data {
			t.Errorf("it is %q", got)
		}
	}
	os.Mkdir(filepath.Join(folder, "b.png"), 0o755)
	for name, has := range map[string]string{"b.png": "isn't a file", "none/a.png": "can't be written"} {
		if err := WriteOut(filepath.Join(folder, name), nil); err == nil || !strings.Contains(err.Error(), has) {
			t.Errorf("%s gave %v", name, err)
		}
	}
	if all, _ := os.ReadDir(folder); len(all) != 2 {
		t.Errorf("it left %v", all)
	}
}

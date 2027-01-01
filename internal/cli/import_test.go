package cli

import (
	"archive/zip"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const examples = "../../node_modules/@splatlabsgames/addon-format/examples/"

// export makes an addon's file out of an example of the format.
func export(t *testing.T, from, to string) {
	t.Helper()
	out, err := os.Create(to)
	if err != nil {
		t.Fatal(err)
	}
	defer out.Close()
	packed := zip.NewWriter(out)
	if err := packed.AddFS(os.DirFS(from)); err != nil {
		t.Fatal(err)
	}
	if err := packed.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestImport(t *testing.T) {
	from, err := filepath.Abs(examples)
	if err != nil {
		t.Fatal(err)
	}
	games(t, map[string]string{
		"pond/game.splatscript":             "when the game starts\n  say \"Hi\"\nend\n",
		"pond/levels/one/level.splatscript": "when any {Heroes} enters\n  say \"One\"\nend\n",
		"empty.addon":                       "",
	})
	export(t, from+"/baker", "baker.addon")
	export(t, from+"/pointer", "pointer.addon")
	os.Mkdir("bad", 0o755)
	os.WriteFile("bad/addon.json", []byte(`{"addon": 1, "kind": "picture"}`), 0o644)
	export(t, "bad", "bad.addon")
	baker := filepath.Join("addons", "baker")

	for _, test := range []struct {
		folder, args string
		code         int
		out, has     string
	}{
		{folder: ".", args: "import baker.addon", code: 2, has: "There is no game in this folder."},
		{folder: "pond", args: "import", code: 2, has: "import needs the name"},
		{folder: "pond", args: "import a.addon b.addon", code: 2, has: "Only one addon"},
		{folder: "pond", args: "import ../baker.addon --new", code: 2, has: "--new is only for run."},
		{folder: "pond", args: "import ../baker.addon --json", code: 2, has: "--json is only for"},
		{folder: "pond", args: "import ../baker.addon --check", code: 2, has: "--check is only for format."},
		{folder: "pond", args: "import ../baker.addon --disable files", code: 2, has: "--disable is only for"},
		{folder: "pond", args: "run --replace", code: 2, has: "--replace is only for import."},
		{folder: "pond", args: "import nope.addon", code: 2, has: "no file called nope.addon"},
		{folder: "pond", args: "import game.splatscript", code: 2, has: "has to end with .addon"},
		{folder: "pond", args: "import ../empty.addon", code: 1, has: "can't be opened"},
		{folder: "pond", args: "import ../bad.addon", code: 1, has: "bad.addon can't be used."},
		{folder: "pond", args: "import ../pointer.addon", code: 1, has: "Export the addon itself."},
		{folder: "pond", args: "import ../baker.addon", out: "Imported Baker into addons/baker.\n"},
		{folder: "pond", args: "import ../baker.addon", code: 1, has: "add --replace."},
		{folder: "pond", args: "import ../baker.addon --replace", out: "Imported Baker into addons/baker.\n"},
		{folder: "pond/levels/one", args: "import --replace ../../../baker.addon", out: "Imported Baker into ../../addons/baker.\n"},
		// It has words that only Splat Labs knows.
		{folder: "pond", args: "check " + filepath.Join(baker, "baker.splatscript"), code: 1, has: "error: "},
		{folder: "pond", args: "check", out: "No problems found.\n"},
		{folder: "pond", args: "format --check", out: "All 2 scripts are formatted.\n"},
	} {
		t.Run(test.args, func(t *testing.T) {
			t.Chdir(test.folder)
			code, out, stderr := splat(strings.Fields(test.args)...)
			if code != test.code || out != test.out || !strings.Contains(stderr, test.has) {
				t.Errorf("it gave %d, %q, %q", code, out, stderr)
			}
		})
	}
	if all, _ := filepath.Glob("pond/addons/*"); len(all) != 1 {
		t.Errorf("there are %v", all)
	}
	for _, name := range []string{"addon.json", "baker.splatscript", "stand.png", "walk.png"} {
		there(t, filepath.Join("pond", baker, name), true)
	}
}

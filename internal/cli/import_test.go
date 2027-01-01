package cli

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const examples = "../../node_modules/@splatlabsgames/addon-format/examples/"

// packAddon makes an addon's file out of an example of the format.
func packAddon(t *testing.T, from, to string) {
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
	packAddon(t, from+"/baker", "baker.addon")
	packAddon(t, from+"/pointer", "pointer.addon")
	os.Mkdir("bad", 0o755)
	os.WriteFile("bad/addon.json", []byte(`{"addon": 1, "kind": "picture"}`), 0o644)
	packAddon(t, "bad", "bad.addon")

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
		{folder: "pond", args: "run --replace", code: 2, has: "--replace is only for import and export."},
		{folder: "pond", args: "import nope.addon", code: 2, has: "no file called nope.addon"},
		{folder: "pond", args: "import game.splatscript", code: 2, has: "has to end with .addon"},
		{folder: "pond", args: "import ../empty.addon", code: 1, has: "can't be opened"},
		{folder: "pond", args: "import ../bad.addon", code: 1, has: "bad.addon can't be used."},
		{folder: "pond", args: "import ../pointer.addon", code: 1, has: "Export the addon itself."},
		{folder: "pond", args: "import ../baker.addon", out: "Imported Baker into addons/baker.addon.\n"},
		{folder: "pond", args: "import ../baker.addon", code: 1, has: "add --replace."},
		{folder: "pond", args: "import ../baker.addon --replace", out: "Imported Baker into addons/baker.addon.\n"},
		{folder: "pond/levels/one", args: "import --replace ../../../baker.addon", out: "Imported Baker into ../../addons/baker.addon.\n"},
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
	// It is the same file.
	was, err := os.ReadFile("baker.addon")
	now, wrong := os.ReadFile("pond/addons/baker.addon")
	if err != nil || wrong != nil || !bytes.Equal(was, now) {
		t.Errorf("it was %d bytes, and is %d: %v, %v", len(was), len(now), err, wrong)
	}
}

// Someone can copy an addon into a game by hand. One that is wrong is only
// told of, unless the game shows it.
func TestCopiedAddon(t *testing.T) {
	from, err := filepath.Abs(examples)
	if err != nil {
		t.Fatal(err)
	}
	games(t, map[string]string{
		"pond/game.splatscript":     "when the game starts\n  say \"Hi\"\n  exit \"Bye\", 0\nend\n",
		"pond/addons/broken.addon":  "not a zip",
		"shown/game.splatscript":    "when the game starts\n  exit \"Bye\", 0\nend\n",
		"shown/window.splatscript":  "my columns = 20\nmy rows = 10\n",
		"shown/hero.splatscript":    "my picture = \"addons/broken.addon\"\n",
		"shown/addons/broken.addon": "not a zip",
	})
	packAddon(t, from+"/baker", "pond/addons/baker.addon")
	t.Run("not shown", func(t *testing.T) {
		t.Chdir("pond")
		for _, args := range []string{"check", "run"} {
			code, out, stderr := splat(args)
			if code != 0 {
				t.Errorf("%s gave %d, %q, %q", args, code, out, stderr)
			}
			// A problem's file is shown as this system writes a path.
			if said := out + stderr; args == "check" && (!strings.Contains(said, filepath.FromSlash("addons/broken.addon")) || !strings.Contains(said, "warning") || strings.Contains(said, "baker")) {
				t.Errorf("check says %q", said)
			}
		}
	})
	t.Run("shown", func(t *testing.T) {
		t.Chdir("shown")
		if code, out, stderr := splat("check"); code != 1 || !strings.Contains(out+stderr, `The addon "addons/broken.addon" can't be used. That addon file can't be opened.`) {
			t.Errorf("it gave %d, %q, %q", code, out, stderr)
		}
	})
}

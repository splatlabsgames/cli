package cli

import (
	"archive/zip"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const saved = "Import it in your Lab on splatlabs.games to play it online.\n"

func TestExport(t *testing.T) {
	game := "when the game starts\n  say \"Hi\"\nend\n"
	games(t, map[string]string{
		"pond/game.splatscript":              game,
		"pond/levels/bank/level.splatscript": "when the level starts\n  say \"The bank.\"\nend\n",
		"pond/words.json":                    `["frog"]`,
		"pond/notes.docx":                    "x",
		"pond/.save/count.json":              "3",
		"wrong/game.splatscript":             "when the game starts\n  dance\nend\n",
		"fake/game.splatscript":              game,
		"fake/tree.png":                      "<svg/>",
		"alone.splatscript":                  start(`say "Hi"`),
	})
	above := filepath.Join("..", "pond.game")
	there := "There is a pond.game already. Write over it?\n(y/n) "
	for _, test := range []struct {
		folder, args, typed string
		code                int
		out, has            string
	}{
		{folder: ".", args: "export pond", out: "Left out: notes.docx.\nSaved pond.game. " + saved},
		// It asks before it writes over a file. With nobody to answer, it doesn't.
		// (What is typed is shown too, where it doesn't come from a terminal.)
		{folder: ".", args: "export pond", typed: "n\n", out: there + "n\n"},
		{folder: ".", args: "export pond", code: 1, out: there + "\n", has: "There is a pond.game already. To write over it, add --replace."},
		{folder: ".", args: "export pond", typed: "y\n", out: there + "y\nLeft out: notes.docx.\nSaved pond.game. " + saved},
		{folder: ".", args: "export pond --replace", out: "Left out: notes.docx.\nSaved pond.game. " + saved},
		{folder: "pond", args: "export --replace", out: "Left out: notes.docx.\nSaved " + above + ". " + saved},
		// Where -o says: a name gets the ending, and a folder gets the file.
		{folder: ".", args: "export pond -o my", out: "Left out: notes.docx.\nSaved my.game. " + saved},
		{folder: ".", args: "export -o=other.game pond", out: "Left out: notes.docx.\nSaved other.game. " + saved},
		{folder: ".", args: "export pond -o fake", out: "Left out: notes.docx.\nSaved " + filepath.Join("fake", "pond.game") + ". " + saved},
		{folder: ".", args: "export pond -o none/my.game", code: 1, has: "my.game can't be written"},
		// A game with an error makes no file.
		{folder: ".", args: "export wrong", code: 1, has: "wrong has an error, so no file was made of it."},
		{folder: ".", args: "export fake", code: 1, has: filepath.Join("fake", "tree.png") + ": error: It isn't a PNG, a JPEG or a WebP picture."},
		{folder: ".", args: "export alone.splatscript", code: 2, has: "Only a game can be exported"},
		{folder: ".", args: "export", code: 2, has: "There is no game in this folder."},
		{folder: ".", args: "export pond wrong", code: 2, has: "Only one game can be named"},
		{folder: ".", args: "export pond --json", code: 2, has: "--json is only for"},
		{folder: ".", args: "export pond --new", code: 2, has: "--new is only for run."},
		{folder: ".", args: "export pond -o", code: 2, has: "-o needs the name of a file after it."},
		{folder: ".", args: "check pond -o x", code: 2, has: "-o is only for export."},
	} {
		t.Run(test.args+" "+test.typed, func(t *testing.T) {
			t.Chdir(test.folder)
			code, out, stderr := typing(test.typed, strings.Fields(test.args)...)
			if code != test.code || out != test.out || !strings.Contains(stderr, test.has) || test.has == "" && stderr != "" {
				t.Errorf("it gave %d, %q, %q", code, out, stderr)
			}
		})
	}
	for _, none := range []string{"wrong.game", "fake.game", "alone.game", "x", "x.game"} {
		if _, err := os.Stat(none); err == nil {
			t.Errorf("there is a %s", none)
		}
	}
	// What the game wrote, and what it can't use, stay behind.
	packed, err := zip.OpenReader("pond.game")
	if err != nil {
		t.Fatal(err)
	}
	defer packed.Close()
	var names []string
	for _, each := range packed.File {
		names = append(names, each.Name)
	}
	if want := []string{".splat.json", "game.splatscript", "levels/bank/level.splatscript", "words.json"}; !reflect.DeepEqual(names, want) {
		t.Errorf("it holds %q, not %q", names, want)
	}
	about, err := packed.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	defer about.Close()
	if said, _ := io.ReadAll(about); string(said) != "{\"game\":1,\"name\":\"pond\",\"splat\":\"dev\"}\n" {
		t.Errorf("it says %q", said)
	}
}

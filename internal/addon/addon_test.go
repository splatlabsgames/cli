package addon

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
)

const examples = "../../node_modules/@splatlabsgames/addon-format/examples"

// example is one that comes with the format, as Splat Labs exports it.
func example(t *testing.T, folder string) *files.Addon {
	t.Helper()
	var out bytes.Buffer
	to := zip.NewWriter(&out)
	if err := to.AddFS(os.DirFS(folder)); err != nil {
		t.Fatal(err)
	}
	to.Close()
	given, err := files.ReadAddon(filepath.Base(folder)+files.AddonEnding, out.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	return given
}

// The same is tried in packages/game-core/test/addon.test.ts, but not in the real engine.
func TestExamples(t *testing.T) {
	all, _ := filepath.Glob(examples + "/*")
	if len(all) < 10 {
		t.Fatalf("there are only %d examples", len(all))
	}
	for _, folder := range all {
		t.Run(filepath.Base(folder), func(t *testing.T) {
			t.Parallel()
			given := example(t, folder)
			checked, err := Check(given)
			if filepath.Base(folder) == "pointer" {
				if err == nil || !strings.Contains(err.Error(), "Export the addon itself.") {
					t.Errorf("it gave %v", err)
				}
				return
			}
			if err != nil || checked.Name == "" || len(checked.Warnings) != 0 {
				t.Errorf("it gave %+v, %v", checked, err)
			}
		})
	}
}

// Someone may have copied an addon into a game, past Import's checks.
func TestInGame(t *testing.T) {
	at := t.TempDir()
	put := func(name string, data []byte) {
		t.Helper()
		file := filepath.Join(at, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	packed := func(folder string) []byte {
		t.Helper()
		var out bytes.Buffer
		to := zip.NewWriter(&out)
		if err := to.AddFS(os.DirFS(folder)); err != nil {
			t.Fatal(err)
		}
		to.Close()
		return out.Bytes()
	}
	put("game.splatscript", nil)
	put("addons/baker.addon", packed(examples+"/baker"))
	put("den/pointer.addon", packed(examples+"/pointer"))
	put("broken.addon", []byte("not a zip"))
	// Its picture is gone, which only a whole check finds.
	words, err := os.ReadFile(examples + "/baker/addon.json")
	if err != nil {
		t.Fatal(err)
	}
	put("../half/addon.json", words)
	put("half.addon", packed(filepath.Join(at, "..", "half")))

	game, err := files.OpenGame(at)
	if err != nil {
		t.Fatal(err)
	}
	defer game.Close()
	looks, err := game.Looks()
	if err != nil {
		t.Fatal(err)
	}
	host, err := engine.New()
	if err != nil {
		t.Fatal(err)
	}
	defer host.Close()
	said := map[string]string{}
	for _, problem := range InGame(host, game, &engine.Folder{Addons: looks.Addons, Broken: looks.Broken}) {
		if problem.Path == nil || problem.Severity != "warning" || problem.Code == "" {
			t.Fatalf("it gave %+v", problem)
		}
		said[*problem.Path] += problem.Message
	}
	if len(said) != 3 || !strings.Contains(said["broken.addon"], "can't be opened") || !strings.Contains(said["den/pointer.addon"], "Export the addon itself.") || said["half.addon"] == "" {
		t.Errorf("it says %q", said)
	}
}

func TestWrongSaysAFew(t *testing.T) {
	wrong := Wrong{{Message: "A."}, {Message: "B."}, {Message: "C."}, {Message: "D."}, {Message: "E."}}
	if said := wrong.Error(); said != "That addon can't be used. A. B. C. And 2 more." {
		t.Errorf("it says %q", said)
	}
	if said := wrong[:1].Error(); said != "That addon can't be used. A." {
		t.Errorf("it says %q", said)
	}
}

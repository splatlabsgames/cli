package addon

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/splatlabsgames/cli/internal/files"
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

// The same is tried in host/test/addon.test.ts, but not in the real engine.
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

func TestWrongSaysAFew(t *testing.T) {
	wrong := Wrong{{Message: "A."}, {Message: "B."}, {Message: "C."}, {Message: "D."}, {Message: "E."}}
	if said := wrong.Error(); said != "That addon can't be used. A. B. C. And 2 more." {
		t.Errorf("it says %q", said)
	}
	if said := wrong[:1].Error(); said != "That addon can't be used. A." {
		t.Errorf("it says %q", said)
	}
}

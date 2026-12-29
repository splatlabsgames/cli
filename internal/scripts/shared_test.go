package scripts

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/files"
)

// The tests in tests/, which host runs too. tests/README.md
// says what is in one.

const shared = "../../tests"

type printed struct {
	Text    string   `json:"text"`
	Seconds *float64 `json:"seconds"`
}

type sharedTest struct {
	About    string            `json:"about"`
	Seconds  float64           `json:"seconds"`
	Disable  []string          `json:"disable"`
	Seed     *int32            `json:"seed"`
	Problems []string          `json:"problems"`
	Prints   []printed         `json:"prints"`
	Notes    []printed         `json:"notes"`
	Over     *engine.Over      `json:"over"`
	Saved    map[string]string `json:"saved"`
}

func TestShared(t *testing.T) {
	ran := 0
	err := filepath.WalkDir(shared, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.Name() != "test.json" {
			return err
		}
		ran++
		folder := filepath.Dir(path)
		name, _ := filepath.Rel(shared, folder)
		t.Run(filepath.ToSlash(name), func(t *testing.T) {
			t.Parallel()
			data, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			var wanted sharedTest
			if err := json.Unmarshal(data, &wanted); err != nil {
				t.Fatal(err)
			}
			// A copy, as a script may write in its folder.
			game := t.TempDir()
			if err := os.CopyFS(game, os.DirFS(folder)); err != nil {
				t.Fatal(err)
			}
			playShared(t, filepath.Join(game, "main.splatscript"), wanted)
			if saved := savedIn(t, game); !reflect.DeepEqual(saved, wanted.Saved) {
				t.Errorf("saved\n got %q\nwant %q", saved, wanted.Saved)
			}
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if ran < 20 {
		t.Fatalf("only %d tests were found", ran)
	}
}

func playShared(t *testing.T, path string, wanted sharedTest) {
	seed := int32(1)
	if wanted.Seed != nil {
		seed = *wanted.Seed
	}
	script, err := Open(path, wanted.Disable, seed)
	if err != nil {
		t.Fatal(err)
	}
	defer script.Close()
	host, err := engine.New()
	if err != nil {
		t.Fatal(err)
	}
	defer host.Close()

	checked, err := script.Send(host.Check)
	if err != nil {
		t.Fatal(err)
	}
	var problems []string
	for _, problem := range script.Real(checked.Problems) {
		problems = append(problems, fmt.Sprintf("%s:%d %s %s", problem.Script, problem.Line, problem.Severity, problem.Code))
	}
	if !reflect.DeepEqual(problems, wanted.Problems) {
		t.Errorf("problems\n got %q\nwant %q", problems, wanted.Problems)
	}

	started, err := script.Send(host.Start)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string][]string{}
	var over *engine.Over
	if started.Is != engine.Refused {
		var came []engine.FileAnswer
		ticks := int(wanted.Seconds * TicksPerSecond)
		for tick := 0; tick < ticks && over == nil; tick++ {
			answer, err := host.GoOn(1, time.Unix(0, 0), came)
			if err != nil {
				t.Fatal(err)
			}
			for _, line := range answer.Lines {
				at := ""
				if want := wanted.of(line.Kind); len(got[line.Kind]) < len(want) && want[len(got[line.Kind])].Seconds != nil {
					at = fmt.Sprintf("%gs ", float64(tick)/TicksPerSecond)
				}
				got[line.Kind] = append(got[line.Kind], at+line.Text)
			}
			came = script.Files(answer.Files)
			over = answer.Over
		}
	}
	for _, kind := range []string{"out", "note"} {
		var want []string
		for _, line := range wanted.of(kind) {
			at := ""
			if line.Seconds != nil {
				at = fmt.Sprintf("%gs ", *line.Seconds)
			}
			want = append(want, at+line.Text)
		}
		if !reflect.DeepEqual(got[kind], want) {
			t.Errorf("%s\n got %q\nwant %q", kind, strings.Join(got[kind], "\n"), strings.Join(want, "\n"))
		}
	}
	if !reflect.DeepEqual(over, wanted.Over) {
		t.Errorf("over\n got %+v\nwant %+v", over, wanted.Over)
	}
}

// savedIn is what a game has written, by name.
func savedIn(t *testing.T, game string) map[string]string {
	var saved map[string]string
	root := filepath.Join(game, files.Saved)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := os.ReadFile(path)
		if saved == nil {
			saved = map[string]string{}
		}
		name, _ := filepath.Rel(root, path)
		saved[filepath.ToSlash(name)] = string(data)
		return err
	})
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	return saved
}

func (s sharedTest) of(kind string) []printed {
	if kind == "out" {
		return s.Prints
	}
	return s.Notes
}

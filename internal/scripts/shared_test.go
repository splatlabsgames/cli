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
)

// The tests in tests/, which host runs too. tests/README.md
// says what is in one.

const shared = "../../tests"

type printed struct {
	Text    string   `json:"text"`
	Seconds *float64 `json:"seconds"`
}

type sharedTest struct {
	About    string       `json:"about"`
	Seconds  float64      `json:"seconds"`
	Disable  []string     `json:"disable"`
	Seed     *int32       `json:"seed"`
	Problems []string     `json:"problems"`
	Prints   []printed    `json:"prints"`
	Notes    []printed    `json:"notes"`
	Over     *engine.Over `json:"over"`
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
			playShared(t, filepath.Join(folder, "main.splatscript"), wanted)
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
	for _, problem := range checked.Problems {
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
		ticks := int(wanted.Seconds * TicksPerSecond)
		for tick := 0; tick < ticks && over == nil; tick++ {
			answer, err := host.GoOn(1, time.Unix(0, 0))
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

func (s sharedTest) of(kind string) []printed {
	if kind == "out" {
		return s.Prints
	}
	return s.Notes
}

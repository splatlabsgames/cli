package scripts

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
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
	Folder   string            `json:"folder"`
	Seconds  float64           `json:"seconds"`
	Disable  []string          `json:"disable"`
	Seed     *int32            `json:"seed"`
	Answers  []string          `json:"answers"`
	Level    string            `json:"level"`
	Debug    bool              `json:"debug"`
	Test     bool              `json:"test"`
	Only     []string          `json:"only"`
	Tested   []engine.Tested   `json:"tested"`
	Problems []string          `json:"problems"`
	Prints   []printed         `json:"prints"`
	Cries    []printed         `json:"cries"`
	Notes    []printed         `json:"notes"`
	Cursor   *engine.Cursor    `json:"cursor"`
	Over     *engine.Over      `json:"over"`
	Saved    map[string]string `json:"saved"`
	Window   *engine.Mode      `json:"window"`
	Frames   []engine.Frame    `json:"frames"`
	Places   []engine.Place    `json:"places"`
	Happens  []happens         `json:"happens"`
	Thinks   float64           `json:"thinks"`
}

// happens is something that happens to a game's window, at so many seconds:
// it has opened, it says where it is now, or the player closes it.
type happens struct {
	At      float64       `json:"at"`
	Opened  bool          `json:"opened"`
	Window  *engine.Place `json:"window"`
	Closing bool          `json:"closing"`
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
			if err := os.CopyFS(game, os.DirFS(filepath.Join(folder, filepath.FromSlash(wanted.Folder)))); err != nil {
				t.Fatal(err)
			}
			// What someone wrote by playing an example isn't part of the test.
			if err := os.RemoveAll(filepath.Join(game, files.Saved)); err != nil {
				t.Fatal(err)
			}
			// A folder without that script is a whole game.
			played := filepath.Join(game, "main.splatscript")
			if _, err := os.Stat(played); err != nil {
				played = game
			}
			playShared(t, played, wanted)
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
	script, err := Open(path, wanted.Disable)
	if err != nil {
		t.Fatal(err)
	}
	defer script.Close()
	script.Start.Seed = seed
	script.Start.Level = wanted.Level
	script.Start.Debug = wanted.Debug
	script.Start.Only = wanted.Only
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
		where := problem.Script
		if problem.Path != nil {
			where = *problem.Path
		}
		problems = append(problems, fmt.Sprintf("%s:%d %s %s", where, problem.Line, problem.Severity, problem.Code))
	}
	if !reflect.DeepEqual(problems, wanted.Problems) {
		t.Errorf("problems\n got %q\nwant %q", problems, wanted.Problems)
	}

	begin := host.Start
	if wanted.Test {
		// As "splat test" runs it, and not played.
		begin = host.Test
	}
	started, err := script.Send(begin)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(started.Window, wanted.Window) {
		t.Errorf("window\n got %+v\nwant %+v", started.Window, wanted.Window)
	}
	got := map[string][]string{}
	var frames []engine.Frame
	var places []engine.Place
	var over *engine.Over
	var tested []engine.Tested
	if started.Is != engine.Refused {
		var turn engine.Turn
		answers := wanted.Answers
		ticks := int(wanted.Seconds * TicksPerSecond)
		// thinking is the ticks until the player has typed an answer, while
		// one is asked: under 0 when none is.
		thinking := -1
		// The window is open, and then closed: as the program does it.
		open, closing := false, false
		for tick := 0; tick < ticks; tick++ {
			for _, now := range wanted.Happens {
				if int(math.Round(now.At*TicksPerSecond)) != tick {
					continue
				}
				if now.Window != nil {
					turn.Window = now.Window
				}
				turn.Opened = turn.Opened || now.Opened
				open = open || now.Opened
				closing = closing || open && now.Closing
			}
			if closing {
				turn = engine.Turn{Files: turn.Files, Closing: true}
			}
			turn.Ticks, turn.Now = 1, time.Unix(0, 0)
			if tick == 0 {
				// Looked at once: after that the host goes by what it shows.
				turn.Cursor = wanted.Cursor
			}
			answer, err := host.GoOn(turn)
			if err != nil {
				t.Fatal(err)
			}
			for _, line := range answer.Lines {
				switch {
				case line.Kind == "clear":
					line = engine.Line{Kind: "out", Text: "(the screen is cleared)"}
				case line.Kind == "cursor" && line.Column != nil:
					line = engine.Line{Kind: "out", Text: fmt.Sprintf("(the cursor goes to column %d)", *line.Column)}
				case line.Kind == "cursor" && line.Row != nil:
					line = engine.Line{Kind: "out", Text: fmt.Sprintf("(the cursor goes to row %d)", *line.Row)}
				}
				if line.Parts != nil {
					line.Text = tagged(line.Parts)
				}
				at := ""
				if want := wanted.of(line.Kind); len(got[line.Kind]) < len(want) && want[len(got[line.Kind])].Seconds != nil {
					at = fmt.Sprintf("%gs ", float64(tick)/TicksPerSecond)
				}
				got[line.Kind] = append(got[line.Kind], at+line.Text)
			}
			if answer.Tested != nil {
				tested = append(tested, *answer.Tested)
			}
			if answer.Frame != nil {
				frames = append(frames, *answer.Frame)
			}
			if answer.Place != nil {
				places = append(places, *answer.Place)
			}
			turn = engine.Turn{Files: script.Files(answer.Files)}
			if closing {
				if answer.Closed {
					break
				}
				continue
			}
			over = answer.Over
			stops := over != nil || answer.Stop
			if !stops && answer.Ask != nil {
				if thinking < 0 {
					thinking = int(math.Round(wanted.Thinks * TicksPerSecond))
				}
				if thinking > 0 {
					thinking--
					continue
				}
				thinking = -1
				if len(answers) == 0 {
					stops = true
				} else {
					turn.Typed, answers = &answers[0], answers[1:]
				}
			}
			// A window that is open is closed when the game stops, however
			// it does.
			if stops && open {
				closing = true
			} else if stops {
				break
			}
		}
	}
	for _, kind := range []string{"out", "cry", "note"} {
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
	if !reflect.DeepEqual(tested, wanted.Tested) {
		got, _ := json.Marshal(tested)
		want, _ := json.Marshal(wanted.Tested)
		t.Errorf("tested\n got %s\nwant %s", got, want)
	}
	if !reflect.DeepEqual(frames, wanted.Frames) {
		t.Errorf("frames\n got %+v\nwant %+v", frames, wanted.Frames)
	}
	// (A place is compared as it is written: its numbers are pointed to.)
	gotPlaces, _ := json.Marshal(places)
	wantPlaces, _ := json.Marshal(wanted.Places)
	if len(places)+len(wanted.Places) > 0 && string(gotPlaces) != string(wantPlaces) {
		t.Errorf("places\n got %s\nwant %s", gotPlaces, wantPlaces)
	}
}

// tagged is a line with its colors as tests have them: "<red>Hello!</red>".
func tagged(parts []engine.Part) string {
	text := ""
	for _, part := range parts {
		if part.Color == "" {
			text += part.Text
		} else {
			text += "<" + part.Color + ">" + part.Text + "</" + part.Color + ">"
		}
	}
	return text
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
	switch kind {
	case "out":
		return s.Prints
	case "cry":
		return s.Cries
	}
	return s.Notes
}

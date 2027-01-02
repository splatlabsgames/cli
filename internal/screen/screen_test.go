package screen

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"strings"
	"testing"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

func TestClean(t *testing.T) {
	for text, want := range map[string]string{
		"Hello, wörld! 🐟":              "Hello, wörld! 🐟",
		"two\nlines":                   "two\nlines",
		"a\tb":                         "a b",
		"\x1b[31mred\x1b[0m":           "[31mred[0m",
		"\x1b]0;title\x07":             "]0;title",
		"\u009b31m":                    "31m",
		"over\rwritten\b\x7f":          "overwritten",
		"abc\u202Edef\u2066ghi\u2069.": "abcdefghi.",
	} {
		if got := Clean(text); got != want {
			t.Errorf("%q gave %q, not %q", text, got, want)
		}
	}
}

// The words in tests/rules/clean.json, which the game core is held to as well
// (packages/game-core/src/clean.ts): it cleans what a page is told.
func TestSharedClean(t *testing.T) {
	data, err := os.ReadFile("../../tests/rules/clean.json")
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Texts []struct{ Text, Clean string }
	}
	if err := json.Unmarshal(data, &shared); err != nil {
		t.Fatal(err)
	}
	if len(shared.Texts) < 8 {
		t.Fatalf("there are only %d texts", len(shared.Texts))
	}
	for _, each := range shared.Texts {
		if got := Clean(each.Text); got != each.Clean {
			t.Errorf("%q gave %q, not %q", each.Text, got, each.Clean)
		}
	}
}

func TestInOrder(t *testing.T) {
	// A terminal shows both, as one.
	var both strings.Builder
	screen := New(strings.NewReader(""), &both, &both)
	screen.Say("one")
	screen.Note("two")
	screen.Say("three")
	screen.Flush()
	if got := both.String(); got != "one\ntwo\nthree\n" {
		t.Errorf("got %q", got)
	}
}

type closed struct{}

func (closed) Write([]byte) (int, error) { return 0, errors.New("closed") }

func TestNobodyReads(t *testing.T) {
	screen := New(strings.NewReader(""), closed{}, closed{})
	screen.Say("one")
	if screen.Flush() {
		t.Error("it didn't notice")
	}
}

func TestAsk(t *testing.T) {
	var out strings.Builder
	long := strings.Repeat("a", mostTyped+5000)
	screen := New(strings.NewReader("one\r\n\x1b[31mtwo\xff\n\n"+long+"\nlast"), &out, &out)
	never := make(chan struct{})
	for _, want := range []string{"one", "\x1b[31mtwo", "", long[:mostTyped], "last"} {
		if line, ok := screen.Ask("> ", never); !ok || line != want {
			t.Fatalf("got %.20q, %v, not %.20q", line, ok, want)
		}
	}
	for range 2 {
		if _, ok := screen.Ask("> ", never); ok {
			t.Error("there was one more")
		}
	}
	screen.Flush()
	// Nobody saw these being typed, so they are shown, but not as commands.
	if got := out.String(); !strings.HasPrefix(got, "> one\n> [31mtwo\n> \n> aaa") || !strings.HasSuffix(got, "> last\n> \n> \n") {
		t.Errorf("got %.60q", got)
	}
}

func TestAskStops(t *testing.T) {
	reads, writes := io.Pipe()
	defer writes.Close()
	stop := make(chan struct{})
	close(stop)
	if _, ok := New(reads, io.Discard, io.Discard).Ask("> ", stop); ok {
		t.Error("it had an answer")
	}
}

// What is written while an answer is waited for goes above the prompt, which
// is written again under it.
func TestPrompt(t *testing.T) {
	reads, writes := io.Pipe()
	defer writes.Close()
	var out strings.Builder
	screen := New(reads, &out, &out)
	never := make(chan struct{})
	screen.Prompt("> ")
	if _, _, came := screen.Answer(0, never); came {
		t.Fatal("an answer came before one was typed")
	}
	screen.Say("The window is open.")
	screen.Note("A remark.")
	go io.WriteString(writes, "yes\n")
	line, ok, came := screen.Answer(-1, never)
	if line != "yes" || !ok || !came {
		t.Fatalf("got %q, %v, %v", line, ok, came)
	}
	screen.Say("Then this.")
	screen.Prompt("> ")
	screen.Unask()
	screen.Unask()
	screen.Say("And no prompt.")
	screen.Flush()
	want := "> \nThe window is open.\n> \nA remark.\n> yes\nThen this.\n> \nAnd no prompt.\n"
	if got := out.String(); got != want {
		t.Errorf("got %q\nwant %q", got, want)
	}
}

func TestYes(t *testing.T) {
	screen := New(strings.NewReader("what\n Yes \nN\n"), io.Discard, io.Discard)
	if yes, ok := screen.Yes("Really?", nil); !yes || !ok {
		t.Error("it wasn't yes")
	}
	if yes, ok := screen.Yes("Really?", nil); yes || !ok {
		t.Error("it wasn't no")
	}
	if _, ok := screen.Yes("Really?", nil); ok {
		t.Error("it had an answer")
	}
}

func TestClearIsForTerminals(t *testing.T) {
	var out strings.Builder
	screen := New(strings.NewReader(""), &out, &out)
	screen.Clear()
	screen.Flush()
	if out.Len() > 0 {
		t.Errorf("got %q", out.String())
	}
}

func TestCry(t *testing.T) {
	var out, err strings.Builder
	screen := New(strings.NewReader(""), &out, &err)
	red := []engine.Part{{Text: "It "}, {Text: "broke", Color: "red"}}
	screen.Say("one")
	screen.Cry("It broke", nil)
	screen.Cry("It broke", red)
	// As when stderr is a terminal and stdout goes to a file.
	screen.errColors = true
	screen.Cry("It broke", red)
	screen.Cry("\x1b[2Jtwo", nil)
	screen.Flush()
	if got := out.String(); got != "one\n" {
		t.Errorf("stdout has %q", got)
	}
	if got, want := err.String(), "It broke\nIt broke\nIt \x1b[31mbroke\x1b[39m\n[2Jtwo\n"; got != want {
		t.Errorf("stderr has %q, not %q", got, want)
	}
}

func TestMoveCursor(t *testing.T) {
	var out strings.Builder
	screen := New(strings.NewReader(""), &out, &out)
	column, row, far, none := 5, 2, 123456, -3
	// What is shown goes to a file: nothing moves.
	screen.MoveCursor(&column, &row)
	screen.clears = true
	screen.MoveCursor(&column, nil)
	screen.MoveCursor(nil, &row)
	screen.MoveCursor(&far, &none)
	screen.Flush()
	if got, want := out.String(), "\x1b[5G\x1b[2d\x1b[9999G\x1b[1d"; got != want {
		t.Errorf("got %q, not %q", got, want)
	}
}

func TestCursor(t *testing.T) {
	var out strings.Builder
	screen := New(strings.NewReader("north\n"), &out, &out)
	if screen.Cursor() != nil {
		t.Error("a file has no cursor")
	}
	asked, answers := 0, true
	screen.typedHere = true
	screen.look = func() (engine.Cursor, []byte, bool) {
		asked++
		// The player was typing as it was asked.
		return engine.Cursor{Column: 3, Row: 4, Columns: 80, Rows: 24}, []byte("go "), answers
	}
	if !screen.Moved() {
		t.Error("it is asked at the start")
	}
	if cursor := screen.Cursor(); cursor == nil || cursor.Column != 3 || cursor.Row != 4 {
		t.Errorf("got %+v", cursor)
	}
	if screen.Moved() {
		t.Error("nothing was written since")
	}
	screen.Say("one")
	if !screen.Moved() {
		t.Error("a line was written since")
	}
	// What was typed in that moment comes with the next line.
	if line, ok := screen.Ask("> ", make(chan struct{})); !ok || line != "go north" {
		t.Errorf("got %q, %v", line, ok)
	}
	// A terminal that doesn't say isn't asked again.
	answers = false
	if screen.Cursor() != nil || screen.Cursor() != nil || asked != 2 {
		t.Errorf("asked %d times", asked)
	}
}

func TestCursorAnswer(t *testing.T) {
	for came, want := range map[string][4]int{
		"\x1b[12;40R":       {12, 40, 0, 8},
		"go\x1b[1;1Rnorth":  {1, 1, 2, 8},
		"\x1b[A\x1b[24;80R": {24, 80, 3, 11},
	} {
		row, column, from, to, found := cursorAnswer([]byte(came))
		if got := [4]int{row, column, from, to}; !found || got != want {
			t.Errorf("%q gave %v, %v, not %v", came, got, found, want)
		}
	}
	for _, came := range []string{"", "\x1b[12;40", "\x1b[;4R", "\x1b[A", "12;40R"} {
		if _, _, _, _, found := cursorAnswer([]byte(came)); found {
			t.Errorf("%q isn't an answer", came)
		}
	}
}

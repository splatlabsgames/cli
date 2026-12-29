package screen

import (
	"errors"
	"io"
	"strings"
	"testing"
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

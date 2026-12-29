package screen

import (
	"errors"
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
	screen := New(&both, &both)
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
	screen := New(closed{}, closed{})
	screen.Say("one")
	if screen.Flush() {
		t.Error("it didn't notice")
	}
}

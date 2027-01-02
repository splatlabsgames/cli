package screen

import (
	"strings"
	"testing"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

func TestPaint(t *testing.T) {
	for _, one := range []struct{ text, color, want string }{
		{"Red roofs!", "red", "\x1b[31mRed roofs!\x1b[39m"},
		{"plain", "", "plain"},
		{"plain", "orange", "plain"},
		{"", "red", ""},
		{"a b!", "rainbow", "\x1b[31ma \x1b[33mb!\x1b[39m"},
		// An accent of its own and the parts of an emoji stay together.
		{"e\u0301x", "rainbow", "\x1b[31me\u0301\x1b[33mx\x1b[39m"},
		{"👩‍🚀", "rainbow", "👩‍🚀"},
	} {
		if got := paint(one.text, one.color); got != one.want {
			t.Errorf("%q in %q gave %q, not %q", one.text, one.color, got, one.want)
		}
	}
	long := paint("abcdefg", "rainbow")
	if strings.Count(long, colors["red"]) != 2 {
		t.Errorf("a rainbow doesn't begin again: %q", long)
	}
}

func TestSayParts(t *testing.T) {
	// The second tries to color words by itself.
	parts := []engine.Part{{Text: "1. Talk to "}, {Text: "\x1b[7mRosa", Color: "purple"}}
	for _, one := range []struct {
		colors bool
		want   string
	}{
		{true, "1. Talk to \x1b[35m[7mRosa\x1b[39m\n"},
		{false, "1. Talk to [7mRosa\n"},
	} {
		var out strings.Builder
		screen := New(strings.NewReader(""), &out, &out)
		if screen.colors {
			t.Error("what isn't a terminal has colors")
		}
		screen.colors = one.colors
		screen.SayParts(parts)
		screen.Flush()
		if got := out.String(); got != one.want {
			t.Errorf("got %q, not %q", got, one.want)
		}
	}
}

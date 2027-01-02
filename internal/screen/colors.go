package screen

import (
	"strings"
	"unicode"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

// colors are a terminal's own, by the names scripts have for them. The
// terminal decides how each looks, so that it can be read there.
var colors = map[string]string{
	"red":    "\x1b[31m",
	"yellow": "\x1b[33m",
	"green":  "\x1b[32m",
	// The bright one: the other is too dark to read on black in many.
	"blue":   "\x1b[94m",
	"purple": "\x1b[35m",
	"cyan":   "\x1b[36m",
	"gray":   "\x1b[90m",
}

// noColor goes back to the color that words have by themselves.
const noColor = "\x1b[39m"

var rainbow = []string{"red", "yellow", "green", "cyan", "blue", "purple"}

// SayParts writes a line of the script's that has colors in it, or only its
// words where there are none.
func (s *Screen) SayParts(parts []engine.Part) {
	s.write(s.out, painted(parts, s.colors)+"\n")
}

// painted is a line's parts as they are written: each in its color, where
// there are colors.
func painted(parts []engine.Part, colors bool) string {
	var line strings.Builder
	for _, part := range parts {
		text := Clean(part.Text)
		if colors {
			text = paint(text, part.Color)
		}
		line.WriteString(text)
	}
	return line.String()
}

// paint puts clean text in a color. One there isn't leaves it as it is.
func paint(text, color string) string {
	if color == "rainbow" {
		return paintRainbow(text)
	}
	if start := colors[color]; start != "" && text != "" {
		return start + text + noColor
	}
	return text
}

// paintRainbow gives each letter and number the next color. The rest stays
// with the one before it, as an accent or a part of an emoji must.
func paintRainbow(text string) string {
	var painted strings.Builder
	next := 0
	for _, letter := range text {
		if unicode.IsLetter(letter) || unicode.IsNumber(letter) {
			painted.WriteString(colors[rainbow[next%len(rainbow)]])
			next++
		}
		painted.WriteRune(letter)
	}
	if next > 0 {
		painted.WriteString(noColor)
	}
	return painted.String()
}

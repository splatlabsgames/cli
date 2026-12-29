// Package screen writes to the terminal.
package screen

import (
	"bufio"
	"fmt"
	"io"
	"strings"
	"unicode"

	"github.com/splatlabsgames/cli/internal/engine"
)

// Screen writes what a script says to stdout, and what is wrong to stderr.
type Screen struct {
	out, err *bufio.Writer
	broken   bool
}

// New is a screen that writes to these.
func New(stdout, stderr io.Writer) *Screen {
	return &Screen{out: bufio.NewWriter(stdout), err: bufio.NewWriter(stderr)}
}

// Out writes some of the program's own words, as they are.
func (s *Screen) Out(text string) { s.write(s.out, text) }

// Say writes a line of the script's.
func (s *Screen) Say(line string) { s.write(s.out, Clean(line)+"\n") }

// Note writes a line about the script, or that goes with a failure.
func (s *Screen) Note(line string) { s.write(s.err, Clean(line)+"\n") }

// Error writes why the command can't be done.
func (s *Screen) Error(line string) { s.Note("splatscript: " + line) }

// Problem writes something that is wrong in a script, and where: in a form
// that many editors and terminals make a link of.
func (s *Screen) Problem(file string, problem engine.Problem) {
	s.Note(fmt.Sprintf("%s:%d:%d: %s: %s", file, problem.Line, problem.Start+1, problem.Severity, problem.Message))
	if problem.Suggestion != "" {
		s.Note("  Try: " + strings.TrimSpace(problem.Suggestion))
	}
}

// Flush shows all that was written. It gives false when nobody is reading
// any more, like "splatscript run counting.splatscript | head".
func (s *Screen) Flush() bool {
	if s.out.Flush() != nil || s.err.Flush() != nil {
		s.broken = true
	}
	return !s.broken
}

// write keeps the two in order, for a terminal that shows both.
func (s *Screen) write(to *bufio.Writer, text string) {
	if to == s.err {
		s.out.Flush()
	} else if s.err.Buffered() > 0 {
		s.err.Flush()
	}
	if _, err := to.WriteString(text); err != nil {
		s.broken = true
	}
}

// Clean takes out what could do more than be read: a terminal's commands,
// which could change its title or hide what it shows, and marks that make
// words read in another order than they are.
func Clean(text string) string {
	return strings.Map(func(letter rune) rune {
		switch {
		case letter == '\n':
			return letter
		case letter == '\t':
			return ' '
		case unicode.IsControl(letter), letter == '\u2028', letter == '\u2029',
			letter >= '\u202A' && letter <= '\u202E',
			letter >= '\u2066' && letter <= '\u2069':
			return -1
		}
		return letter
	}, text)
}

// Package screen writes to the terminal, and reads what is typed there.
package screen

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

// Screen writes what a script says to stdout, and what is wrong to stderr.
type Screen struct {
	in       *bufio.Reader
	out, err *bufio.Writer
	// typedHere says that a person types, and so sees it already.
	typedHere bool
	// clears says that what is shown can be taken away again.
	clears bool
	// colors says that words can have one, and errColors that those for
	// stderr can.
	colors, errColors bool
	broken            bool
	// typing is what the lines come from.
	typing *typing
	// wanted asks for the next line that is typed, and lines has it. reading
	// says that one was asked for and hasn't come.
	wanted  chan struct{}
	lines   chan typed
	reading bool
	// look asks the terminal where its cursor is. Nil when there is none to
	// ask.
	look func() (cursor engine.Cursor, typed []byte, ok bool)
	// moved says that the cursor may not be where it was at the last look.
	moved bool
	// asking says that prompt is on the last line, where an answer is waited
	// for (Prompt). What is written until it comes goes above it.
	asking bool
	prompt string
}

// typing is what is typed, with what came while the terminal was asked
// something put back in front of it.
type typing struct {
	from io.Reader
	lock sync.Mutex
	kept []byte
}

func (t *typing) Read(into []byte) (int, error) {
	t.lock.Lock()
	if len(t.kept) > 0 {
		count := copy(into, t.kept)
		t.kept = t.kept[count:]
		t.lock.Unlock()
		return count, nil
	}
	t.lock.Unlock()
	return t.from.Read(into)
}

func (t *typing) keep(typed []byte) {
	t.lock.Lock()
	t.kept = append(t.kept, typed...)
	t.lock.Unlock()
}

// New is a screen that reads and writes these.
func New(stdin io.Reader, stdout, stderr io.Writer) *Screen {
	commands := func(stream any) bool {
		return isTerminal(stream) && os.Getenv("TERM") != "dumb" && takesCommands(stream)
	}
	// See https://no-color.org.
	colors := os.Getenv("NO_COLOR") == ""
	typing := &typing{from: stdin}
	screen := &Screen{
		in:        bufio.NewReader(typing),
		out:       bufio.NewWriter(stdout),
		err:       bufio.NewWriter(stderr),
		typedHere: isTerminal(stdin),
		clears:    commands(stdout),
		colors:    colors && commands(stdout),
		errColors: colors && commands(stderr),
		typing:    typing,
		moved:     true,
	}
	if terminal, ok := stdout.(*os.File); ok && screen.clears {
		screen.look = func() (engine.Cursor, []byte, bool) { return whereCursor(terminal) }
	}
	return screen
}

func isTerminal(stream any) bool {
	file, ok := stream.(*os.File)
	if !ok {
		return false
	}
	info, err := file.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

// Out writes some of the program's own words, as they are.
func (s *Screen) Out(text string) { s.write(s.out, text) }

// Say writes a line of the script's.
func (s *Screen) Say(line string) { s.write(s.out, Clean(line)+"\n") }

// Note writes a line about the script, or that goes with a failure.
func (s *Screen) Note(line string) { s.write(s.err, Clean(line)+"\n") }

// Error writes why the command can't be done.
func (s *Screen) Error(line string) { s.Note("splat: " + line) }

// Problem writes something that is wrong in a script, and where: in a form
// that many editors and terminals make a link of.
func (s *Screen) Problem(file string, problem engine.Problem) {
	at := file
	if problem.Line > 0 {
		at = fmt.Sprintf("%s:%d:%d", file, problem.Line, problem.Start+1)
	}
	s.Note(fmt.Sprintf("%s: %s: %s", at, problem.Severity, problem.Message))
	if problem.Suggestion != "" {
		s.Note("  Try: " + strings.TrimSpace(problem.Suggestion))
	}
}

// Cry writes a line that the script wants on stderr, in its colors when
// stderr is a terminal.
func (s *Screen) Cry(text string, parts []engine.Part) {
	if parts == nil {
		parts = []engine.Part{{Text: text}}
	}
	s.write(s.err, painted(parts, s.errColors)+"\n")
}

// Clear takes away what is shown, in a terminal. In a file it stays.
func (s *Screen) Clear() {
	if s.clears {
		s.write(s.out, "\x1b[H\x1b[2J")
	}
}

// furthest is past the edge of any terminal, which stops the cursor there.
const furthest = 9999

// MoveCursor puts a terminal's cursor in a column, in a row, or both. They
// count from 1 at the top left. Nil leaves that one as it is. In a file
// nothing moves.
func (s *Screen) MoveCursor(column, row *int) {
	if !s.clears {
		return
	}
	if column != nil {
		s.write(s.out, fmt.Sprintf("\x1b[%dG", min(max(*column, 1), furthest)))
	}
	if row != nil {
		s.write(s.out, fmt.Sprintf("\x1b[%dd", min(max(*row, 1), furthest)))
	}
}

// Moved says whether anything was written or typed since Cursor looked.
func (s *Screen) Moved() bool { return s.moved }

// Cursor asks the terminal where its cursor is, after showing all that was
// written. It gives nil when what is shown doesn't go to a terminal, or the
// terminal doesn't say: then it isn't asked again. It gives nil too while a
// line is waited for, as the terminal's answer would be read as typed.
func (s *Screen) Cursor() *engine.Cursor {
	if s.look == nil || s.reading || !s.Flush() {
		return nil
	}
	cursor, typed, ok := s.look()
	// What was typed in that moment is for the next question.
	if s.typedHere {
		s.typing.keep(typed)
	}
	if !ok {
		s.look = nil
		return nil
	}
	s.moved = false
	return &cursor
}

type typed struct {
	line string
	ok   bool
}

// mostTyped is more than anyone types on a line. The rest of it is dropped.
const mostTyped = 10_000

// Ask shows a prompt and waits for a line. It gives false when there are no
// more to come, or when something else comes first, on until.
func (s *Screen) Ask(prompt string, until <-chan struct{}) (line string, ok bool) {
	s.Prompt(prompt)
	line, ok, _ = s.Answer(-1, until)
	return line, ok
}

// Prompt shows a prompt and starts to wait for a line, which Answer gives.
// What is written before the line comes goes above the prompt, which stays
// the last thing on the screen. The terminal can't be asked where its cursor
// is until the line has come.
func (s *Screen) Prompt(prompt string) {
	s.prompt = Clean(prompt)
	s.put(s.out, s.prompt)
	s.asking = true
	s.Flush()
	if s.lines == nil {
		s.lines, s.wanted = make(chan typed), make(chan struct{}, 1)
		go s.read()
	}
	// One that was asked for before and never came is still on its way.
	if !s.reading {
		s.reading = true
		s.wanted <- struct{}{}
	}
}

// Answer waits for the line that Prompt asked for, for no longer than wait,
// or for as long as it takes when wait is under 0. came is false when the
// time ran out: then it can be called again. ok is false when there are no
// more lines to come, or when something else comes first, on until.
func (s *Screen) Answer(wait time.Duration, until <-chan struct{}) (line string, ok, came bool) {
	var late <-chan time.Time
	if wait >= 0 {
		timer := time.NewTimer(wait)
		defer timer.Stop()
		late = timer.C
	}
	var given typed
	select {
	case given = <-s.lines:
		s.reading = false
	case <-until:
	case <-late:
		return "", false, false
	}
	s.asking = false
	s.moved = true
	if !given.ok {
		// The prompt is still on its line.
		s.write(s.out, "\n")
	} else if !s.typedHere {
		s.write(s.out, Clean(given.line)+"\n")
	}
	return given.line, given.ok, true
}

// Unask takes the prompt away again, when no answer is waited for after all.
// What is typed next is still there for the next Ask.
func (s *Screen) Unask() {
	if !s.asking {
		return
	}
	s.asking = false
	if s.clears {
		s.put(s.out, "\r\x1b[2K")
	} else {
		s.put(s.out, "\n")
	}
}

// read hands on each line as it is asked for. It reads only then: between
// questions nothing waits for what is typed, so the terminal can be asked
// where its cursor is.
func (s *Screen) read() {
	ended := false
	for range s.wanted {
		var next typed
		if !ended {
			next = s.next()
			ended = !next.ok
		}
		s.lines <- next
	}
}

// next is the next line there is.
func (s *Screen) next() typed {
	var line []byte
	for {
		part, more, err := s.in.ReadLine()
		if err != nil {
			return typed{}
		}
		line = append(line, part[:min(len(part), mostTyped-len(line))]...)
		if !more {
			return typed{line: strings.ToValidUTF8(string(line), ""), ok: true}
		}
	}
}

// Yes asks something to answer with yes or no. ok is false when there is no
// answer, as in Ask.
func (s *Screen) Yes(question string, until <-chan struct{}) (yes, ok bool) {
	s.Say(question)
	for {
		line, ok := s.Ask("(y/n) ", until)
		if !ok {
			return false, false
		}
		switch strings.ToLower(strings.TrimSpace(line)) {
		case "y", "yes":
			return true, true
		case "n", "no":
			return false, true
		}
		s.Say("Type y or n.")
	}
}

// Flush shows all that was written. It gives false when nobody is reading
// any more, like "splat run counting.splatscript | head".
func (s *Screen) Flush() bool {
	if s.out.Flush() != nil || s.err.Flush() != nil {
		s.broken = true
	}
	return !s.broken
}

// write writes some text. While an answer is waited for, it goes above the
// prompt: in a terminal the prompt's line is taken away and written again
// under it, with nothing of what was typed so far, which the terminal still
// has. Anywhere else the prompt stays where it was written.
func (s *Screen) write(to *bufio.Writer, text string) {
	if !s.asking {
		s.put(to, text)
		return
	}
	if s.clears {
		s.put(s.out, "\r\x1b[2K")
	} else {
		s.put(s.out, "\n")
	}
	s.put(to, text)
	s.put(s.out, s.prompt)
}

// put keeps the two in order, for a terminal that shows both.
func (s *Screen) put(to *bufio.Writer, text string) {
	s.moved = true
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

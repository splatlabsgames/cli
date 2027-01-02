//go:build linux || darwin

package screen

import (
	"os"
	"time"

	"golang.org/x/sys/unix"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

// howLong is the most a terminal gets to say where its cursor is. One on
// this computer answers at once, and one far away in a moment.
const howLong = time.Second

// whereCursor asks the terminal where its cursor is. The kernel doesn't
// know: the terminal answers as if it were typed, so for that moment what
// is typed isn't waited for line by line, and isn't shown. typed is what
// the player typed in that moment, for the next question.
func whereCursor(*os.File) (cursor engine.Cursor, typed []byte, ok bool) {
	terminal, err := unix.Open("/dev/tty", unix.O_RDWR|unix.O_NOCTTY|unix.O_CLOEXEC, 0)
	if err != nil {
		return cursor, nil, false
	}
	defer unix.Close(terminal)
	size, err := unix.IoctlGetWinsize(terminal, unix.TIOCGWINSZ)
	if err != nil || size.Col == 0 || size.Row == 0 {
		return cursor, nil, false
	}
	before, err := unix.IoctlGetTermios(terminal, getTermios)
	if err != nil {
		return cursor, nil, false
	}
	asked := *before
	asked.Lflag &^= unix.ICANON | unix.ECHO
	// A read gives what there is, or nothing after a tenth of a second.
	asked.Cc[unix.VMIN], asked.Cc[unix.VTIME] = 0, 1
	if unix.IoctlSetTermios(terminal, setTermios, &asked) != nil {
		return cursor, nil, false
	}
	defer unix.IoctlSetTermios(terminal, setTermios, before)
	if _, err := unix.Write(terminal, []byte("\x1b[6n")); err != nil {
		return cursor, nil, false
	}
	var came []byte
	part := make([]byte, 64)
	for until := time.Now().Add(howLong); time.Now().Before(until); {
		count, err := unix.Read(terminal, part)
		if err != nil && err != unix.EINTR && err != unix.EAGAIN {
			break
		}
		if count <= 0 {
			continue
		}
		came = append(came, part[:count]...)
		if row, column, from, to, found := cursorAnswer(came); found {
			typed = append(came[:from:from], came[to:]...)
			return engine.Cursor{
				Column:  min(column, int(size.Col)),
				Row:     min(row, int(size.Row)),
				Columns: int(size.Col),
				Rows:    int(size.Row),
			}, typed, true
		}
	}
	return cursor, came, false
}

package screen

import "golang.org/x/sys/unix"

// What asks for a terminal's settings, and sets them.
const (
	getTermios = unix.TIOCGETA
	setTermios = unix.TIOCSETA
)

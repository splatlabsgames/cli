package screen

import (
	"os"

	"golang.org/x/sys/windows"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

// whereCursor asks Windows where the cursor is in the part of the console
// that shows. Nothing is typed for it, so typed is always nil.
func whereCursor(terminal *os.File) (cursor engine.Cursor, typed []byte, ok bool) {
	var info windows.ConsoleScreenBufferInfo
	if windows.GetConsoleScreenBufferInfo(windows.Handle(terminal.Fd()), &info) != nil {
		return cursor, nil, false
	}
	shown := info.Window
	return engine.Cursor{
		Column:  int(info.CursorPosition.X-shown.Left) + 1,
		Row:     int(info.CursorPosition.Y-shown.Top) + 1,
		Columns: int(shown.Right-shown.Left) + 1,
		Rows:    int(shown.Bottom-shown.Top) + 1,
	}, nil, true
}

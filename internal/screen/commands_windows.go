package screen

import (
	"os"

	"golang.org/x/sys/windows"
)

// takesCommands says whether what goes to a terminal can clear it, and
// color words. A window of Windows' own has to be told first.
func takesCommands(stream any) bool {
	file, ok := stream.(*os.File)
	if !ok {
		return false
	}
	handle := windows.Handle(file.Fd())
	var mode uint32
	if windows.GetConsoleMode(handle, &mode) != nil {
		return false
	}
	return windows.SetConsoleMode(handle, mode|windows.ENABLE_VIRTUAL_TERMINAL_PROCESSING) == nil
}

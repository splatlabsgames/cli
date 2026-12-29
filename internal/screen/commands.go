//go:build !windows

package screen

// takesCommands says whether what goes to a terminal can clear it.
func takesCommands(any) bool { return true }

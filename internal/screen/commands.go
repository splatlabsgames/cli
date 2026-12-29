//go:build !windows

package screen

// takesCommands says whether what goes to a terminal can clear it, and
// color words.
func takesCommands(any) bool { return true }

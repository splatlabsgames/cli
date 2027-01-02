// Command splat-studio is a desktop editor for games written in Splat Script.
package main

import (
	"os"
	"runtime"

	"github.com/splatlabsgames/splatscript/internal/studio"
)

// A window belongs to the thread the program started on, so main stays on it.
func init() { runtime.LockOSThread() }

func main() {
	// It starts itself to play a game, which may have a window too.
	if len(os.Args) > 1 && os.Args[1] == studio.ChildArg {
		os.Exit(studio.Child(os.Args[2:]))
	}
	os.Exit(studio.Run())
}

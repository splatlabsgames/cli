// Command splat-studio is a desktop editor for games written in Splat Script.
package main

import (
	"os"
	"runtime"

	"github.com/splatlabsgames/splatscript/apps/studio/backend"
)

// A window belongs to the thread the program started on, so main stays on it.
func init() { runtime.LockOSThread() }

func main() {
	// It starts itself to play a game, which may have a window too.
	if len(os.Args) > 1 && os.Args[1] == backend.ChildArg {
		os.Exit(backend.Child(os.Args[2:]))
	}
	os.Exit(backend.Run())
}

// Command splat runs games written in Splat Script in a terminal.
package main

import (
	"os"
	"runtime"

	"github.com/splatlabsgames/splatscript/internal/cli"
)

// A game's window belongs to the thread the program started on, so main
// stays on it.
func init() { runtime.LockOSThread() }

func main() {
	os.Exit(cli.Main(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

// Command splatscript runs games written in Splat Script in a terminal.
package main

import (
	"os"

	"github.com/splatlabsgames/cli/internal/cli"
)

func main() {
	os.Exit(cli.Main(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

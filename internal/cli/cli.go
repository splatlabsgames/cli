// Package cli reads the command line and hands on to the command it names.
package cli

import (
	"fmt"
	"io"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"

	"github.com/splatlabsgames/cli/internal/check"
	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/run"
	"github.com/splatlabsgames/cli/internal/screen"
)

// Version is set when a release is built.
var Version = "dev"

// What a command ends with. 3, 4 and 5 are kept for commands to come: not
// signed in, blocked, and no network. A script's own `exit` can give any.
const (
	fine    = 0
	mistake = 2
)

const help = `splatscript runs games written in Splat Script.

  splatscript run hello.splatscript     Runs a script
  splatscript check hello.splatscript   Lists its problems, and runs nothing
  splatscript help                      Shows this
  splatscript version                   Shows which version this is

Options for run and check:
  --disable files,exit    Turns parts of the language off. A script that uses
                          one doesn't start. They are import, files and exit
Options for run:
  --seed 7                Picks the same chances each time

Learn the language at https://splatscript.com
`

// Main runs the command that args name, and gives its exit code.
func Main(args []string, stdout, stderr io.Writer) int {
	out := screen.New(stdout, stderr)
	defer out.Flush()
	wrong := func(format string, given ...any) int {
		out.Error(fmt.Sprintf(format, given...))
		return mistake
	}
	asked, err := parse(args)
	if err != nil {
		return wrong("%v", err)
	}
	if asked.help || asked.command == "help" || (asked.command == "" && !asked.version) {
		out.Out(help)
		return fine
	}
	if asked.version || asked.command == "version" {
		out.Out("splatscript " + Version + "\n")
		return fine
	}
	switch asked.command {
	case "run", "check":
	default:
		if strings.HasSuffix(asked.command, ".splatscript") {
			return wrong("To run a script, write: splatscript run %s", asked.command)
		}
		return wrong("There is no command called %q. Write \"splatscript help\" to see them all.", asked.command)
	}
	if len(asked.paths) == 0 {
		return wrong("Say which script to %s, like: splatscript %s hello.splatscript", asked.command, asked.command)
	}
	if len(asked.paths) > 1 {
		return wrong("Only one script can be named, and here are %d. Put quotes around a name with spaces in it.", len(asked.paths))
	}
	if asked.command == "check" {
		if asked.seed != nil {
			return wrong("--seed is only for run.")
		}
		return check.Script(out, asked.paths[0], asked.disable)
	}
	seed := rand.Int32()
	if asked.seed != nil {
		seed = *asked.seed
	}
	return run.Script(out, asked.paths[0], run.Options{Disable: asked.disable, Seed: seed})
}

type request struct {
	command       string
	paths         []string
	disable       []string
	seed          *int32
	help, version bool
}

// parse reads the words of the command line. Options can go anywhere. After
// a "--" everything is a name.
func parse(args []string) (request, error) {
	var asked request
	names := false
	for at := 0; at < len(args); at++ {
		arg := args[at]
		if names || !strings.HasPrefix(arg, "-") || arg == "-" {
			if asked.command == "" {
				asked.command = arg
			} else {
				asked.paths = append(asked.paths, arg)
			}
			continue
		}
		name, value, given := strings.Cut(arg, "=")
		// next is the option's value: after its "=", or the word after it.
		next := func(needs string) (string, error) {
			if given {
				return value, nil
			}
			if at+1 >= len(args) {
				return "", fmt.Errorf("%s needs %s after it.", name, needs)
			}
			at++
			return args[at], nil
		}
		switch name {
		case "--":
			names = true
		case "-h", "--help":
			asked.help = true
		case "-v", "--version":
			asked.version = true
		case "--disable":
			list, err := next("the name of what to turn off")
			if err != nil {
				return asked, err
			}
			for _, feature := range strings.Split(list, ",") {
				feature = strings.TrimSpace(feature)
				// Said here, or a slip would look as if it had worked.
				if !slices.Contains(engine.Features, feature) {
					return asked, fmt.Errorf("--disable can't turn off %q. It can turn off: %s.", feature, strings.Join(engine.Features, ", "))
				}
				asked.disable = append(asked.disable, feature)
			}
		case "--seed":
			text, err := next("a whole number")
			if err != nil {
				return asked, err
			}
			seed, err := strconv.ParseInt(text, 10, 32)
			if err != nil || seed < 0 {
				return asked, fmt.Errorf("--seed needs a whole number from 0 to 2147483647, not %q.", text)
			}
			small := int32(seed)
			asked.seed = &small
		default:
			return asked, fmt.Errorf("There is no option called %s. Write \"splatscript help\" to see them all.", name)
		}
	}
	return asked, nil
}

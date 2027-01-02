// Package cli reads the command line and hands on to the command it names.
package cli

import (
	"fmt"
	"io"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"

	"github.com/splatlabsgames/splatscript/internal/addon"
	"github.com/splatlabsgames/splatscript/internal/check"
	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/export"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/format"
	"github.com/splatlabsgames/splatscript/internal/run"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/test"
	"github.com/splatlabsgames/splatscript/internal/words"
)

// Version is set when a release is built.
var Version = "dev"

// What a command ends with. 3, 4 and 5 are kept for commands to come: not
// signed in, blocked, and no network. A script's own `exit` can give any.
const (
	fine    = 0
	mistake = 2
)

const help = `splat runs games written in Splat Script.

  splat run my-game               Plays the game in a folder
  splat run hello.splatscript     Runs one script
  splat check my-game             Lists the problems, and runs nothing
  splat test my-game              Runs the tests in every script of a folder
  splat test maths.splatscript    Runs the tests in a script: "when testing"
  splat words                     Lists the words for a terminal and a game
  splat format my-game            Formats every script in a folder
  splat format hello.splatscript  Formats one script
  splat import hero.addon         Puts an addon from Splat Labs in the game
  splat export my-game            Makes one file of the game, to play it online
  splat help                      Shows this
  splat version                   Shows which version this is

Without a name, run, check and export use the game in the folder you are in,
and test and format do every script in that folder and the folders in it.
import always uses the game you are in, and puts the file in its addons.

Options for run, check and test:
  --disable files,exit    Turns parts of the language off. A script that uses
                          one doesn't start. They are import, files and exit
Options for run and test:
  --seed 7                Picks the same chances each time. A test has the
                          same ones every time anyway, as if this were 1
  --debug                 Shows what a game's scripts log, and in a test what
                          the scripts say too
Options for test:
  --line 5                Runs one test of a script: the one that begins there
Options for run, test and words:
  --json                  Writes it for another program to read, like an editor
Options for run:
  --new                   Begins again, without what the game kept and wrote
  --level second          Begins at that level, to try it out
  --no-window             Plays a game that has a window without opening it
Options for format:
  --check                 Changes nothing: says which scripts aren't formatted
Options for import:
  --replace               Puts it in the place of the one with the same name
Options for export:
  -o file.game            Where the file goes. Without it: beside the folder
  --replace               Writes over a file that is there, and doesn't ask

Learn the language at https://splatscript.com
`

// Main runs the command that args name, and gives its exit code.
func Main(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	out := screen.New(stdin, stdout, stderr)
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
		out.Out("splat " + Version + "\n")
		return fine
	}
	if asked.command != "import" && asked.command != "export" && asked.replace {
		return wrong("--replace is only for import and export.")
	}
	if asked.command != "export" && asked.out != nil {
		return wrong("-o is only for export.")
	}
	switch asked.command {
	case "run", "check", "test", "words":
	case "import", "export":
		switch {
		case asked.onlyRun != "":
			return wrong("%s is only for run.", asked.onlyRun)
		case asked.runOrTest != "":
			return wrong("%s is only for run and test.", asked.runOrTest)
		case asked.onlyTest != "":
			return wrong("%s is only for test.", asked.onlyTest)
		case asked.json:
			return wrong("--json is only for run, test and words.")
		case asked.disable != nil:
			return wrong("--disable is only for run, check and test.")
		case asked.check:
			return wrong("--check is only for format.")
		case asked.command == "export" && len(asked.paths) > 1:
			return wrong("Only one game can be named, and here are %d. Put quotes around a name with spaces in it.", len(asked.paths))
		case asked.command == "export":
			path, to := ".", ""
			if len(asked.paths) == 1 {
				path = asked.paths[0]
			}
			if asked.out != nil {
				to = *asked.out
			}
			return export.Path(out, path, to, Version, asked.replace)
		case len(asked.paths) == 0:
			return wrong("import needs the name of an addon's file, like hero%s.", files.AddonEnding)
		case len(asked.paths) > 1:
			return wrong("Only one addon can be named, and here are %d. Put quotes around a name with spaces in it.", len(asked.paths))
		}
		return addon.Import(out, asked.paths[0], asked.replace)
	case "format":
		if asked.onlyRun != "" {
			return wrong("%s is only for run.", asked.onlyRun)
		}
		if asked.runOrTest != "" {
			return wrong("%s is only for run and test.", asked.runOrTest)
		}
		if asked.onlyTest != "" {
			return wrong("%s is only for test.", asked.onlyTest)
		}
		if asked.json {
			return wrong("--json is only for run, test and words.")
		}
		if asked.disable != nil {
			return wrong("--disable is only for run, check and test.")
		}
		if len(asked.paths) == 0 {
			asked.paths = []string{"."}
		}
		return format.Paths(out, asked.paths, asked.check)
	default:
		if strings.HasSuffix(asked.command, ".splatscript") {
			return wrong("To run a script, write: splat run %s", asked.command)
		}
		if files.IsGame(asked.command) {
			return wrong("To play a game, write: splat run %s", asked.command)
		}
		return wrong("There is no command called %q. Write \"splat help\" to see them all.", asked.command)
	}
	if asked.check {
		return wrong("--check is only for format.")
	}
	if asked.command != "test" && asked.onlyTest != "" {
		return wrong("%s is only for test.", asked.onlyTest)
	}
	if asked.command == "words" {
		switch {
		case asked.onlyRun != "":
			return wrong("%s is only for run.", asked.onlyRun)
		case asked.runOrTest != "":
			return wrong("%s is only for run and test.", asked.runOrTest)
		case asked.disable != nil:
			return wrong("--disable is only for run, check and test.")
		case len(asked.paths) > 0:
			return wrong("words needs no name after it.")
		}
		return words.List(out, asked.json)
	}
	if asked.command == "check" && asked.json {
		return wrong("--json is only for run, test and words.")
	}
	if len(asked.paths) > 1 {
		return wrong("Only one script or folder can be named, and here are %d. Put quotes around a name with spaces in it.", len(asked.paths))
	}
	path := "."
	if len(asked.paths) == 1 {
		path = asked.paths[0]
	}
	if asked.command != "run" && asked.onlyRun != "" {
		return wrong("%s is only for run.", asked.onlyRun)
	}
	if asked.command == "check" {
		if asked.runOrTest != "" {
			return wrong("%s is only for run and test.", asked.runOrTest)
		}
		return check.Path(out, path, asked.disable)
	}
	if asked.command == "test" {
		// The same chances each time, so a test that passes goes on passing.
		seed := int32(1)
		if asked.seed != nil {
			seed = *asked.seed
		}
		return test.Path(out, path, test.Options{Disable: asked.disable, Seed: seed, Debug: asked.debug, Line: asked.line, JSON: asked.json})
	}
	if asked.json && asked.begin {
		return wrong("--new can't be used with --json.")
	}
	seed := rand.Int32()
	if asked.seed != nil {
		seed = *asked.seed
	}
	return run.Path(out, path, run.Options{
		Disable:  asked.disable,
		Seed:     seed,
		New:      asked.begin,
		Debug:    asked.debug,
		Level:    asked.level,
		NoWindow: asked.noWindow,
		JSON:     asked.json,
	})
}

type request struct {
	command      string
	paths        []string
	disable      []string
	seed         *int32
	begin, debug bool
	// noWindow plays a game that has a window without opening it.
	noWindow bool
	// check is format's: say what it would change, and change nothing.
	check bool
	// replace is import's and export's: put the file in the place of the old
	// one.
	replace bool
	// out is export's: where the game's file goes.
	out           *string
	level         string
	help, version bool
	// line is where the one test to run begins. 0 is every test.
	line int
	json bool
	// onlyRun is an option that was given and is only for run, onlyTest one
	// that is for test, and runOrTest one that is for both.
	onlyRun, onlyTest, runOrTest string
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
		case "--check":
			asked.check = true
		case "--replace":
			asked.replace = true
		case "-o":
			file, err := next("the name of a file")
			if err != nil {
				return asked, err
			}
			if file == "" {
				return asked, fmt.Errorf("-o needs the name of a file after it.")
			}
			asked.out = &file
		case "--new":
			asked.begin, asked.onlyRun = true, name
		case "--debug":
			asked.debug, asked.runOrTest = true, name
		case "--no-window":
			asked.noWindow, asked.onlyRun = true, name
		case "--json":
			asked.json = true
		case "--line":
			text, err := next("the number of a line")
			if err != nil {
				return asked, err
			}
			line, err := strconv.Atoi(text)
			if err != nil || line < 1 {
				return asked, fmt.Errorf("--line needs the number of a line, not %q.", text)
			}
			asked.line, asked.onlyTest = line, name
		case "--level":
			level, err := next("the name of a level")
			if err != nil {
				return asked, err
			}
			if level == "" {
				return asked, fmt.Errorf("--level needs the name of a level after it.")
			}
			asked.level, asked.onlyRun = level, name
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
			asked.seed, asked.runOrTest = &small, name
		default:
			return asked, fmt.Errorf("There is no option called %s. Write \"splat help\" to see them all.", name)
		}
	}
	return asked, nil
}

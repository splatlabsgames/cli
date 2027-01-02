// Package addon puts an addon that Splat Labs exported in a game: for "splat
// import", and for Splat Studio. It also checks those that are in a game, for
// "splat check".
package addon

import (
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// Checked is an addon that can be put in a game.
type Checked struct {
	*files.Addon
	// Name is its own, for people.
	Name string
	// Warnings are wrong with it, and don't stop it.
	Warnings []engine.Problem
}

// Wrong is an addon that can't be used, and all that is wrong with it.
type Wrong []engine.Problem

// mostSaid is how many problems are told in one sentence.
const mostSaid = 3

func (w Wrong) Error() string {
	said := []string{"That addon can't be used."}
	for at, problem := range w {
		if at == mostSaid {
			said = append(said, fmt.Sprintf("And %d more.", len(w)-at))
			break
		}
		said = append(said, problem.Message)
	}
	return strings.Join(said, " ")
}

// Check finds out whether an addon can be used.
func Check(given *files.Addon) (*Checked, error) {
	host, err := engine.New()
	if err != nil {
		return nil, err
	}
	defer host.Close()
	return check(host, given)
}

func check(host *engine.Engine, given *files.Addon) (*Checked, error) {
	read, problems, err := host.Addon(given.Text(), given.Heads())
	if err != nil {
		return nil, fmt.Errorf("The addon can't be checked: %w.", err)
	}
	if read == nil {
		return nil, Wrong(problems)
	}
	if err := given.Keep(read.Files); err != nil {
		return nil, err
	}
	return &Checked{Addon: given, Name: read.Name, Warnings: problems}, nil
}

// InGame checks the addons in a game as Import does: someone may have copied
// one there. All that is wrong with them is a warning, as the game may not use
// them. What does is told of by the game's own check.
func InGame(host *engine.Engine, game *files.Folder, in *engine.Folder) []engine.Problem {
	var problems []engine.Problem
	warn := func(path, code, message string) {
		problems = append(problems, engine.Problem{Path: &path, Severity: "warning", Code: code, Message: message})
	}
	all := maps.Clone(in.Broken)
	if all == nil {
		all = map[string]string{}
	}
	for path := range in.Addons {
		all[path] = ""
	}
	for _, path := range slices.Sorted(maps.Keys(all)) {
		if why := all[path]; why != "" {
			warn(path, "addon/broken", why)
			continue
		}
		given, err := game.Addon(path)
		var checked *Checked
		if err == nil {
			checked, err = check(host, given)
		}
		var wrong Wrong
		if errors.As(err, &wrong) {
			for _, problem := range wrong {
				warn(path, problem.Code, problem.Message)
			}
		} else if err != nil {
			warn(path, "addon/broken", err.Error())
		} else {
			for _, problem := range checked.Warnings {
				warn(path, problem.Code, problem.Message)
			}
		}
	}
	return problems
}

// Import is "splat import": it puts the addon in a file in the game that the
// person is in. It gives the exit code.
func Import(out *screen.Screen, file string, replace bool) int {
	game, err := files.GameHere()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer game.Close()
	given, err := files.OpenAddon(file)
	if err != nil {
		return scripts.Fail(out, err)
	}
	show := func(problems []engine.Problem) {
		for _, problem := range problems {
			at := file
			if problem.Path != nil && *problem.Path != "" {
				at += ", " + *problem.Path
			}
			out.Problem(at, problem)
		}
	}
	checked, err := Check(given)
	var wrong Wrong
	if errors.As(err, &wrong) {
		show(wrong)
		out.Error(fmt.Sprintf("%s can't be used.", file))
		return 1
	}
	if err != nil {
		return scripts.Fail(out, err)
	}
	show(checked.Warnings)
	choice := files.Refuse
	if replace {
		choice = files.Replace
	}
	at, err := game.PutAddon(checked.Addon, choice)
	var taken files.Taken
	if errors.As(err, &taken) {
		out.Error(fmt.Sprintf("%s To put this one in its place, add --replace.", taken))
		return 1
	}
	if err != nil {
		return scripts.Fail(out, err)
	}
	out.Say(fmt.Sprintf("Imported %s into %s.", checked.Name, filepath.ToSlash(game.ShownPath(at))))
	return 0
}

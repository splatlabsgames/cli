// Package check is "splat check": what is wrong with a script or a
// game, without running it.
package check

import (
	"github.com/splatlabsgames/splatscript/internal/addon"
	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// Path lists the problems of the script at a path, or of the game in the
// folder there. It gives the exit code: 1 when it can't run.
func Path(out *screen.Screen, path string, disable []string) int {
	script, err := scripts.Open(path, disable)
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer script.Close()
	problems, err := Problems(script)
	if err != nil {
		return scripts.Fail(out, err)
	}
	script.Show(out, problems)
	for _, problem := range problems {
		if problem.Severity == "error" {
			return 1
		}
	}
	if len(problems) == 0 {
		out.Say("No problems found.")
	}
	return 0
}

// Problems gives all that is wrong with a script or a game that was opened.
func Problems(script *scripts.Script) ([]engine.Problem, error) {
	host, err := engine.New()
	if err != nil {
		return nil, err
	}
	defer host.Close()
	answer, err := script.Send(host.Check)
	if err != nil {
		return nil, err
	}
	problems := script.Real(answer.Problems)
	if script.IsGame() {
		problems = append(problems, addon.InGame(host, script.Folder, script.Start.Folder)...)
	}
	return problems, nil
}

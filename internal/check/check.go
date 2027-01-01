// Package check is "splat check": what is wrong with a script or a
// game, without running it.
package check

import (
	"github.com/splatlabsgames/cli/internal/addon"
	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/screen"
	"github.com/splatlabsgames/cli/internal/scripts"
)

// Script lists the problems of the script at a path, or of the game in the
// folder there. It gives the exit code: 1 when it can't run.
func Path(out *screen.Screen, path string, disable []string) int {
	script, err := scripts.Open(path, disable)
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer script.Close()
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer host.Close()
	answer, err := script.Send(host.Check)
	if err != nil {
		return scripts.Fail(out, err)
	}
	problems := script.Real(answer.Problems)
	if script.IsGame() {
		problems = append(problems, addon.InGame(host, script.Folder, script.Start.Folder)...)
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

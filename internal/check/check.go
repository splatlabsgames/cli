// Package check is "splatscript check": what is wrong with a script, without
// running it.
package check

import (
	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/screen"
	"github.com/splatlabsgames/cli/internal/scripts"
)

// Script lists the problems of the script at a path. It gives the exit code:
// 1 when the script can't run.
func Script(out *screen.Screen, path string, disable []string) int {
	script, err := scripts.Open(path, disable, 0)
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

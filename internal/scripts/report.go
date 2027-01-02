package scripts

import (
	"bytes"
	"encoding/json"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
)

// What --json of run and test have in common: one object to a line, for
// another program to read. Something new may be added to these, and nothing
// taken away.

// ToldProblem is something wrong in a script, or in a game's folder. Lines
// and columns count from 1, and a file is written from the folder the person
// is in.
type ToldProblem struct {
	Is         string `json:"is"` // "problem"
	File       string `json:"file"`
	Line       int    `json:"line,omitempty"`
	Column     int    `json:"column,omitempty"`
	EndColumn  int    `json:"endColumn,omitempty"`
	Severity   string `json:"severity"`
	Code       string `json:"code,omitempty"`
	Message    string `json:"message"`
	Suggestion string `json:"suggestion,omitempty"`
}

// Tell writes one object on a line of its own, and shows it at once.
func Tell(out *screen.Screen, what any) {
	var line bytes.Buffer
	to := json.NewEncoder(&line)
	to.SetEscapeHTML(false)
	if to.Encode(what) == nil {
		out.Out(line.String())
		out.Flush()
	}
}

// Tell writes problems as Show does, each as an object.
func (s *Script) Tell(out *screen.Screen, problems []engine.Problem) {
	for _, problem := range problems {
		file := s.Shown(problem.Script)
		if problem.Path != nil {
			file = s.ShownPath(*problem.Path)
		}
		Tell(out, Told(files.Short(file), problem))
	}
}

// Told is a problem as it is told, in the file with this name.
func Told(file string, problem engine.Problem) ToldProblem {
	told := ToldProblem{
		Is:         "problem",
		File:       file,
		Severity:   problem.Severity,
		Code:       problem.Code,
		Message:    problem.Message,
		Suggestion: problem.Suggestion,
	}
	if problem.Line > 0 {
		told.Line = problem.Line
		told.Column = problem.Start + 1
		told.EndColumn = problem.End + 1
	}
	return told
}

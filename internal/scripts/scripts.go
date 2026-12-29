// Package scripts reads a script and the libraries it imports into an
// engine. Commands that need a script share it.
package scripts

import (
	"errors"
	"fmt"

	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/files"
	"github.com/splatlabsgames/cli/internal/screen"
)

// TicksPerSecond is how fast a game goes in a terminal. It is ten times what
// a game with moving pictures has, because most repeats go round once a tick.
const TicksPerSecond = 200

// mostRounds is how many times a script can ask for more libraries: one that
// imports one that imports one, and so on.
const mostRounds = 100

// Script is a script that was opened, with its folder.
type Script struct {
	folder *files.Folder
	start  engine.Start
}

// Open reads the script at a path.
func Open(path string, disable []string, seed int32) (*Script, error) {
	folder, name, source, err := files.OpenScript(path)
	if err != nil {
		return nil, err
	}
	if disable == nil {
		disable = []string{}
	}
	return &Script{
		folder: folder,
		start: engine.Start{
			Script:         engine.Script{Name: name, Source: source},
			Libraries:      map[string]*string{},
			Disable:        disable,
			Seed:           seed,
			TicksPerSecond: TicksPerSecond,
		},
	}, nil
}

// Close lets go of the script's folder.
func (s *Script) Close() { s.folder.Close() }

// Send asks an engine something about the script, and finds the libraries it
// needs for it.
func (s *Script) Send(ask func(engine.Start) (engine.Answer, error)) (engine.Answer, error) {
	for round := 0; ; round++ {
		answer, err := ask(s.start)
		if err != nil || answer.Is != engine.Need {
			return answer, err
		}
		for _, name := range answer.Libraries {
			if s.start.Libraries[name], err = s.folder.Library(name); err != nil {
				return answer, err
			}
			if round >= mostRounds {
				s.start.Libraries[name] = nil
			}
		}
	}
}

// Files finds or keeps the files a script asked for.
func (s *Script) Files(asked []engine.FileAsk) []engine.FileAnswer {
	var answers []engine.FileAnswer
	for _, ask := range asked {
		answer := engine.FileAnswer{Token: ask.Token}
		var err error
		if ask.Text != nil {
			err = s.folder.Write(ask.Name, *ask.Text)
		} else {
			answer.Text, err = s.folder.Read(ask.Name)
		}
		if err != nil {
			answer.Problem = err.Error()
		}
		answers = append(answers, answer)
	}
	return answers
}

// Real leaves out the problems with files that are there after all, and says
// what else is wrong with the others.
func (s *Script) Real(problems []engine.Problem) []engine.Problem {
	var real []engine.Problem
	for _, problem := range problems {
		if problem.File != "" {
			text, err := s.folder.Read(problem.File)
			if text != nil {
				continue
			}
			if err != nil {
				problem.Message = fmt.Sprintf("%q can't be read: %v.", problem.File, err)
			}
		}
		real = append(real, problem)
	}
	return real
}

// Fail says why a script can't go on, and gives the exit code for it.
func Fail(out *screen.Screen, err error) int {
	out.Error(err.Error())
	if wrong := files.Mistake(""); errors.As(err, &wrong) {
		return 2
	}
	return 1
}

// Show writes problems with the file each is in.
func (s *Script) Show(out *screen.Screen, problems []engine.Problem) {
	for _, problem := range problems {
		out.Problem(s.folder.Shown(problem.Script), problem)
	}
}

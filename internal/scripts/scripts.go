// Package scripts reads a script and the libraries it imports, or a game's
// folder, into an engine. Commands that need one share it.
package scripts

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
)

// TicksPerSecond is how fast a game goes in a terminal. It is ten times what
// a game with moving pictures has, because most repeats go round once a tick.
const TicksPerSecond = 200

// mostRounds is how many times a script can ask for more libraries: one that
// imports one that imports one, and so on.
const mostRounds = 100

// Script is a script that was opened, with its folder, or a whole game.
type Script struct {
	*files.Folder
	// Start is what an engine is sent for it.
	Start engine.Start
	// older are the files said to be older than the game's own.
	older map[string]bool
	// instead are the scripts that Instead gave, by name.
	instead map[string]string
}

// Open reads the script at a path, or the game in the folder there.
func Open(path string, disable []string) (*Script, error) {
	if disable == nil {
		disable = []string{}
	}
	script := &Script{
		Start: engine.Start{
			Libraries:      map[string]*string{},
			Disable:        disable,
			TicksPerSecond: TicksPerSecond,
		},
		older: map[string]bool{},
	}
	if info, err := os.Stat(path); err == nil && info.IsDir() {
		if err := script.openGame(filepath.Clean(path)); err != nil {
			return nil, err
		}
		return script, nil
	}
	folder, name, source, err := files.OpenScript(path)
	if err != nil {
		return nil, err
	}
	script.Folder = folder
	script.Start.Script = &engine.Script{Name: name, Source: source}
	return script, nil
}

func (s *Script) openGame(path string) error {
	folder, err := files.OpenGame(path)
	if err != nil {
		return err
	}
	found, folders, err := folder.Scripts()
	if err != nil {
		folder.Close()
		return err
	}
	looks, err := folder.Looks()
	if err != nil {
		folder.Close()
		return err
	}
	game := &engine.Folder{Scripts: []engine.Script{}, Folders: append([]string{}, folders...), Maps: looks.Maps, Addons: looks.Addons, Broken: looks.Broken, Images: looks.Images}
	for _, script := range found {
		game.Scripts = append(game.Scripts, engine.Script(script))
	}
	s.Folder = folder
	s.Start.Folder = game
	return nil
}

// mostInstead is the most that Instead takes, as of the scripts on the disk.
const mostInstead = 8 << 20

// Instead puts other words in place of what is in a game's files, which stay
// as they are: what someone typed in an editor and hasn't saved. They are by
// the file's path in the game, with "/". A script or a level's level.json that
// isn't on the disk yet is added. Any other file is left out, as what is in it
// isn't read here.
func (s *Script) Instead(unsaved map[string]string) error {
	size := 0
	for _, words := range unsaved {
		if size += len(words); size > mostInstead {
			return files.Mistake("There is too much that isn't saved to check it. Save your files.")
		}
	}
	game := s.Start.Folder
	s.instead = map[string]string{}
	for path, words := range unsaved {
		if name, ok := strings.CutSuffix(path, files.Ending); ok {
			s.instead[name] = words
			at := slices.IndexFunc(game.Scripts, func(each engine.Script) bool { return each.Name == name })
			if at >= 0 {
				game.Scripts[at].Source = words
			} else {
				game.Scripts = append(game.Scripts, engine.Script{Name: name, Source: words})
			}
		} else if level, ok := files.LevelOf(path); ok && slices.Contains(game.Folders, level) {
			if game.Maps == nil {
				game.Maps = map[string]string{}
			}
			game.Maps[level] = words
		}
	}
	slices.SortFunc(game.Scripts, func(a, b engine.Script) int { return strings.Compare(a.Name, b.Name) })
	return nil
}

// Library reads the script an import names. What Instead gave comes first.
func (s *Script) Library(name string) (*string, error) {
	if words, ok := s.instead[name]; ok {
		return &words, nil
	}
	return s.Folder.Library(name)
}

// IsGame says whether this is a game's folder, and not a script by itself.
func (s *Script) IsGame() bool { return s.Start.Folder != nil }

// Send asks an engine something about the script, and finds the libraries it
// needs for it.
func (s *Script) Send(ask func(engine.Start) (engine.Answer, error)) (engine.Answer, error) {
	for round := 0; ; round++ {
		answer, err := ask(s.Start)
		if err != nil || answer.Is != engine.Need {
			return answer, err
		}
		for _, name := range answer.Libraries {
			if s.Start.Libraries[name], err = s.Library(name); err != nil {
				return answer, err
			}
			if round >= mostRounds {
				s.Start.Libraries[name] = nil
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
			err = s.Write(ask.Name, *ask.Text)
		} else {
			answer.Text, err = s.Read(ask.Name)
		}
		if err != nil {
			answer.Problem = err.Error()
		}
		answers = append(answers, answer)
	}
	return answers
}

// NewOlder gives the files among these that the game reads as it wrote them,
// though the ones it came with are newer. Each is given once.
func (s *Script) NewOlder(asked []engine.FileAsk) []string {
	var names []string
	for _, ask := range asked {
		if ask.Text == nil && !s.older[ask.Name] && s.Older(ask.Name) {
			s.older[ask.Name] = true
			names = append(names, ask.Name)
		}
	}
	return names
}

// Real leaves out the problems with files that are there after all, and says
// what else is wrong with the others.
func (s *Script) Real(problems []engine.Problem) []engine.Problem {
	var real []engine.Problem
	for _, problem := range problems {
		if problem.File != "" {
			text, err := s.Read(problem.File)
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
	return Code(err)
}

// Code is what a command ends with when this is why it can't go on.
func Code(err error) int {
	if wrong := files.Mistake(""); errors.As(err, &wrong) {
		return 2
	}
	return 1
}

// Show writes problems with the file each is in.
func (s *Script) Show(out *screen.Screen, problems []engine.Problem) {
	for _, problem := range problems {
		if problem.Path != nil {
			out.Problem(s.ShownPath(*problem.Path), problem)
		} else {
			out.Problem(s.Shown(problem.Script), problem)
		}
	}
}

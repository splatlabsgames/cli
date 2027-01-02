package studio

import (
	"fmt"

	"github.com/splatlabsgames/splatscript/internal/check"
	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// checkedGame is what the page gets of a check.
type checkedGame struct {
	// Problems are as "splat run --json" tells them, but each file is its path
	// in the game, with "/". The game's own folder is the game's name.
	Problems []scripts.ToldProblem `json:"problems"`
	// Error is why the game can't be checked at all.
	Error string `json:"error,omitempty"`
}

// checkGame finds what is wrong with the open game, as "splat check" does,
// with what isn't saved in place of what is on the disk. It runs nothing, so
// it needs no child: the engine only reads the scripts, and has its limits.
func (s *Studio) checkGame(given struct {
	// Game is the one that Unsaved is of: another may be open by now.
	Game    string            `json:"game"`
	Unsaved map[string]string `json:"unsaved"`
}) (any, error) {
	// A page that was loaded again may ask while the last check goes on.
	s.checking.Lock()
	defer s.checking.Unlock()
	game, err := s.gameCalled(given.Game)
	if err != nil {
		return nil, err
	}
	// Nothing else is locked: it takes a while, and files are saved meanwhile.
	// So it opens the folder for itself.
	problems, err := problemsOf(game.Name(), game.Path(), given.Unsaved)
	if err != nil {
		return checkedGame{Problems: []scripts.ToldProblem{}, Error: err.Error()}, nil
	}
	return checkedGame{Problems: problems}, nil
}

func problemsOf(name, folder string, unsaved map[string]string) (told []scripts.ToldProblem, err error) {
	// It goes on by itself all the time, on words that are half typed. It must
	// never take Studio down with it.
	defer func() {
		if broke := recover(); broke != nil {
			told, err = nil, fmt.Errorf("The game can't be checked: %v.", broke)
		}
	}()
	script, err := scripts.Open(folder, nil)
	if err != nil {
		return nil, err
	}
	defer script.Close()
	if err := script.Instead(unsaved); err != nil {
		return nil, err
	}
	problems, err := check.Problems(script)
	if err != nil {
		return nil, err
	}
	return toldOf(name, problems), nil
}

// toldOf is a game's problems as the page gets them. name is the game's.
func toldOf(name string, problems []engine.Problem) []scripts.ToldProblem {
	told := []scripts.ToldProblem{}
	for _, problem := range problems {
		file := problem.Script + files.Ending
		if problem.Path != nil {
			if file = *problem.Path; file == "" {
				file = name
			}
		}
		told = append(told, scripts.Told(file, problem))
	}
	return told
}

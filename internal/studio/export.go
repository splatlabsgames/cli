package studio

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/splatlabsgames/splatscript/internal/addon"
	"github.com/splatlabsgames/splatscript/internal/cli"
	"github.com/splatlabsgames/splatscript/internal/export"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// This is how an addon or a picture gets out of the open game, and the game
// itself as one file: to where the person says, in the system's own dialog.
// The page only says which one.

// exported is what the page gets.
type exported struct {
	// Cancelled: no place was picked.
	Cancelled bool `json:"cancelled,omitempty"`
	// Name is what the file is called there, and Folder the name of the folder
	// that it is in.
	Name   string `json:"name,omitempty"`
	Folder string `json:"folder,omitempty"`
}

func (s *Studio) export(given onePath) (any, error) {
	name, data, err := s.toExport(given.Path)
	if err != nil {
		return nil, err
	}
	title, kind, ending := "Export the picture", "Pictures", path.Ext(name)
	if strings.EqualFold(ending, files.AddonEnding) {
		title, kind = "Export the addon", "Addons"
	}
	return s.saveAs(title, name, kind, ending, data)
}

// saveAs has the person say where a file is to go, and writes it there. name
// is the one to offer, and ending what it has to end with.
func (s *Studio) saveAs(title, name, kind, ending string, data []byte) (exported, error) {
	// Nothing is locked while the person looks for a place. All of it is read
	// by now, so another game may be opened meanwhile.
	file, ok := s.chooser.SaveFile(title, name, kind, ending)
	if !ok {
		return exported{Cancelled: true}, nil
	}
	if !strings.EqualFold(filepath.Ext(file), ending) {
		file += ending
		// The dialog asks before a file is replaced, but it didn't know of
		// this one.
		if _, err := os.Lstat(file); !errors.Is(err, fs.ErrNotExist) {
			return exported{}, files.Mistake(fmt.Sprintf("There is a %s there already. Export it again, and pick another name.", filepath.Base(file)))
		}
	}
	if err := files.WriteOut(file, data); err != nil {
		return exported{}, err
	}
	return exported{Name: filepath.Base(file), Folder: filepath.Base(filepath.Dir(file))}, nil
}

// exportedGame is what the page gets of a game that was to be one file.
type exportedGame struct {
	exported
	// LeftOut names what isn't in the file, as a game can't use it, in a
	// sentence.
	LeftOut string `json:"leftOut,omitempty"`
	// Problems are there when the game has an error, and then no file was
	// made. They are as a check tells them.
	Problems []scripts.ToldProblem `json:"problems,omitempty"`
}

// exportGame makes one file of the open game, as "splat export" does, for a
// site that plays it online. It is the game as it is on the disk: the page
// saves what was typed first.
func (s *Studio) exportGame(given oneName) (any, error) {
	game, err := s.gameCalled(given.Name)
	if err != nil {
		return nil, err
	}
	// Nothing is locked: it takes a while. So it opens the folder for itself.
	file, problems, err := packed(game.Name(), game.Path())
	if err != nil {
		return nil, err
	}
	if file == nil {
		return exportedGame{Problems: problems}, nil
	}
	saved, err := s.saveAs("Export the game", game.Name()+files.GameEnding, "Games", files.GameEnding, file.Data)
	if err != nil {
		return nil, err
	}
	got := exportedGame{exported: saved}
	if len(file.LeftOut) > 0 && !saved.Cancelled {
		got.LeftOut = export.LeftOut(file.LeftOut)
	}
	return got, nil
}

// packed is the file of the game in a folder, or what is wrong with the game
// when it has an error.
func packed(name, folder string) (file *files.GameFile, told []scripts.ToldProblem, err error) {
	// As a check, it must never take Studio down with it.
	defer func() {
		if broke := recover(); broke != nil {
			file, told, err = nil, nil, fmt.Errorf("The game can't be exported: %v.", broke)
		}
	}()
	script, err := scripts.Open(folder, nil)
	if err != nil {
		return nil, nil, err
	}
	defer script.Close()
	file, problems, err := export.Game(script, name, cli.Version)
	if err != nil {
		return nil, nil, err
	}
	return file, toldOf(name, problems), nil
}

// toExport gives the file to write, and the name to offer for it. An addon
// that is a folder is checked as one that is imported, and packed.
func (s *Studio) toExport(name string) (file string, data []byte, err error) {
	given, err := s.readExport(name)
	if err != nil {
		return "", nil, err
	}
	if given.Addon == nil {
		return path.Base(name), given.Data, nil
	}
	checked, err := addon.Check(given.Addon)
	if err != nil {
		return "", nil, err
	}
	data, err = checked.Pack()
	return checked.FileName(), data, err
}

func (s *Studio) readExport(name string) (*files.Export, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game == nil {
		return nil, errNoGame
	}
	return s.game.Export(name)
}

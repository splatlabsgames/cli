package studio

import (
	"errors"
	"path/filepath"
	"time"

	"github.com/splatlabsgames/cli/internal/addon"
	"github.com/splatlabsgames/cli/internal/files"
)

// This is how an addon from Splat Labs gets in the open game: from a file that
// the person picks, or one that they drop on the page. When the game has one
// of that name, the addon waits here until the person says what to do.

// imported is what the page gets. One of Cancelled, Taken and Folder is set.
type imported struct {
	// Cancelled: no file was picked.
	Cancelled bool `json:"cancelled,omitempty"`
	// Taken is the name of the addon that the game has, and Free the name that
	// this one could have beside it.
	Taken string `json:"taken,omitempty"`
	Free  string `json:"free,omitempty"`
	// Folder is where it is now, and Name what the addon is called.
	Folder string `json:"folder,omitempty"`
	Name   string `json:"name,omitempty"`
	// Warnings are what is odd about it.
	Warnings []string `json:"warnings,omitempty"`
}

func (s *Studio) chooseAddon() (any, error) {
	s.lock.Lock()
	game := s.game
	s.lock.Unlock()
	if game == nil {
		return nil, errNoGame
	}
	// Nothing is locked while the person looks for it.
	file, ok := s.chooser.ChooseFile("Pick an addon", "Addons", files.AddonEnding)
	if !ok {
		return imported{Cancelled: true}, nil
	}
	given, err := files.OpenAddon(file)
	return s.importAddon(game, given, err)
}

func (s *Studio) dropAddon(dropped struct {
	// Game is the one that it was dropped on: another may be open by now.
	Game string `json:"game"`
	// Name is the file's own. The page doesn't know its folder.
	Name string `json:"name"`
	Data []byte `json:"data"`
}) (any, error) {
	game, err := s.gameCalled(dropped.Game)
	if err != nil {
		return nil, err
	}
	given, err := files.ReadAddon(dropped.Name, dropped.Data)
	return s.importAddon(game, given, err)
}

// gameCalled is the open game, if it is this one.
func (s *Studio) gameCalled(name string) (*files.Game, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game == nil || s.game.Name() != name {
		return nil, errNoGame
	}
	return s.game, nil
}

// droppedAddons gives the names of the files that were just dropped, where the
// web view doesn't give the page the files themselves.
func (s *Studio) droppedAddons() []string {
	// (It may wait a little, with nothing locked.)
	dropped := s.screens.Dropped()
	s.lock.Lock()
	defer s.lock.Unlock()
	s.dropped = dropped
	names := []string{}
	for _, each := range dropped {
		names = append(names, filepath.Base(each))
	}
	return names
}

// takeAddon imports one of those, by its place in the list. Each can be taken
// once.
func (s *Studio) takeAddon(taken struct {
	Game string `json:"game"`
	At   int    `json:"at"`
}) (any, error) {
	game, err := s.gameCalled(taken.Game)
	if err != nil {
		return nil, err
	}
	s.lock.Lock()
	file := ""
	if taken.At >= 0 && taken.At < len(s.dropped) {
		file, s.dropped[taken.At] = s.dropped[taken.At], ""
	}
	s.lock.Unlock()
	if file == "" {
		return nil, errAsked
	}
	given, err := files.OpenAddon(file)
	return s.importAddon(game, given, err)
}

// importAddon checks an addon, and puts it in the game if that is still open.
func (s *Studio) importAddon(game *files.Game, given *files.Addon, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	checked, err := addon.Check(given)
	if err != nil {
		return nil, err
	}
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game != game {
		return nil, files.Mistake("Another game was opened, so the addon wasn't imported.")
	}
	s.held = nil
	return s.putAddon(game, checked, files.Refuse)
}

func (s *Studio) settleAddon(game *files.Game, given struct{ How string }) (any, error) {
	held := s.held
	s.held = nil
	if held == nil {
		return nil, errAsked
	}
	switch given.How {
	case "replace":
		return s.putAddon(game, held, files.Replace)
	case "both":
		return s.putAddon(game, held, files.Both)
	case "cancel":
		return imported{Cancelled: true}, nil
	}
	return nil, errAsked
}

// putAddon is for while the lock is held.
func (s *Studio) putAddon(game *files.Game, checked *addon.Checked, choice files.AddonChoice) (any, error) {
	folder, err := game.PutAddon(checked.Addon, choice, time.Now())
	var taken files.Taken
	if errors.As(err, &taken) {
		s.held = checked
		return imported{Taken: taken.Name, Free: taken.Free, Name: checked.Name}, nil
	}
	if err != nil {
		return nil, err
	}
	done := imported{Folder: folder, Name: checked.Name}
	for _, problem := range checked.Warnings {
		done.Warnings = append(done.Warnings, problem.Message)
	}
	return done, nil
}

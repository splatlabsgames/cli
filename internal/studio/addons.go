package studio

import (
	"errors"
	"fmt"
	"path"
	"path/filepath"
	"time"

	"github.com/splatlabsgames/splatscript/internal/addon"
	"github.com/splatlabsgames/splatscript/internal/files"
)

// This is how an addon from Splat Labs, or a picture of the person's own, gets
// in the open game: from a file that the person picks, or one that they drop
// on the page. One that is picked goes in the folder for its kind, and one that
// is dropped in the folder it was dropped on. What the file is comes from what
// is in it. When that folder has one of that name, it waits here until the
// person says what to do.

// imported is what the page gets. One of Cancelled, Taken and File is set.
type imported struct {
	// Cancelled: no file was picked.
	Cancelled bool `json:"cancelled,omitempty"`
	// Kind is what it is: "addon" or "picture".
	Kind string `json:"kind,omitempty"`
	// Taken is the name of the one that is there, and Free the name that this
	// one could have beside it.
	Taken string `json:"taken,omitempty"`
	Free  string `json:"free,omitempty"`
	// File is where it is now.
	File string `json:"file,omitempty"`
	// Name is what it is called, for people.
	Name string `json:"name,omitempty"`
	// Warnings are what is odd about it.
	Warnings []string `json:"warnings,omitempty"`
}

// put writes what waits into the game, while the lock is held.
type put func(game *files.Game, choice files.AddonChoice) (any, error)

// imports are the endings of the files that the dialog offers. The person
// may still pick another one.
var imports = []string{files.AddonEnding, ".png", ".jpg", ".jpeg", ".webp"}

func (s *Studio) chooseImport() (any, error) {
	s.lock.Lock()
	game := s.game
	s.lock.Unlock()
	if game == nil {
		return nil, errNoGame
	}
	// Nothing is locked while the person looks for it.
	file, ok := s.chooser.ChooseFile("Pick an addon or a picture", "Addons and pictures", imports...)
	if !ok {
		return imported{Cancelled: true}, nil
	}
	given, err := files.OpenImport(file)
	return s.importIt(game, nil, given, err)
}

func (s *Studio) dropImport(dropped struct {
	// Game is the one that it was dropped on: another may be open by now.
	Game string `json:"game"`
	// Folder is the one that it was dropped on: "" is the game's own.
	Folder string `json:"folder"`
	// Name is the file's own. The page doesn't know its folder.
	Name string `json:"name"`
	Data []byte `json:"data"`
}) (any, error) {
	game, err := s.gameCalled(dropped.Game)
	if err != nil {
		return nil, err
	}
	given, err := files.ReadImport(dropped.Name, dropped.Data)
	return s.importIt(game, &dropped.Folder, given, err)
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

// droppedFiles gives the names of the files that were just dropped, where the
// web view doesn't give the page the files themselves.
func (s *Studio) droppedFiles() []string {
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

// takeImport imports one of those, by its place in the list. Each can be
// taken once.
func (s *Studio) takeImport(taken struct {
	Game   string `json:"game"`
	Folder string `json:"folder"`
	At     int    `json:"at"`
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
	given, err := files.OpenImport(file)
	return s.importIt(game, &taken.Folder, given, err)
}

// importIt checks what was read, and puts it in a folder of the game if that
// is still open. Without a folder it goes in the one for its kind.
func (s *Studio) importIt(game *files.Game, folder *string, given *files.Import, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	var does put
	what := "picture"
	if given.Image != nil {
		does = putImage(given.Image, folder)
	} else {
		what = "addon"
		checked, err := addon.Check(given.Addon)
		if err != nil {
			return nil, err
		}
		does = putAddon(checked, folder)
	}
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game != game {
		return nil, files.Mistake(fmt.Sprintf("Another game was opened, so the %s wasn't imported.", what))
	}
	s.held = nil
	return s.put(game, does, files.Refuse)
}

func (s *Studio) settleImport(game *files.Game, given struct{ How string }) (any, error) {
	held := s.held
	s.held = nil
	if held == nil {
		return nil, errAsked
	}
	switch given.How {
	case "replace":
		return s.put(game, held, files.Replace)
	case "both":
		return s.put(game, held, files.Both)
	case "cancel":
		return imported{Cancelled: true}, nil
	}
	return nil, errAsked
}

// put is for while the lock is held. What is there already waits.
func (s *Studio) put(game *files.Game, does put, choice files.AddonChoice) (any, error) {
	done, err := does(game, choice)
	if waits, ok := done.(imported); ok && waits.Taken != "" {
		s.held = does
	}
	return done, err
}

func putAddon(checked *addon.Checked, folder *string) put {
	return func(game *files.Game, choice files.AddonChoice) (any, error) {
		file, err := game.PutAddon(checked.Addon, folder, choice, time.Now())
		var taken files.Taken
		if errors.As(err, &taken) {
			return imported{Kind: "addon", Taken: taken.Name, Free: taken.Free, Name: checked.Name}, nil
		}
		if err != nil {
			return nil, err
		}
		done := imported{Kind: "addon", File: file, Name: checked.Name}
		for _, problem := range checked.Warnings {
			done.Warnings = append(done.Warnings, problem.Message)
		}
		return done, nil
	}
}

func putImage(image *files.Image, folder *string) put {
	return func(game *files.Game, choice files.AddonChoice) (any, error) {
		file, err := game.PutImage(image, folder, choice, time.Now())
		var taken files.Taken
		if errors.As(err, &taken) {
			return imported{Kind: "picture", Taken: taken.Name, Free: taken.Free, Name: image.Name()}, nil
		}
		if err != nil {
			return nil, err
		}
		return imported{Kind: "picture", File: file, Name: path.Base(file)}, nil
	}
}
